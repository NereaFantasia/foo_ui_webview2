#include "pch.h"
#include "webview/dnd/DndResolveNative.h"
#include "webview/dnd/DndCopyNative.h"
#include "webview/dnd/DndReceiveSession.h"
#include "api/EventEmit.h"
#include "api/TrackRow.h"
#include "core/WebViewContext.h"
#include "domain/PathSecurity.h"
#include "utils/PathExpansion.h"
#include "utils/SubsongUtils.h"
#include "webview/OriginPolicy.h"
#include "webview/WebViewHost.h"
#include "webview/dnd/DndOriginPolicy.h"
#include "webview/dnd/DndTrace.h"
#include <foobar2000/SDK/timer.h>
#include <bcrypt.h>
#include <atomic>
#include <chrono>

#pragma comment(lib, "bcrypt.lib")

namespace fb2k_dnd {
namespace {
namespace wire = api::dnd;

ResolveOwner Owner(HWND hwnd, const WebViewHost::DocumentStamp& stamp) {
    return {reinterpret_cast<std::uintptr_t>(hwnd), stamp.hostSerial,
            stamp.navigationGeneration, stamp.hostGeneration};
}

WebViewHost* CurrentHost(const ResolveOwner& owner) {
    auto* host = WebViewContext::GetInstance().GetWebViewHost(reinterpret_cast<HWND>(owner.hwnd));
    const WebViewHost::DocumentStamp stamp{owner.hostSerial, owner.navigationGeneration, owner.hostGeneration};
    return host && host->IsCurrentDocument(stamp) ? host : nullptr;
}

std::string OwnerError(const ResolveOwner& owner) {
    auto* host = CurrentHost(owner);
    if (!host) return "NOT_FOUND";
    // get_Source is a COM call and may reenter the host. Retain the interface,
    // then look up the document again instead of dereferencing the old host.
    const wil::com_ptr<ICoreWebView2> webview = host->GetWebView();
    wil::unique_cotaskmem_string source;
    const bool gotSource = webview && SUCCEEDED(webview->get_Source(&source)) && source;
    if (!CurrentHost(owner)) return "NOT_FOUND";
    if (!gotSource || !AllowsPaths(origin_policy::OriginOf(source.get()), WebViewHost::CurrentDevServerOrigin())) {
        return "ORIGIN_DENIED";
    }
    return {};
}

std::string NewId() {
    unsigned char bytes[16]{};
    if (!BCRYPT_SUCCESS(BCryptGenRandom(nullptr, bytes, sizeof(bytes), BCRYPT_USE_SYSTEM_PREFERRED_RNG))) return {};
    constexpr char hex[] = "0123456789abcdef";
    std::string value;
    value.reserve(32);
    for (const auto byte : bytes) {
        value.push_back(hex[byte >> 4]);
        value.push_back(hex[byte & 15]);
    }
    return value;
}

class NativeCollection final : public ResolveCollection {
public:
    explicit NativeCollection(metadb_handle_list_cref handles) : handles_(handles) {}
    metadb_handle_list_cref Handles() const { return handles_; }
    std::size_t Size() const override { return handles_.get_count(); }
    wire::ResolvedItem Item(std::size_t index) const override {
        const auto& item = handles_[index];
        auto identity = TrackIdentityOf(item);
        return {static_cast<std::int64_t>(index), std::move(identity.handle),
                std::move(identity.path), identity.subsong, MetadataAvailable(index)};
    }
    bool MetadataAvailable(std::size_t index) const override {
        metadb_info_container::ptr info;
        return handles_[index]->get_info_ref(info);
    }
    wire::SuggestPlaylistNameResult SuggestName() const override {
        pfc::string8 name;
        const bool available = playlist_incoming_item_filter_v3::get()->auto_playlist_name(handles_, name);
        return {available, available ? name.get_ptr() : ""};
    }
private:
    metadb_handle_list handles_;
};

class NativeNotify : public process_locations_notify {
public:
    explicit NativeNotify(std::function<void(ResolveNativeCompletion)> callback) : callback_(std::move(callback)) {}
    ~NativeNotify() noexcept try {
        DndTrace(called_.load() ? "[resolve] notify.destroy after-callback" : "[resolve] notify.destroy without-callback");
    } catch (...) {}
    void on_completion(metadb_handle_list_cref handles) override try {
        DndTrace("[resolve] native.completed count=" + std::to_string(handles.get_count()));
        if (called_.exchange(true)) return;
        ResolveNativeCompletion completion;
        try {
            // The SDK only lends this list for the callback. Check the count
            // before taking strong references or posting to the main thread.
            if (handles.get_count() > DndResolveRegistry::kMaxResultCount) completion.error = "RESOURCE_LIMIT";
            else completion.collection = std::make_shared<NativeCollection>(handles);
        } catch (...) { completion.error = "OPERATION_FAILED"; }
        Deliver(std::move(completion));
    } catch (...) {
        LOG("DnD resolve native completion could not be recorded");
    }
    void on_aborted() override try {
        DndTrace("[resolve] native.aborted");
        if (!called_.exchange(true)) Deliver({nullptr, true, {}});
    } catch (...) {
        LOG("DnD resolve native abort could not be recorded");
    }
private:
    void Deliver(ResolveNativeCompletion completion) noexcept {
        try { callback_(std::move(completion)); }
        catch (...) { LOG("DnD resolve callback could not be queued; native reservation retained"); }
    }
    std::atomic<bool> called_{false};
    std::function<void(ResolveNativeCompletion)> callback_;
};

class NativeInput final : public ResolveInput {
public:
    explicit NativeInput(bool handles) : useHandles_(handles) {}
    explicit NativeInput(metadb_handle_list_cref handles) : useHandles_(true), handles_(handles) {}
    explicit NativeInput(const pfc::string_list_const& paths) : useHandles_(false) {
        for (std::size_t i = 0; i < paths.get_count(); ++i) paths_.add_item(paths[i]);
    }
    void Add(const std::string& path, std::uint32_t subsong) override {
        if (useHandles_) {
            std::string canonical;
            auto handle = SubsongUtils::CreateCanonicalHandle(path.c_str(), subsong, canonical);
            if (canonical != path) throw std::runtime_error("Media identity changed during handle construction");
            handles_.add_item(handle);
        } else paths_.add_item(path.c_str());
    }
    void Dispatch(bool noFilter, const ResolveOwner&,
                  std::function<void(ResolveNativeCompletion)> complete) override {
        const auto notify = fb2k::service_new<NativeNotify>(std::move(complete));
        // Destroying the progress dialog's owner can discard the SDK notification
        // object without either callback. Keep native UI independent of document
        // windows; ownership and event delivery remain tied to the captured stamp.
        const HWND hwnd = nullptr;
        const t_uint32 flags = playlist_incoming_item_filter_v2::op_flag_delay_ui |
            (noFilter ? playlist_incoming_item_filter_v2::op_flag_no_filter : 0);
        if (useHandles_) {
            dropped_files_data_impl data;
            data.set_handles(handles_);
            data.to_handles_async_ex(flags, hwnd, notify);
        } else {
            playlist_incoming_item_filter_v2::get()->process_locations_async(
                paths_, flags, nullptr, nullptr, hwnd, notify);
        }
    }
private:
    bool useHandles_;
    pfc::string_list_impl paths_;
    metadb_handle_list handles_;
};

class DropInputCapture final : public dropped_files_data {
public:
    explicit DropInputCapture(ResolveOwner owner) : owner_(owner) {}
    void set_paths(const pfc::string_list_const& values) override {
        CheckCount(values.get_count());
        pfc::string_list_impl canonical;
        std::size_t bytes = 0;
        for (std::size_t i = 0; i < values.get_count(); ++i) {
            if (std::strlen(values[i]) > 4096) Reject("RESOURCE_LIMIT");
            pfc::string8 path;
            filesystem::g_get_canonical_path(values[i], path);
            CheckPath(path.get_ptr(), bytes);
            canonical.add_item(path.get_ptr());
        }
        input = std::make_shared<NativeInput>(canonical);
    }
    void set_handles(metadb_handle_list_cref values) override {
        CheckCount(values.get_count());
        std::size_t bytes = 0;
        for (std::size_t i = 0; i < values.get_count(); ++i) CheckPath(values[i]->get_path(), bytes);
        input = std::make_shared<NativeInput>(values);
    }
    std::shared_ptr<ResolveInput> input;
    std::string error;
private:
    [[noreturn]] void Reject(const char* code) {
        error = code;
        throw std::runtime_error(code);
    }
    void CheckCount(std::size_t count) {
        if (input) Reject("OPERATION_FAILED");
        if (count > 256) Reject("RESOURCE_LIMIT");
        if (!OwnerError(owner_).empty()) Reject("NOT_FOUND");
    }
    void CheckPath(const std::string& path, std::size_t& bytes) {
        if (path.empty() || path.find('\0') != std::string::npos) Reject("INVALID_PATH");
        if (path.size() > 4096 || path.size() > 65536 - bytes) Reject("RESOURCE_LIMIT");
        bytes += path.size();
        if (!OwnerError(owner_).empty()) Reject("NOT_FOUND");
        std::wstring reason;
        const bool allowed = PathSecurity::Instance().ValidateMediaAccess(Utf8ToWide(path), reason);
        if (!OwnerError(owner_).empty()) Reject("NOT_FOUND");
        if (!allowed) Reject("PERMISSION_DENIED");
    }
    ResolveOwner owner_;
};

ResolveHooks NativeHooks() {
    ResolveHooks hooks;
    hooks.now = [] {
        return std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::steady_clock::now().time_since_epoch()).count();
    };
    hooks.newId = NewId;
    hooks.ownerError = OwnerError;
    hooks.normalize = [](const std::string& input) {
        const auto expanded = PathExpansion::Expand(Utf8ToWide(input));
        pfc::string8 canonical;
        filesystem::g_get_canonical_path(WideToUtf8(expanded).c_str(), canonical);
        return std::string(canonical.get_ptr());
    };
    hooks.allowed = [](const std::string& path) {
        std::wstring error;
        return PathSecurity::Instance().ValidateMediaAccess(Utf8ToWide(path), error);
    };
    hooks.newInput = [](bool handles) { return std::make_shared<NativeInput>(handles); };
    hooks.captureRows = CapturePlaylistRows;
    hooks.schedule = [](std::function<void()> callback) { fb2k::inMainThread(std::move(callback)); };
    hooks.expireAfter = [](std::int64_t milliseconds, std::function<void()> callback) {
        fb2k::callLater(static_cast<double>(milliseconds) / 1000.0, std::move(callback));
    };
    hooks.emit = [](const ResolveOwner& owner, const wire::ResolveCompletedPayload& payload) {
        if (!OwnerError(owner).empty()) return;
        if (auto* host = CurrentHost(owner)) api::emit::Post<wire::events::ResolveCompleted>(*host, payload);
    };
    hooks.batchMeasured = [](const char* stage, std::int64_t microseconds) {
        if (DndTraceEnabled()) DndTrace(std::string("[resolve] batch=") + stage +
            " durationUs=" + std::to_string(microseconds));
    };
    return hooks;
}
}

DndResolveService& ResolveService() {
    static DndResolveService service(NativeHooks());
    return service;
}

ResolveOwnedInput AcquireDropInput(const ResolveOwner& owner, IDataObject* data) {
    DropInputCapture capture(owner);
    try {
        const auto error = OwnerError(owner);
        if (!error.empty()) return {nullptr, error};
        const HRESULT hr = ole_interaction::get()->parse_dataobject(pfc::com_ptr_t<IDataObject>(data), capture);
        if (!capture.error.empty()) return {nullptr, capture.error};
        if (FAILED(hr) || !capture.input) return {nullptr, "OPERATION_FAILED"};
        const auto after = OwnerError(owner);
        if (!after.empty()) return {nullptr, after};
        return {std::move(capture.input), {}};
    } catch (...) {
        return {nullptr, capture.error.empty() ? "OPERATION_FAILED" : capture.error};
    }
}

ResolveOwner CaptureResolveOwner(HWND hwnd) {
    auto* host = WebViewContext::GetInstance().GetWebViewHost(hwnd);
    return host ? Owner(hwnd, host->CaptureDocument()) : ResolveOwner{};
}

void InvalidateResolveDocument(HWND hwnd, const WebViewHost& host) {
    if (const auto receiver = FindReceiveSession(hwnd)) receiver->Invalidate(Owner(hwnd, host.CaptureDocument()));
    CopyService().Invalidate(Owner(hwnd, host.CaptureDocument()));
    ResolveService().Invalidate(Owner(hwnd, host.CaptureDocument()));
}

std::string ValidateResolveOwner(const ResolveOwner& owner) { return OwnerError(owner); }
std::string NewDndId() { return NewId(); }
metadb_handle_list_cref NativeResolvedHandles(const ResolveLease& lease) {
    return dynamic_cast<const NativeCollection&>(lease.Collection()).Handles();
}

std::shared_ptr<const ResolveCollection> MakeNativeCollection(metadb_handle_list_cref handles) {
    return std::make_shared<NativeCollection>(handles);
}

} // namespace fb2k_dnd
