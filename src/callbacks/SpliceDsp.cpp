#include "pch.h"
#include "api/SplicePlan.h"
#include <cstring>

namespace splice_pcm {
namespace {

class SpliceDsp : public dsp_impl_base {
public:
    explicit SpliceDsp(const dsp_preset&, unsigned flags = 0) {
        if ((flags & dsp_entry::flag_playback) && chainSize_) {
            instance_ = ++dspInstances;
            if (startingTrack.exchange(false)) position_.NextTrack();
            ReadPlan read(chainSize_);
            if (read.plan && read.plan->instance) read.plan->Finish(End::Chain);
        }
    }

    ~SpliceDsp() noexcept { ForgetPosition(); }

    static GUID g_get_guid() { return DspId; }
    static void g_get_name(pfc::string_base& name) { name = "WebView2 UI transitions"; }
    static void g_get_display_name(const dsp_preset&, pfc::string_base& name) { g_get_name(name); }
    static bool g_get_default_preset(dsp_preset& p) { p.set_owner(DspId); return true; }
    static bool g_enumerate_default_presets(dsp_chain_config& out) { out.remove_all(); return true; }
    static bool g_match_preset_subclass(const dsp_preset& a, const dsp_preset& b) { return a == b; }
    static bool g_have_config_popup() { return false; }
    static void g_show_config_popup(const dsp_preset&, HWND, dsp_preset_edit_callback&) {}
    static service_ptr g_show_config_popup_v3(HWND, const dsp_preset_edit_callback_v2::ptr&) {
        throw pfc::exception_not_implemented();
    }

    bool need_track_change_mark() override { return instance_ != 0; }
    double get_latency() override { return latency_; }

    bool on_chunk(audio_chunk* chunk, abort_callback&) override {
        latency_ = 0;
        if (!instance_) return true;
        const Frame count = static_cast<Frame>(chunk->get_sample_count());
        const bool relocated = ApplySeek(chunk->get_srate());
        bool keep = true;
        if (published.load()) {
            ReadPlan read(chainSize_);
            if (read.plan) keep = Process(*read.plan, chunk, count, relocated);
        }
        // 计入的是解码器送来的整块，含接回时从块首跳过的原声
        position_.Advance(count);
        if (position_.Known() && instance_ == dspInstances.load()) {
            decodedTrack = get_cur_file().get_ptr();
            decodedRate = chunk->get_srate();
            decodedThrough = position_.FrameIndex();
            positionedDsp = instance_;
        }
        return keep;
    }

    void on_endoftrack(abort_callback&) override { EndTrack(false); }
    void on_endofplayback(abort_callback&) override { EndTrack(true); }

    void flush() override {
        latency_ = 0;
        if (!instance_) return;
        ForgetPosition();
        position_.Flush();
    }

private:
    void ForgetPosition() const {
        auto owner = instance_;
        if (owner) positionedDsp.compare_exchange_strong(owner, 0);
    }

    bool ApplySeek(unsigned rate) {
        if (!position_.AwaitingSeek()) return false;
        const auto serial = seekSerial.load();
        if (serial == lastSeek_) return false;
        lastSeek_ = serial;
        const auto target = At(seekSeconds.load(), rate);
        if (!target) return false;
        position_.SeekTo(*target);
        return true;
    }

    bool Process(Plan& p, audio_chunk* chunk, Frame count, bool relocated) {
        if (p.instance != instance_) {
            uint64_t unbound = 0;
            if (!p.instance.compare_exchange_strong(unbound, instance_)) {
                p.Finish(End::Chain);
                return true;
            }
            attempts_ = {};
            segment_ = 0;
        }
        if (position_.AwaitingSeek()) {
            if (position_.FrameIndex() + count > p.rate) p.Finish(End::Position);
            return true;
        }
        if (relocated) {
            segment_ = 0;
            if (p.phase != Phase::Waiting && p.phase != Phase::Closed) p.phase = Phase::Waiting;
        }
        const auto current = get_cur_file();
        const Phase phase = p.phase.load();
        const bool matches = MatchesFormat(chunk->get_srate(), chunk->get_channels(),
                                           phase == Phase::To ? p.nextRate : p.rate);

        if (phase == Phase::Draining || phase == Phase::Closed) return true;
        const bool isB = current == p.to;
        if (phase == Phase::To && (!SelectNext(p.next, isB ? Successor::Taken : Successor::Original) || !isB)) {
            Fade(p);
            return true; // 新曲首块必须原样保留
        }
        if (!matches || (phase != Phase::To && current != p.from)) {
            p.Finish(!matches ? End::Format : End::Replaced);
            return true;
        }
        if (phase == Phase::Waiting) {
            if (!position_.Known()) {
                const auto offset = Locate(p.reference, chunk->get_data(), count);
                if (!offset) {
                    if (attempts_.ExhaustedAfterMiss()) p.Finish(End::Position);
                    return true;
                }
                position_.LocateAt(p.referenceStart + *offset);
            }
            const Frame start = position_.FrameIndex();
            if (start > p.leave) {
                p.Finish(End::Late);
                return true;
            }
            if (start + count <= p.leave) return true;
            if (!LeaveWaiting(p.phase, Phase::From)) return true;
            config_ = chunk->get_channel_config();
            const Frame head = p.leave - start;
            return Advance(p, *chunk, p.leave, count - head, head);
        }
        const Frame start = position_.FrameIndex();
        if (MayResume(phase, isB, matches, start, count, p.enter)) {
            const auto skip = std::max<Frame>(0, p.enter - start);
            // 采样率不同时，B 的原声自成一块。剩得太短就少播片段末尾的几帧，那里已渐变成同一段原声
            const auto back = p.nextRate == p.rate ? 0 : std::clamp<Frame>(MinChunk - (count - skip), 0, skip);
            Replace(p, *chunk, 0, p.total - segment_ - Rescale(back, p.nextRate, p.rate), skip - back);
            p.phase = Phase::Draining;
            return true;
        }
        return Advance(p, *chunk, start, count);
    }

    void EndTrack(bool last) {
        latency_ = 0;
        if (!instance_) return;
        const auto end = position_.FrameIndex();
        ForgetPosition();
        if (last) {
            position_ = {};
        } else {
            position_.NextTrack();
        }
        lastSeek_ = seekSerial.load();
        ReadPlan read(chainSize_);
        if (!read.plan) return;
        auto& p = *read.plan;
        if (p.phase == Phase::From) {
            // 报告时长可能是估算值。切入后须在 A 的实际结尾播完换曲点之前的片段
            const Frame rest = p.mark - segment_;
            const Frame count = rest ? std::max(rest, MinChunk) : 0;
            Insert(p, p.samples.data() + 2 * segment_, count);
            segment_ += count;
            p.phase = Phase::To;
            if (last || p.next == Successor::Original) {
                Fade(p);
            } else {
                // 核心在换曲标记后就读取延迟。B 的首块可能一次跨过已播的开头，届时延迟已经归零
                latency_ = -static_cast<double>(p.StartOfB()) / p.nextRate;
            }
        } else if (p.phase == Phase::To && !end && last) {
            Fade(p);
        } else if (p.phase != Phase::Draining) {
            p.Finish(End::EarlyEnd);
        }
    }

    bool Advance(Plan& p, audio_chunk& chunk, Frame start, Frame consumed, Frame head = 0) {
        const bool from = p.phase == Phase::From;
        const Frame remaining = (from ? p.mark : p.total) - segment_;
        const auto paced = from ? Pace(remaining, p.length - start, consumed)
                                : Pace(remaining, p.enter - start, consumed, p.StartOfB() - start);
        // 采样率不同时，片段另成块，不受原块大小限制
        const auto count = FillChunk(paced, remaining, head, !from && p.nextRate != p.rate ? remaining : consumed);
        Replace(p, chunk, head, count, head + consumed);
        // 片段已播过 B 的开头时，整块可无输出，延迟仍按消耗的原声推进
        latency_ = from ? static_cast<double>(start + consumed - p.leave - segment_) / p.rate
                        : static_cast<double>(start + consumed - p.enter) / p.nextRate +
                          static_cast<double>(p.total - segment_) / p.rate;
        return chunk.get_sample_count() != 0;
    }

    // A 的剩余原声足以覆盖换曲前的片段，B 只需跳过已播的开头。采样率相同时，两段都能在原块内替换。
    // 写入量另按被替换的帧数封顶，防止越过块尾。采样率不同时，片段单独成块，排在 B 的原声之前
    void Replace(Plan& p, audio_chunk& chunk, Frame head, Frame count, Frame tail) {
        const Frame apart = p.phase == Phase::To && p.nextRate != p.rate ? count : 0;
        count = apart ? 0 : std::min(count, tail - head);
        const auto rest = static_cast<Frame>(chunk.get_sample_count()) - tail;
        auto* data = chunk.get_data();
        if (rest && head + count != tail) {
            std::memmove(data + 2 * (head + count), data + 2 * tail, static_cast<size_t>(rest) * 2 * sizeof(audio_sample));
        }
        std::copy_n(p.samples.data() + 2 * segment_, static_cast<size_t>(count) * 2, data + 2 * head);
        segment_ += count;
        chunk.set_sample_count(static_cast<size_t>(head + count + rest));
        Insert(p, p.samples.data() + 2 * segment_, apart);
        segment_ += apart;
    }

    void Insert(const Plan& p, const float* samples, Frame count) {
        while (count > 0) {
            const auto frames = static_cast<size_t>(count < 4096 + MinChunk ? count : 4096);
            auto* out = insert_chunk(frames * 2);
            out->set_data_32(samples, frames, audio_chunk::spec_t{p.rate, 2, config_});
            samples += 2 * frames;
            count -= static_cast<Frame>(frames);
        }
    }

    void Fade(Plan& p) {
        // 换曲点之后的前几帧可能已随上一块输出
        const auto frames = static_cast<Frame>(p.fade.size() / 2);
        const auto played = std::clamp<Frame>(segment_ - p.mark, 0, frames);
        Insert(p, p.fade.data() + 2 * played, frames - played);
        p.Finish(End::NextChanged);
    }

    const size_t chainSize_ = configuredSize.load();
    uint64_t instance_ = 0;
    LocationAttempts attempts_;
    unsigned config_ = 0, lastSeek_ = seekSerial.load();
    InputPosition position_;
    Frame segment_ = 0;
    double latency_ = 0;
};

dsp_factory_t<SpliceDsp, dsp_entry_v5> factory;
} // namespace
} // namespace splice_pcm
