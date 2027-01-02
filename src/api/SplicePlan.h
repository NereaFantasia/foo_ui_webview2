#pragma once

#include "api/SpliceMath.h"
#include <atomic>
#include <string>
#include <foobar2000/SDK/foobar2000.h>

namespace splice_pcm {

inline constexpr GUID DspId = {0xc07af52a, 0x0e18, 0x439f, {0xa5, 0x71, 0xa0, 0x76, 0x51, 0x01, 0x8b, 0x20}};

struct Plan {
    ~Plan();

    std::string id;
    uint64_t attempt = 0;
    metadb_handle_ptr from, to;
    GUID nextPlaylist{};
    size_t nextRow = SIZE_MAX;
    // enter 以 B 的采样率 nextRate 计，其余帧数都以 A 与片段的采样率 rate 计
    unsigned rate = 0, nextRate = 0;
    Frame length = 0, leave = 0, enter = 0, mark = 0, total = 0, seam = 0;
    std::vector<GUID> chain;
    Frame referenceStart = 0;
    std::vector<audio_sample> reference;
    std::vector<float> samples;
    bool startMismatch = false, endMismatch = false;
    std::vector<float> fade;

    // 上方字段只在发布之前写入。DSP 和主线程只通过下列原子字段传递进度与控制命令
    std::atomic<Phase> phase{Phase::Waiting};
    std::atomic<End> end{End::Active};
    std::atomic<Successor> next{Successor::Open};
    std::atomic<uint64_t> instance{0};

    // 等待解码队列期间播放仍会前进。工作线程在读取定位参考前取一次最近的位置
    std::atomic<double> position{0};

    // 只有主线程可访问队列坐标和输出进度
    Reservation<metadb_handle_ptr, GUID> reservation;
    bool pastReturn = false;

    Frame StartOfB() const { return enter - Rescale(total - mark, rate, nextRate); }

    bool AbortWaiting(End why) {
        if (end != End::Active || !LeaveWaiting(phase, Phase::Closed)) return false;
        return Finish(why);
    }

    bool Finish(End why) {
        return TryFinish(end, why);
    }
};

// 音频线程只借用一次回调期间的内存。主线程先撤回指针，再等后续定时器看到读者数归零后回收
inline std::atomic<Plan*> published{nullptr};
inline std::atomic<unsigned> readers{0};

// 已定位的实例把解码进度交给主线程，提交前据此核对切入点
inline std::atomic<uint64_t> dspInstances{0}, positionedDsp{0};
// 仅在拼接 DSP 位于链首时记录链长。增删时，旧实例还会处理最后一批输入
inline std::atomic<size_t> configuredSize{0};
inline std::atomic<bool> startingTrack{false};
inline std::atomic<Frame> decodedThrough{-1};
inline std::atomic<unsigned> decodedRate{0};
inline std::atomic<const void*> decodedTrack{nullptr};
inline std::atomic<double> seekSeconds{0};
inline std::atomic<unsigned> seekSerial{0};

static_assert(std::atomic<Plan*>::is_always_lock_free && std::atomic<Frame>::is_always_lock_free &&
              std::atomic<double>::is_always_lock_free && std::atomic<Phase>::is_always_lock_free);
struct ReadPlan {
    Plan* plan;
    // 主线程可能在旧链的最后一个解码块之前就发布了新计划
    explicit ReadPlan(size_t chainSize = 0) {
        ++readers;
        plan = published.load();
        if (plan && (plan->end != End::Active || (chainSize && plan->chain.size() != chainSize))) plan = nullptr;
    }
    ~ReadPlan() { --readers; }
    ReadPlan(const ReadPlan&) = delete;
    ReadPlan& operator=(const ReadPlan&) = delete;
};

// 队列接口只在主线程调用。首次查询同时记住下一项在歌单中的位置
metadb_handle_ptr NextItem(Plan& p, bool bind);
void CheckNext(Plan& p, bool stop);
void Withdraw(Plan& p);
bool WritingQueue();

} // namespace splice_pcm
