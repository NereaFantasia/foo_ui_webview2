#include "pch.h"
#include "api/SpliceApi.h"
#include "api/AudioApi.h"
#include "api/EventEmit.h"
#include "api/ReplayGainApi.h"
#include "api/SplicePrepare.h"
#include "api/TypedApi.h"
#include "core/HttpFetchRules.h"
#include "core/QueueManager.h"
#include "core/WebViewContext.h"
#include "utils/GuidUtils.h"
#include "utils/StringUtils.h"
#include "webview/SharedPcmBuffer.h"
#include "webview/WebViewHost.h"
#include <foobar2000/SDK/cfg_var.h>
#include <foobar2000/SDK/dsp_manager.h>
#include <foobar2000/SDK/output.h>
#include <format>

namespace splice_pcm {
namespace {

namespace audio = api::audio;
using Snapshot = audio::SpliceSnapshot;

constexpr GUID PreviousUseId = {0x64c52aa0, 0x725e, 0x4716, {0xa6, 0x20, 0x7a, 0x9f, 0x83, 0xfe, 0xa5, 0x28}};
cfg_var_modern::cfg_bool previousUse(PreviousUseId, false);

struct Owner {
    HWND hwnd{};
    std::string origin;
    WebViewHost::DocumentStamp stamp{};

    // 提交前须是同一份文档。提交后同窗口、同来源的页面可接手，复用的窗口句柄不算
    WebViewHost* Resolve(bool sameDocument) const {
        auto* page = hwnd ? WebViewContext::GetInstance().GetWebViewHost(hwnd) : nullptr;
        if (!page || page->CaptureDocument().hostSerial != stamp.hostSerial ||
            (sameDocument && !page->IsCurrentDocument(stamp))) return nullptr;
        return !origin.empty() && http_fetch::Origin(page->GetMediaOrigin()) == origin ? page : nullptr;
    }

    bool Matches(const CallerContext& caller) const {
        return hwnd == caller.callerHwnd && origin == caller.origin && Resolve(false);
    }
};

struct Upload {
    Owner owner;
    std::string id, task;
    uint64_t attempt{}, expires{};
    unsigned rate{};
    Frame frames{}, seam{};
    // 提交后立即核对期限。准备完成前，工作线程可能仍在写 Plan::leave
    std::optional<Frame> leave;
    // 析构顺序保证闲置上传先关闭 COM 缓冲，再归还工作线程映射的视图
    std::shared_ptr<UploadView> view = std::make_shared<UploadView>();
    std::unique_ptr<SharedPcmBuffer> buffer;
    // 工作线程只写 plan 中的音频数据和时间轴，主线程只核对曲目身份与链
    std::shared_ptr<Plan> plan;
    dsp_chain_config_impl chain;
    uint64_t chainVersion{};
    End interrupted = End::Active;
};

struct Host {
    std::shared_ptr<Upload> upload;
    std::shared_ptr<Plan> plan;
    std::vector<std::shared_ptr<Plan>> retired;
    uint64_t attempt{}, serial{};
    UINT_PTR timer{};
    bool closing{}, checkingQueue{}, playing{}, used{};
    unsigned inFlight{}, preparing{};
    service_ptr liveEdit;
    dsp_chain_config_impl checkedChain;
    Owner owner, lastOwner;
    Snapshot last, sent;
};

Host host;
std::atomic<uint64_t> chainVersion{0};

const char* Code(End why) {
    switch (why) {
    case End::Invalid:
    case End::Mismatch: return ApiErrorCode::INVALID_PARAMS;
    case End::SourceMismatch:
    case End::NextMismatch:
    case End::Late:
    case End::NextChanged:
    case End::Replaced:
    case End::Stopped:
    case End::Seek:
    case End::SeekPast:
    case End::Chain: return ApiErrorCode::STALE_TARGET;
    case End::Jit:
    case End::Busy: return ApiErrorCode::BUSY;
    case End::Incompatible:
    case End::UnsupportedSource:
    case End::Unsupported: return ApiErrorCode::NOT_SUPPORTED;
    case End::Cancelled: return ApiErrorCode::CANCELLED;
    default: return ApiErrorCode::OPERATION_FAILED;
    }
}

api::Failure Error(const Failure& failure) {
    return api::Fail(failure.message, failure.code ? failure.code : Code(failure.why),
                     {{"details", {{"reason", Reason(failure.why)}}}});
}

Failure CurrentFailure() {
    try {
        throw;
    } catch (const Failure& failure) {
        return failure;
    } catch (const exception_aborted&) {
        return {End::Cancelled, "The transition was cancelled."};
    } catch (const std::exception& error) {
        return {End::PrepareFailed, std::string("Cannot prepare the transition. ") + StringUtils::SafeUtf8(error.what())};
    } catch (...) {
        return {End::PrepareFailed, "Cannot prepare the transition. Check the tracks and playback DSP chain."};
    }
}

Failure Describe(End why) {
    switch (why) {
    case End::Cancelled: return {why, "The transition was cancelled or its uploading document was closed."};
    case End::Stopped: return {why, "Playback stopped before the transition finished."};
    case End::Replaced: return {why, "The playing track or playback instance changed."};
    case End::Seek: return {why, "Playback moved to another position during the transition."};
    case End::SeekPast: return {why, "The seek target is at or past from.leaveAt."};
    case End::NextChanged: return {why, "The next track changed or Stop after current was enabled."};
    case End::Format: return {why, "The decoded sample rate or channel count changed during playback."};
    case End::Late: return {why, "Playback or decoding reached from.leaveAt. Submit earlier or choose a later cut."};
    case End::Position: return {why, "The source position could not be matched uniquely."};
    case End::Chain: return {why, "The playback DSP chain changed during the transition."};
    case End::EarlyEnd: return {why, "The source ended before the expected cut or return."};
    case End::Jit: return {why, "A JIT session controls the playback queue."};
    default: return {End::PrepareFailed, "The host could not prepare the transition."};
    }
}

WebViewHost& Trusted(const CallerContext& caller) {
    auto* page = caller.callerHwnd ? WebViewContext::GetInstance().GetWebViewHost(caller.callerHwnd) : nullptr;
    if (!page || caller.origin.empty() || http_fetch::Origin(page->GetMediaOrigin()) != caller.origin) {
        throw Failure{End::Invalid, "Use a trusted page in the player.", ApiErrorCode::ORIGIN_DENIED};
    }
    return *page;
}

bool JitActive() {
    return g_QueueManager.HasProtocolSession() || g_QueueManager.IsActive();
}

bool AtHead(const dsp_chain_config& chain) {
    return chain.get_count() && chain.get_item(0).get_owner() == DspId && !chain.get_item(0).get_data_size();
}

class ChainChanges : public dsp_config_callback {
public:
    void on_core_settings_change(const dsp_chain_config& chain) override {
        ++chainVersion;
        const auto size = AtHead(chain) ? chain.get_count() : 0;
        if (configuredSize.exchange(size) != size) {
            startingTrack = false;
            positionedDsp = 0;
        }
        // 调整均衡器参数不改变 DSP 的顺序，也不需要中断过渡
        ReadPlan read;
        if (!read.plan) return;
        const auto& owners = read.plan->chain;
        if (size != owners.size()) {
            read.plan->Finish(End::Chain);
            return;
        }
        for (size_t i = 0; i < size; ++i) {
            if (chain.get_item(i).get_owner() != owners[i]) {
                read.plan->Finish(End::Chain);
                return;
            }
        }
    }
};
service_factory_single_t<ChainChanges> chainChanges;

void RemoveDsp() {
    configuredSize = 0;
    positionedDsp = 0;
    host.checkedChain.remove_all();
    dsp_config_manager::get()->core_disable_dsp(DspId);
}

bool PrepareChain(dsp_chain_config_impl& chain) {
    const bool insert = !AtHead(chain);
    if (insert) {
        chain.disable_dsp(DspId);
        dsp_preset_impl preset;
        preset.set_owner(DspId);
        chain.insert_item(preset, 0);
    }
    if (chain == host.checkedChain) return insert;
    // 询问是否需要换曲标记必须先实例化 DSP。链未变动时沿用上次的结论
    for (size_t i = 1; i < chain.get_count(); ++i) {
        const auto& preset = chain.get_item(i);
        dsp::ptr instance;
        if (preset.get_owner() == DspId ||
            (dsp_entry::g_instantiate(instance, preset, dsp_entry::flag_playback) &&
             instance.is_valid() && instance->need_track_change_mark())) {
            throw Failure{End::Incompatible, std::format("DSP {} also requires track boundaries. Disable it before submitting.",
                GuidUtils::GuidToString(preset.get_owner()))};
        }
    }
    host.checkedChain = chain;
    return insert;
}

void InsertDsp(const dsp_chain_config& chain) {
    auto manager = dsp_config_manager::get();
    // 核心可在配置变化通知之前构造新实例
    configuredSize = chain.get_count();
    try {
        manager->set_core_settings(chain);
        dsp_chain_config_impl installed;
        manager->get_core_settings(installed);
        if (!AtHead(installed) || installed != chain) {
            throw Failure{End::PrepareFailed, "The playback chain did not accept the transition DSP at index zero."};
        }
    } catch (...) {
        startingTrack = false;
        try { RemoveDsp(); } catch (...) {}
        throw;
    }
}

void Notify(const Owner& owner, const Snapshot& state) {
    if (state.id == host.sent.id && state.state == host.sent.state) return;
    if (!owner.Resolve(false)) return;
    if (auto* bridge = WebViewContext::GetInstance().GetBridge(owner.hwnd)) {
        api::emit::Emit<audio::events::SpliceStateChanged>(*bridge,
            {state.id, state.state, state.warnings, state.reason, state.message});
        host.sent = state;
    }
}

Snapshot Status(const Plan& p) {
    Snapshot out;
    out.id = p.id;
    if (p.startMismatch) out.warnings.emplace_back("The start differs from A at from.leaveAt. Check the timing and use replayGain: true in audio.decodePcm.");
    if (p.endMismatch) out.warnings.emplace_back("The end differs from B before to.enterAt. Check the timing and use replayGain: true in audio.decodePcm.");
    const auto end = p.end.load();
    if (end == End::Finished) out.state = "finished";
    else if (end != End::Active) {
        out.state = "aborted";
        out.reason = Reason(end);
        out.message = Describe(end).message;
    } else {
        out.state = p.phase == Phase::Waiting ? "pending" : "playing";
    }
    return out;
}

void RecordUse() {
    if (!host.plan || host.used) return;
    const auto phase = host.plan->phase.load();
    if (phase == Phase::Waiting || phase == Phase::Closed) return;
    host.used = true;
    previousUse = true;
}

void Collect() {
    if (!readers.load()) host.retired.clear();
}

void Retire() {
    // 读者先递增再取指针。撤回指针后，只有已经进入回调的读者还可能访问旧计划
    published.store(nullptr);
    if (host.plan) {
        host.liveEdit.release();
        if (readers.load()) host.retired.push_back(host.plan);
        const auto old = std::move(host.plan);
        Withdraw(*old);
    }
    Collect();
}

Snapshot PublishState() {
    const auto state = Status(*host.plan);
    RecordUse();
    if (state.state == "finished" || state.state == "aborted") {
        host.last = state;
        host.lastOwner = host.owner;
        Retire();
    }
    Notify(host.owner, state);
    return state;
}

Snapshot Pending(const Upload& u) {
    Snapshot out;
    out.id = u.id;
    out.state = "pending";
    return out;
}

Snapshot Interrupt(const std::shared_ptr<Upload>& u, const Failure& failure) {
    u->interrupted = failure.why;
    host.last = Pending(*u);
    host.last.state = "aborted";
    host.last.reason = Reason(failure.why);
    host.last.message = failure.message;
    host.lastOwner = u->owner;
    host.upload.reset();
    if (!u->task.empty()) fb2k_pcm::CancelWork(u->task);
    if (u->plan) Notify(u->owner, host.last);
    return host.last;
}

PlaybackProgress ReadProgress(const Plan& p, double position) {
    // 已定位的实例直接报告解码位置。首次插入前须为核心的输出缓冲留出时间
    const auto instance = positionedDsp.load();
    const bool known = instance && instance == dspInstances.load() && decodedTrack == p.from.get_ptr() && decodedRate == p.rate;
    const auto through = known ? decodedThrough.load() :
        At(position + output_manager::get()->getCoreConfig().m_buffer_length + .05, p.rate).value_or(0);
    return {At(position, p.rate).value_or(0), through};
}

End Recheck(const Upload& u) {
    PreparationState state;
    state.interrupted = u.interrupted;
    state.sameDocument = !host.closing && u.owner.Resolve(true);
    if (const auto interruption = state.Check(); interruption != End::Active || !u.plan) return interruption;
    auto pc = playback_control::get();
    metadb_handle_ptr current;
    auto& p = *u.plan;
    state.playing = pc->is_playing();
    if (state.playing) p.position = pc->playback_get_position();
    state.sameTrack = u.attempt == host.attempt && pc->get_now_playing(current) && current == p.from;
    state.late = state.playing && state.sameTrack && u.leave && ReadProgress(p, p.position.load()).PastCut(*u.leave);
    state.sameNext = !pc->get_stop_after_current() && NextItem(p, false) == p.to;
    state.sameChain = u.chainVersion == chainVersion.load();
    state.jitActive = JitActive();
    return state.Check();
}

void CheckDeadline(const Plan& p, double position) {
    const auto progress = ReadProgress(p, position);
    if (progress.PastCut(p.leave)) {
        throw Failure{End::Late, std::format("from.leaveAt is {:.6f} s. Submit before the decoder reaches it (currently {:.6f} s).",
            static_cast<double>(p.leave) / p.rate, static_cast<double>(progress.through) / p.rate)};
    }
}

void MonitorTimer();

void Tick(bool timer = false) {
    Collect();
    if (auto u = host.upload) {
        if (u->expires && GetTickCount64() >= u->expires) {
            Interrupt(u, {End::Cancelled, "The upload was not committed within 15 seconds."});
        } else if (const auto reason = Recheck(*u); reason != End::Active) {
            Interrupt(u, Describe(reason));
        }
    }
    if (host.plan) {
        auto& p = *host.plan;
        auto pc = playback_control::get();
        if (p.instance) host.liveEdit.release();
        if (p.end == End::Active && pc->is_playing()) {
            const bool stillFrom = host.attempt == p.attempt;
            const auto pos = At(pc->playback_get_position(), stillFrom ? p.rate : p.nextRate).value_or(-1);
            if (stillFrom) {
                if (pos >= p.leave) p.AbortWaiting(End::Position);
                CheckNext(p, pc->get_stop_after_current());
            }
            // 核心的位置读数可能先于同一轮的输出回调。等下一次定时采样确认，页面轮询不能提前结束
            if (timer && p.phase == Phase::Draining && host.attempt == p.attempt + 1) {
                if (p.pastReturn && pos >= p.enter) p.Finish(End::Finished);
                p.pastReturn = pos >= p.enter;
            }
        }
        PublishState();
    }
    MonitorTimer();
}

void CALLBACK Poll(HWND, UINT, UINT_PTR timer, DWORD) {
    if (host.closing) return;
    try { Tick(timer != 0); } catch (...) {
        if (host.plan) host.plan->Finish(End::Chain);
    }
}

void StopTimer() noexcept {
    if (host.timer) KillTimer(nullptr, host.timer);
    host.timer = 0;
}

void MonitorTimer() {
    const bool active = !host.closing && (host.upload || host.plan || !host.retired.empty());
    if (!active) {
        StopTimer();
    } else if (!host.timer) {
        host.timer = SetTimer(nullptr, 0, 20, Poll);
        if (!host.timer) throw Failure{End::PrepareFailed, "The playback monitor could not start."};
    }
}

void BeginComplete(const std::shared_ptr<Upload>& u, const DeferredResponder& reply, const std::exception_ptr& error,
                   std::unique_ptr<SharedPcmBuffer> buffer) {
    --host.inFlight;
    if (host.closing) return;
    try {
        if (u->interrupted != End::Active) throw Describe(u->interrupted);
        u->task.clear();
        auto* page = u->owner.Resolve(true);
        if (!page || host.closing || u != host.upload) throw Describe(End::Cancelled);
        if (error) std::rethrow_exception(error);
        const json meta{{"purpose", "audio.beginSplice"}, {"id", u->id}};
        if (FAILED(buffer->PostWritable(page->GetWebView(), pfc::stringcvt::string_wide_from_utf8(meta.dump().c_str()).get_ptr()))) {
            throw Failure{End::PrepareFailed, "WebView2 could not deliver the writable PCM buffer."};
        }
        u->buffer = std::move(buffer);
        u->expires = GetTickCount64() + 15000;
        api::Send<audio::BeginSpliceResult>(reply, audio::BeginSpliceResult{u->id});
    } catch (...) {
        const auto failure = CurrentFailure();
        if (host.upload == u) host.upload.reset();
        MonitorTimer();
        api::Send<audio::BeginSpliceResult>(reply, Error(failure));
    }
}

void Begin(const audio::BeginSpliceParams& params, const CallerContext& caller, const DeferredResponder& reply) {
    std::shared_ptr<Upload> u;
    try {
        auto& page = Trusted(caller);
        Tick();
        if (host.closing) throw Describe(End::Cancelled);
        if (host.upload || host.plan) throw Failure{End::Busy, "A transition is already pending or playing."};
        if (!SharedPcmBuffer::IsSupported(page.GetEnvironment(), page.GetWebView())) {
            throw Failure{End::Unsupported, "This WebView2 runtime cannot share buffers with the page."};
        }
        const auto seam = std::llround(static_cast<double>(params.sampleRate) * .006);
        if (params.frames < 2 * seam) {
            throw Failure{End::Invalid, std::format("frames is {}. Both joins need at least {} frames at {} Hz.",
                params.frames, 2 * seam, params.sampleRate)};
        }
        u = std::make_shared<Upload>();
        u->owner = {caller.callerHwnd, caller.origin, page.CaptureDocument()};
        u->attempt = host.attempt;
        u->id = std::to_string(++host.serial);
        u->rate = static_cast<unsigned>(params.sampleRate);
        u->frames = params.frames;
        u->seam = seam;
        const auto bytes = static_cast<size_t>(u->frames) * 2 * sizeof(float);
        auto buffer = SharedPcmBuffer::Create(page.GetEnvironment(), bytes);
        if (!buffer || buffer->Size() != bytes) {
            throw Failure{End::PrepareFailed, std::format("Cannot allocate a {} byte upload buffer.", bytes)};
        }
        const auto mapping = buffer->MappingHandle();
        if (!mapping) throw Failure{End::PrepareFailed, "WebView2 did not provide the upload mapping."};
        host.upload = u;
        MonitorTimer();
        reply.KeepPageWaiting();
        u->task = fb2k_pcm::QueueWork(std::move(buffer),
            [view = u->view, mapping, bytes](abort_callback& abort) { view->Fill(mapping, bytes, abort); },
            [u, reply](const std::exception_ptr& error, std::unique_ptr<SharedPcmBuffer> ready) {
                BeginComplete(u, reply, error, std::move(ready));
            });
        ++host.inFlight;
    } catch (...) {
        const auto failure = CurrentFailure();
        if (u && host.upload == u) host.upload.reset();
        MonitorTimer();
        api::Send<audio::BeginSpliceResult>(reply, Error(failure));
    }
}

Snapshot Publish(const std::shared_ptr<Upload>& u) {
    auto& p = *u->plan;
    const auto pc = playback_control::get();
    CheckDeadline(p, pc->playback_get_position());
    dsp_chain_config_impl current;
    dsp_config_manager::get()->get_core_settings(current);
    if (current != u->chain) throw Describe(End::Chain);
    const bool insert = PrepareChain(current);
    p.chain.reserve(current.get_count());
    for (size_t i = 0; i < current.get_count(); ++i) p.chain.push_back(current.get_item(i).get_owner());
    if (!p.reference.empty()) {
        if (auto live = dsp_config_manager_v3::tryGet(); live.is_valid()) host.liveEdit = live->acquire_live_edit_scope();
    }
    if (insert) InsertDsp(current);
    // 核心同步发送改链通知，其他回调可能在此期间停止播放或取消过渡
    if (u->interrupted != End::Active) throw Describe(u->interrupted);
    if (host.upload != u || !u->owner.Resolve(true)) throw Describe(End::Cancelled);
    host.owner = u->owner;
    host.plan = u->plan;
    host.upload.reset();
    published.store(host.plan.get());
    return PublishState();
}

void CommitComplete(const std::shared_ptr<Upload>& u, const DeferredResponder& reply, const std::exception_ptr& error,
                    std::unique_ptr<SharedPcmBuffer> buffer) {
    --host.inFlight;
    --host.preparing;
    if (host.closing) return;
    buffer.reset();
    u->task.clear();
    try {
        if (const auto reason = Recheck(*u); reason != End::Active) throw Describe(reason);
        if (error) std::rethrow_exception(error);
        api::Send<audio::CommitSpliceResult>(reply, audio::CommitSpliceResult{Publish(u)});
    } catch (...) {
        const auto failure = CurrentFailure();
        if (host.upload == u) Interrupt(u, failure);
        if (!host.plan) host.liveEdit.release();
        MonitorTimer();
        api::Send<audio::CommitSpliceResult>(reply, Error(failure));
    }
}

void Commit(const audio::CommitSpliceParams& params, const CallerContext& caller, const DeferredResponder& reply) {
    std::shared_ptr<Upload> u;
    try {
        Trusted(caller);
        if (!host.upload || params.id != host.upload->id || !host.upload->owner.Matches(caller)) {
            throw Failure{End::Invalid, "The upload id is stale or belongs to another page.", ApiErrorCode::NOT_OWNER};
        }
        if (host.upload->plan) throw Failure{End::Busy, "This upload has already been submitted."};
        if (!host.upload->buffer || !host.upload->owner.Resolve(true)) {
            throw Failure{End::Invalid, "Commit the upload from its original document.", ApiErrorCode::NOT_OWNER};
        }
        u = host.upload;
        if (GetTickCount64() >= u->expires) throw Failure{End::Invalid, "The upload id expired after 15 seconds."};
        if (JitActive()) throw Describe(End::Jit);

        auto pc = playback_control::get();
        auto plan = std::make_shared<Plan>();
        auto& p = *plan;
        p.id = u->id;
        p.attempt = u->attempt;
        p.rate = u->rate;
        p.total = u->frames;
        p.seam = u->seam;
        if (u->attempt != host.attempt || !pc->get_now_playing(p.from)) {
            throw Failure{End::SourceMismatch, "from.path must identify the playing track in the same playback instance."};
        }
        if (!pc->playback_can_seek()) throw Failure{End::UnsupportedSource, "The playing track cannot seek."};
        if (pc->get_stop_after_current()) throw Failure{End::NextMismatch, "Disable Stop after current before submitting."};
        p.to = NextItem(p, true);
        if (!p.to.is_valid()) {
            throw Failure{End::NextMismatch, "to.path must identify the next track in a predictable playback order."};
        }
        dsp_config_manager::get()->get_core_settings(u->chain);
        u->chainVersion = chainVersion.load();
        const auto positioned = positionedDsp.load();
        const bool locate = !AtHead(u->chain) || !positioned || positioned != dspInstances.load() ||
                            decodedTrack != p.from.get_ptr() || decodedRate != p.rate;
        p.position = pc->playback_get_position();
        // 只有共享模式的“默认”输出实测不停顿。独占输出会重新打开设备，其他输出组件没有测过
        const auto output = output_manager::get()->getCoreConfig();
        const bool gapless = output.m_output == output_id_default || output.m_output == output_id_null;
        Preparation request{params, GetPlaybackGainSettings().config, output.m_buffer_length, locate, gapless};

        u->leave = PendingCut(params.from.leaveAt, p.rate, p.from->get_length());
        u->plan = plan;
        u->expires = 0;
        reply.KeepPageWaiting();
        u->task = fb2k_pcm::QueueWork(std::move(u->buffer),
            [plan, request = std::move(request), view = u->view](abort_callback& abort) {
                Prepare(*plan, request, *view, abort);
            },
            [u, reply](const std::exception_ptr& error, std::unique_ptr<SharedPcmBuffer> buffer) {
                CommitComplete(u, reply, error, std::move(buffer));
            });
        ++host.inFlight;
        ++host.preparing;
        Notify(u->owner, Pending(*u));
    } catch (...) {
        const auto failure = CurrentFailure();
        if (u && u == host.upload) Interrupt(u, failure);
        MonitorTimer();
        api::Send<audio::CommitSpliceResult>(reply, Error(failure));
    }
}

api::Result<audio::CancelSpliceResult> Cancel(const audio::CancelSpliceParams& params, const CallerContext& caller) {
    try {
        Trusted(caller);
        if (auto u = host.upload; u && params.id == u->id && u->owner.Matches(caller) && u->owner.Resolve(true)) {
            auto state = Interrupt(u, Describe(End::Cancelled));
            MonitorTimer();
            return audio::CancelSpliceResult{true, std::move(state)};
        }
        if (host.plan && params.id == host.plan->id && host.owner.Matches(caller)) {
            const bool cancelled = host.plan->AbortWaiting(End::Cancelled);
            auto state = PublishState();
            MonitorTimer();
            return audio::CancelSpliceResult{cancelled, std::move(state)};
        }
        if (params.id == host.last.id && host.lastOwner.Matches(caller)) {
            return audio::CancelSpliceResult{false, host.last};
        }
        return Error({End::Invalid, "No transition with this id belongs to this page.", ApiErrorCode::NOT_OWNER});
    } catch (...) {
        return Error(CurrentFailure());
    }
}

api::Result<audio::GetSpliceStateResult> GetState(const audio::GetSpliceStateParams& params, const CallerContext& caller) {
    try {
        Trusted(caller);
        Tick();
        audio::GetSpliceStateResult result;
        if (auto u = host.upload; u && u->plan && (!params.id || *params.id == u->id) && u->owner.Matches(caller)) {
            result.splice = Pending(*u);
        } else if (host.plan && (!params.id || *params.id == host.plan->id) && host.owner.Matches(caller)) {
            result.splice = Status(*host.plan);
        } else if (params.id && *params.id == host.last.id && host.lastOwner.Matches(caller)) {
            result.splice = host.last;
        }
        return result;
    } catch (...) {
        return Error(CurrentFailure());
    }
}

void InterruptPreparation(End why) {
    if (auto u = host.upload; u && u->plan) Interrupt(u, Describe(why));
}

class Playback : public play_callback_impl_base {
public:
    void on_playback_starting(play_control::t_track_command command, bool) override {
        try {
            InterruptPreparation(End::Replaced);
            if (host.plan) {
                if (command == play_control::track_command_next) host.plan->reservation.ticket.reset();
                host.plan->Finish(End::Replaced);
                PublishState();
            }
            // 用户可能在播放中移走 DSP。切歌保留用户的链和这次播放的使用记录
            const bool first = !std::exchange(host.playing, true);
            const auto decision = PlaybackStart(first && previousUse.get(), configuredSize != 0,
                                                command == play_control::track_command_resume);
            if (first) {
                host.used = false;
                previousUse = false;
            }
            startingTrack = decision.startsAtZero;
            if (decision.insert) {
                dsp_chain_config_impl chain;
                dsp_config_manager::get()->get_core_settings(chain);
                if (PrepareChain(chain)) InsertDsp(chain);
            }
        } catch (...) {
            // 不兼容的链保留原状，播放命令照常执行
            startingTrack = false;
        }
    }

    void on_playback_new_track(metadb_handle_ptr track) override {
        ++host.attempt;
        try {
            InterruptPreparation(End::Replaced);
            if (!host.plan) return;
            auto& p = *host.plan;
            const auto why = TrackChange(p.phase, p.attempt, host.attempt, track == p.to);
            if (why != End::Active) p.Finish(why);
        } catch (...) {}
    }

    void on_playback_stop(play_control::t_stop_reason reason) override {
        startingTrack = false;
        const bool changing = reason == play_control::stop_reason_starting_another;
        if (!changing) host.playing = false;
        const auto why = changing ? End::Replaced : End::Stopped;
        try {
            InterruptPreparation(why);
            if (host.plan) {
                auto& p = *host.plan;
                const bool endedB = reason == play_control::stop_reason_eof &&
                    host.attempt == p.attempt + 1 && p.phase == Phase::Draining;
                p.Finish(endedB ? End::Finished : why);
                // 切歌时先收到停止通知，直到 on_playback_starting 才知道是否该把队首留给“下一首”
                if (!changing) PublishState();
            }
            MonitorTimer();
        } catch (...) {}
        if (!changing) {
            host.liveEdit.release();
            try { RemoveDsp(); } catch (...) {}
        }
    }

    void on_playback_seek(double seconds) override {
        try {
            InterruptPreparation(End::Seek);
            if (host.plan) SeekPlan(seconds);
        } catch (...) {
            if (host.plan) host.plan->Finish(End::Seek);
        }
        seekSeconds = seconds;
        ++seekSerial;
    }

private:
    static void SeekPlan(double seconds) {
        auto& p = *host.plan;
        const auto target = At(seconds, p.rate);
        if (!target) { p.Finish(End::Position); return; }
        switch (OnSeek(p.phase, host.attempt == p.attempt, *target, p.leave)) {
        case SeekAction::Relocate:
            Withdraw(p);
            // 新流的首块可能跨过切入点。先核对撤项后的队首，再允许 DSP 重新切入
            if (NextItem(p, false) != p.to || playback_control::get()->get_stop_after_current()) {
                p.Finish(End::NextChanged);
                return;
            }
            p.next = Successor::Open;
            break;
        case SeekAction::Past: p.Finish(End::SeekPast); break;
        case SeekAction::Abort: p.Finish(End::Seek); break;
        }
    }
};

class QueueChanges : public playback_queue_callback {
public:
    void on_changed(t_change_origin origin) override {
        if (host.closing || WritingQueue() || (!host.plan && !host.upload)) return;
        if (origin == changed_playback_advance && host.plan) {
            SelectNext(host.plan->next, Successor::Taken);
            host.plan->reservation.ticket.reset();
            return;
        }
        if (host.plan && host.plan->reservation.ticket) host.plan->reservation.queueChanged = true;
        if (host.checkingQueue) return;
        // 一次重排会先清空再逐项写回。离开回调栈后只核对一次最终结果
        host.checkingQueue = true;
        fb2k::inMainThread([] {
            host.checkingQueue = false;
            Poll(nullptr, 0, 0, 0);
        });
    }
};
service_factory_single_t<QueueChanges> queueChanges;

std::unique_ptr<Playback> playback;
class Lifecycle : public initquit {
public:
    void on_init() override {
        try {
            playback = std::make_unique<Playback>();
            RemoveDsp();
        } catch (...) {}
    }
};
initquit_factory_t<Lifecycle> lifecycle;

}  // namespace

void InvalidateDocument(const WebViewHost& page) noexcept {
    try {
        if (auto u = host.upload; u && page.IsCurrentDocument(u->owner.stamp)) {
            Interrupt(u, Describe(End::Cancelled));
            MonitorTimer();
        }
    } catch (...) {}
}

void Shutdown() noexcept {
    // 在 PCM 队列关停前撤回计划和排队项。仍在运行的工作线程由队列中止并保留缓冲视图
    host.closing = true;
    StopTimer();
    playback.reset();
    published.store(nullptr);
    if (host.plan) host.plan->Finish(End::Stopped);
    try {
        if (auto u = host.upload) {
            u->interrupted = End::Cancelled;
            host.upload.reset();
            if (!u->task.empty()) fb2k_pcm::CancelWork(u->task);
        }
    } catch (...) {}
    try { Retire(); } catch (...) {}
    try { RemoveDsp(); } catch (...) {}
    host.liveEdit.release();
    Collect();
}

api::audio::PcmSpliceState Resources() {
    Collect();
    api::audio::PcmSpliceState out;
    out.plans = static_cast<int64_t>(host.retired.size()) + host.preparing + (host.plan ? 1 : 0);
    out.uploads = host.inFlight + (host.upload && host.upload->buffer ? 1 : 0);
    out.readers = readers.load();
    dsp_preset_impl preset;
    out.inChain = dsp_config_manager::get()->core_query_dsp(DspId, preset);
    return out;
}

void Register() {
    api::RegisterApiDeferred("audio.beginSplice", Begin, Reason(End::Invalid));
    api::RegisterApiDeferred("audio.commitSplice", Commit, Reason(End::Invalid));
    api::RegisterApi("audio.cancelSplice", Cancel, Reason(End::Invalid));
    api::RegisterApi("audio.getSpliceState", GetState, Reason(End::Invalid));
}

}  // namespace splice_pcm
