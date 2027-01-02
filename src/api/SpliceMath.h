#pragma once

#include "api/PcmPack.h"
#include "api/PlaybackApi.h"
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <utility>
#include <vector>

namespace splice_pcm {

using Frame = std::int64_t;
constexpr std::uint64_t MaxBytes = 64ull << 20;
constexpr Frame MaxFrames = MaxBytes / (2 * sizeof(float));

constexpr bool MatchesFormat(unsigned decodedRate, unsigned decodedChannels, unsigned bufferRate) {
    return decodedRate == bufferRate && decodedChannels == 2;
}

inline std::optional<Frame> At(double seconds, unsigned rate) {
    const double value = seconds * rate;
    if (!rate || !std::isfinite(value) || seconds < 0 || value >= 0x1p52) return std::nullopt;
    return std::llround(value);
}

inline Frame Rescale(Frame frames, unsigned from, unsigned to) {
    return std::llround(static_cast<double>(frames) * to / from);
}

// 采样率转换的滤波器半宽，以源帧计。目标采样率较低时按比例加宽，滤除它无法表示的频率
constexpr double SincLobes = 32;
inline double SincReach(unsigned from, unsigned to) { return SincLobes * std::max(1.0, static_cast<double>(from) / to); }

// 求两个源帧之间的样本值。position 以源帧计，源数据之外按静音处理
template<class Sample>
double SampleAt(const std::vector<Sample>& stereo, double position, size_t channel, unsigned from, unsigned to) {
    constexpr double Pi = 3.14159265358979323846;
    const double reach = SincReach(from, to), cutoff = SincLobes / reach;
    const auto last = static_cast<Frame>(stereo.size() / 2);
    double sum = 0, total = 0;
    for (auto i = static_cast<Frame>(std::ceil(position - reach)); static_cast<double>(i) <= position + reach; ++i) {
        const double x = static_cast<double>(i) - position;
        const double sinc = x == 0 ? 1 : std::sin(Pi * cutoff * x) / (Pi * cutoff * x);
        const double weight = sinc * (1 + std::cos(Pi * x / reach));
        total += weight;
        if (i >= 0 && i < last) sum += weight * stereo[2 * static_cast<size_t>(i) + channel];
    }
    return sum / total;
}

// 游标始终指向下一帧原声。flush 和主线程的跳转通知可能先后到达，
// 两者之间已经放行的输入仍计入新位置
class InputPosition {
public:
    bool Known() const { return state_ == State::Known; }
    bool AwaitingSeek() const { return state_ == State::Flushed; }
    Frame FrameIndex() const { return frame_; }

    void LocateAt(Frame frame) { frame_ = frame; state_ = State::Known; }
    void NextTrack() { LocateAt(0); }
    void Flush() { frame_ = 0; state_ = State::Flushed; }
    void SeekTo(Frame target) { LocateAt(target + (AwaitingSeek() ? frame_ : 0)); }
    void Advance(Frame count) { if (state_ != State::Unknown) frame_ += count; }

private:
    enum class State { Unknown, Known, Flushed };
    State state_ = State::Unknown;
    Frame frame_ = 0;
};

// 换曲点以前的 B 已在片段里播放。整块用于追到该位置时输出为零，仍须推进输入并更新延迟
inline Frame Pace(Frame remainingOutput, Frame remainingInput, Frame consumed, Frame lead = 0) {
    if (consumed <= 0 || remainingOutput <= 0 || consumed <= lead) return 0;
    const auto skip = std::max<Frame>(0, lead);
    consumed -= skip;
    remainingInput -= skip;
    if (consumed >= remainingInput) return remainingOutput;
    return std::min(remainingOutput, static_cast<Frame>(std::ceil(
        static_cast<double>(remainingOutput) * static_cast<double>(consumed) / static_cast<double>(remainingInput))));
}

// 核心逐块转换采样率。有的重采样器会原样放行过短的块，核心收到未转换的采样率就停止播放
constexpr Frame MinChunk = fb2k_pcm::kMinResamplerFrames;

// 把 Pace 给出的帧数凑成足够长的一块：提前取用后面的片段，也不留下过短的余量。
// kept 是块里保留的原声帧数，room 是最多可写入的帧数。凑不够时返回 0，留给后面的块
inline Frame FillChunk(Frame count, Frame remaining, Frame kept, Frame room) {
    if (kept + count == 0) return 0;
    count = std::max(count, MinChunk - kept);
    if (remaining - count < MinChunk) count = remaining;
    count = std::min(count, room);
    return kept + count < MinChunk ? 0 : count;
}

enum class Phase { Waiting, From, To, Draining, Closed };
enum class End {
    Active, Finished, Invalid, Mismatch, UnsupportedSource, SourceMismatch, NextMismatch, Late, Busy, Jit,
    Incompatible, Unsupported, PrepareFailed, Cancelled, NextChanged, Replaced, Stopped, Seek, SeekPast,
    Chain, Position, EarlyEnd, Format
};

inline bool TryFinish(std::atomic<End>& end, End why) {
    End expected = End::Active;
    if (end.compare_exchange_strong(expected, why)) return true;
    // 跳转后的输入可能先到 DSP，连续匹配不到旧参考。主线程发布终态前，
    // 越过切入点的跳转通知能解释这次定位失败，其他终态仍以首次写入为准
    return why == End::SeekPast && expected == End::Position && end.compare_exchange_strong(expected, why);
}

constexpr End SourceFormat(std::int64_t reportedRate, unsigned decodedRate, unsigned channels, unsigned bufferRate) {
    if (reportedRate != decodedRate) return End::UnsupportedSource;
    return MatchesFormat(decodedRate, channels, bufferRate) ? End::Active : End::Mismatch;
}

// 对外只区分调用方能采取不同措施的原因。具体是跳过切点还是在 B 上跳转，由消息说明
constexpr const char* Reason(End why) {
    switch (why) {
    case End::Invalid: return "invalid-params";
    case End::Mismatch: return "format-mismatch";
    case End::UnsupportedSource: return "unsupported-source";
    case End::SourceMismatch: return "source-mismatch";
    case End::NextMismatch: return "next-mismatch";
    case End::Late: return "too-late";
    case End::Busy: return "busy";
    case End::Jit: return "jit-active";
    case End::Incompatible: return "incompatible-chain";
    case End::Unsupported: return "unsupported";
    case End::PrepareFailed: return "prepare-failed";
    case End::Cancelled: return "cancelled";
    case End::NextChanged: return "next-changed";
    case End::Replaced: return "playback-changed";
    case End::Stopped: return "stopped";
    case End::Seek:
    case End::SeekPast: return "seek";
    case End::Chain: return "chain-changed";
    case End::Position: return "position-unknown";
    case End::EarlyEnd:
    case End::Format: return "source-ended";
    default: return "";
    }
}

// 缓存时长只能排除已知越界的切入点，最终范围由工作线程按解码器报告的时长校验
inline std::optional<Frame> PendingCut(double leaveAt, unsigned rate, double duration) {
    const auto leave = At(leaveAt, rate);
    const auto length = At(duration, rate);
    if (leave && length && *length > 0 && *leave >= *length) return std::nullopt;
    return leave;
}

struct PlaybackProgress {
    Frame position, through;

    // through 是下一帧的编号，恰好解到切入点时仍可替换该帧
    bool PastCut(Frame leave) const { return position >= leave || through > leave; }
};

struct PreparationState {
    End interrupted = End::Active;
    bool sameDocument = true;
    bool playing = true;
    bool sameTrack = true;
    bool late = false;
    bool sameNext = true;
    bool sameChain = true;
    bool jitActive = false;

    End Check() const {
        if (interrupted != End::Active) return interrupted;
        if (!sameDocument) return End::Cancelled;
        if (!playing) return End::Stopped;
        if (!sameTrack) return End::Replaced;
        if (late) return End::Late;
        if (jitActive) return End::Jit;
        if (!sameNext) return End::NextChanged;
        if (!sameChain) return End::Chain;
        return End::Active;
    }
};

struct StartDecision {
    bool insert;
    bool startsAtZero;
};

constexpr StartDecision PlaybackStart(bool usedLastTime, bool installed, bool resuming) {
    return {usedLastTime && !installed, (installed || usedLastTime) && !resuming};
}
enum class SeekAction { Relocate, Abort, Past };

// 只有赢得 Waiting 的一方能决定是否替换 A。取消获胜后，已借到计划的 DSP 也必须放行原块
inline bool LeaveWaiting(std::atomic<Phase>& phase, Phase next) {
    auto expected = Phase::Waiting;
    return phase.compare_exchange_strong(expected, next);
}

template<class Track, class Playlist>
struct Reservation {
    struct Item {
        Track track;
        Playlist playlist;
        size_t row;
        bool operator==(const Item&) const = default;
    };

    bool placed = false;
    bool queueChanged = false;
    std::optional<Item> ticket;
    // 有值表示 B 原来就在用户队列里。空列表表示它原来排在末尾
    std::optional<std::vector<Track>> following;

    void Place(std::vector<Item>& queue, const Item& entry) {
        auto it = std::find(queue.begin(), queue.end(), entry);
        if (it != queue.end()) {
            following.emplace();
            for (auto next = it + 1; next != queue.end(); ++next) following->push_back(next->track);
            queue.erase(it);
        }
        queue.insert(queue.begin(), entry);
        placed = true;
        ticket = entry;
    }

    void Observe(const std::vector<Item>& queue) {
        if (!ticket) return;
        // 歌单排序和删行会静默改变坐标。用户改过队列时，同一曲目也可能来自另一行
        if (queue.empty() || queue.front().track != ticket->track || (queueChanged && queue.front() != *ticket)) {
            ticket.reset();
            return;
        }
        ticket = queue.front();
        queueChanged = false;
    }

    bool Withdraw(std::vector<Item>& queue) {
        Observe(queue);
        const auto entry = std::exchange(ticket, std::nullopt);
        if (!entry) return false;
        queue.erase(queue.begin());
        if (following) {
            auto before = queue.end();
            for (const auto& track : *following) {
                before = std::find_if(queue.begin(), queue.end(), [&](const Item& item) { return item.track == track; });
                if (before != queue.end()) break;
            }
            queue.insert(before, *entry);
        }
        return true;
    }
};

constexpr std::optional<size_t> NextPlaylistRow(size_t order, size_t row, size_t count) {
    using enum playback_order::Index;
    if (count < 2 || row >= count || (order != ORDER_DEFAULT && order != ORDER_REPEAT_PLAYLIST)) return std::nullopt;
    if (row + 1 < count) return row + 1;
    if (order == ORDER_REPEAT_PLAYLIST) return 0;
    return std::nullopt;
}

enum class Successor { Open, Taken, Original };
enum class NextAction { Keep, Abort, Place, Fade };

// 选定 B 后迟到的队列通知不能再触发淡出，反之亦然
inline bool SelectNext(std::atomic<Successor>& next, Successor choice) {
    auto open = Successor::Open;
    return next.compare_exchange_strong(open, choice) || open == choice;
}

inline NextAction NextStep(Phase phase, Successor next, bool stop, bool expected, bool placed) {
    if (next != Successor::Open || phase == Phase::Closed || (!stop && expected)) return NextAction::Keep;
    if (phase == Phase::Waiting) return NextAction::Abort;
    return stop || placed ? NextAction::Fade : NextAction::Place;
}

inline End TrackChange(Phase phase, uint64_t fromAttempt, uint64_t now, bool matches) {
    // 当接回点靠近 B 末尾时，自然换曲可能先于下一次进度采样。主动切歌已在停止回调里中止
    if (phase == Phase::Draining && now == fromAttempt + 2) return End::Finished;
    if (!matches) return End::NextChanged;
    if (now != fromAttempt + 1 || (phase != Phase::To && phase != Phase::Draining)) return End::Replaced;
    return End::Active;
}

inline SeekAction OnSeek(Phase phase, bool stillFrom, Frame target, Frame leave) {
    if (!stillFrom || phase == Phase::Closed) return SeekAction::Abort;
    return target < leave ? SeekAction::Relocate : SeekAction::Past;
}

class LocationAttempts {
public:
    bool ExhaustedAfterMiss() { return ++misses_ >= 6; }
private:
    unsigned misses_ = 0;
};

// 链中途插入时核心只给曲目和样本。靠实际输入与短参考区逐样本比对确定首块位置，
// 静音或周期性重复导致多个候选时不得把第一个候选当作位置
template<class Sample>
inline std::optional<Frame> Locate(const std::vector<Sample>& reference, const Sample* input, Frame count) {
    constexpr Frame n = 128;
    if (!input || count < n) return std::nullopt;
    std::optional<Frame> found;
    const Frame last = static_cast<Frame>(reference.size() / 2) - n;
    for (Frame i = 0; i <= last; ++i) {
        const auto* p = reference.data() + 2 * i;
        if (p[0] != input[0] || p[2 * n - 1] != input[2 * n - 1] ||
            !std::equal(p + 1, p + 2 * n - 1, input + 1)) continue;
        if (found) return std::nullopt;
        found = i;
    }
    return found;
}

inline bool MayResume(Phase phase, bool expectedTrack, bool matchingFormat, Frame position, Frame frames, Frame enter) {
    return phase == Phase::To && expectedTrack && matchingFormat && position + frames > enter;
}

} // namespace splice_pcm
