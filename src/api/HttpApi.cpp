// HttpApi.cpp - http.* 方法：请求、下载与中止。网络部分由 core/HttpFetch 完成

#include "pch.h"
#include "api/HttpApi.h"
#include "api/BridgeCore.h"
#include "api/CallerContext.h"
#include "api/ErrorEnvelope.h"
#include "api/EventEmit.h"
#include "api/TypedApi.h"
#include "api/generated/HttpSchema.h"
#include "core/HttpFetch.h"
#include "core/WebViewContext.h"
#include "settings/SecurityConfig.h"
#include "utils/Base64.h"
#include "utils/PathExpansion.h"
#include <condition_variable>
#include <deque>
#include <filesystem>
#include <fstream>
#include <random>
#include <unordered_map>
#include <variant>

namespace fs = std::filesystem;

namespace {
    using json = nlohmann::json;
    namespace ht = api::http;
    namespace hf = http_fetch;

    // What one request produced. The synchronous call turns it into its
    // declared result, the async path into the http:response payload, so the
    // two report the same failures with the same codes.
    // Moving the headers map can throw std::bad_alloc under MSVC's STL, the same
    // as moving api::Failure; nothing here needs the move to be noexcept.
    // NOLINTNEXTLINE(bugprone-exception-escape)
    struct HttpResponseData {
        DWORD status = 0;
        std::map<std::string, std::string> headers;
        std::string body;
        std::string responseType;  // "text" | "base64"
    };
    using HttpOutcome = std::variant<HttpResponseData, api::Failure>;

    // The same for one download.
    struct DownloadData {
        DWORD status = 0;
        size_t bytesWritten = 0;
        std::string path;
    };
    using DownloadOutcome = std::variant<DownloadData, api::Failure>;

    constexpr std::uint64_t kMaxResponseBytes = 100ULL * 1024 * 1024;
    constexpr std::uint64_t kMaxDownloadBytes = 500ULL * 1024 * 1024;

    // 数值形式的 Content-Length，供 HEAD 响应使用。响应头保持服务器给出的大小写，查找时不区分
    std::optional<std::int64_t> ContentLength(const std::map<std::string, std::string>& headers) {
        for (const auto& [name, value] : headers) {
            if (_stricmp(name.c_str(), "Content-Length") != 0) continue;
            const auto length = hf::ParseContentLength(value);
            if (!length || *length > static_cast<std::uint64_t>(INT64_MAX)) return std::nullopt;
            return static_cast<std::int64_t>(*length);
        }
        return std::nullopt;
    }

    // A failed request or download as its event reports it. Of a failure's extra
    // keys only the two the declarations carry are passed on: the status of a
    // refused redirect and the cancelled flag set by http.abort.
    template <class P>
    P FailurePayload(const std::string& requestId, const api::Failure& failure) {
        P payload;
        payload.requestId = requestId;
        payload.success = false;
        payload.error = failure.error;
        payload.code = failure.code;
        if (const auto it = failure.extra.find("status");
            it != failure.extra.end() && it->second.is_number_integer()) {
            payload.status = it->second.get<std::int64_t>();
        }
        if (const auto it = failure.extra.find("cancelled");
            it != failure.extra.end() && it->second.is_boolean()) {
            payload.cancelled = it->second.get<bool>();
        }
        return payload;
    }

    ht::ResponsePayload ResponseEventPayload(const std::string& requestId, const HttpOutcome& outcome,
                                             bool head) {
        if (const auto* failure = std::get_if<api::Failure>(&outcome)) {
            return FailurePayload<ht::ResponsePayload>(requestId, *failure);
        }
        const auto& data = std::get<HttpResponseData>(outcome);
        ht::ResponsePayload payload;
        payload.requestId = requestId;
        payload.success = true;
        payload.status = data.status;
        payload.headers = data.headers;
        payload.body = data.body;
        payload.responseType = data.responseType;
        if (head) payload.contentLength = ContentLength(data.headers);
        return payload;
    }

    ht::DownloadCompletePayload DownloadEventPayload(const std::string& requestId,
                                                     const DownloadOutcome& outcome) {
        if (const auto* failure = std::get_if<api::Failure>(&outcome)) {
            return FailurePayload<ht::DownloadCompletePayload>(requestId, *failure);
        }
        const auto& data = std::get<DownloadData>(outcome);
        ht::DownloadCompletePayload payload;
        payload.requestId = requestId;
        payload.success = true;
        payload.status = data.status;
        payload.bytesWritten = static_cast<std::int64_t>(data.bytesWritten);
        payload.path = data.path;
        return payload;
    }

    // noexcept dispatcher used by every async lambda below to deliver an HTTP
    // event back to the calling window. Any exception raised on the way (json
    // copy, std::bad_alloc, etc.) is swallowed and logged instead of propagating
    // into the fb2k main-thread callback runner or std::thread context, where it
    // would trigger std::terminate. Resolves bugprone-exception-escape.
    // `payload` is E::Payload or api::emit::Prepared<E>.
    template <class E, class P>
    void DispatchHttpEventSafely(HWND callerHwnd, const std::string& callerWindowId,
                                 const P& payload) noexcept {
        try {
            api::emit::ToCaller<E>(callerWindowId, callerHwnd, payload);
        } catch (const std::exception& e) {
            console::printf("[HTTP] DispatchHttpEventSafely(%s) failed: %s", E::kName, e.what());
        } catch (...) {
            console::printf("[HTTP] DispatchHttpEventSafely(%s) failed: unknown exception", E::kName);
        }
    }

    // 在主线程上把事件发给发起调用的页面。载荷经 shared_ptr 传递：响应体最大 100 MB，
    // 闭包被拷贝时不复制它；std::map 的移动在 MSVC 下会分配，放在闭包里会让闭包的移动可能抛出
    template <class E, class P>
    void EmitToCaller(HWND callerHwnd, const std::string& callerWindowId, P payload) {
        auto shared = std::make_shared<const P>(std::move(payload));
        fb2k::inMainThread([shared = std::move(shared), callerHwnd, callerWindowId]() noexcept {
            DispatchHttpEventSafely<E>(callerHwnd, callerWindowId, *shared);
        });
    }

    // http:response bodies go up to 100 MB, so the payload is turned into JSON on
    // the request thread rather than on the main thread.
    using PreparedResponse = api::emit::Prepared<ht::events::Response>;

    // 只在主线程调用（B-9：随机前缀让 id 不可预测）
    std::string GenerateRequestId() {
        static std::mt19937 rng(std::random_device{}());
        static std::uniform_int_distribution<uint32_t> dist;
        static std::uint64_t counter = 0;
        char buf[32];
        snprintf(buf, sizeof(buf), "http_%08x%08llx", dist(rng), static_cast<unsigned long long>(++counter));
        return buf;
    }

    void PinThisModule() noexcept {
        HMODULE module = nullptr;
        GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_PIN,
                           reinterpret_cast<LPCWSTR>(&PinThisModule), &module);
    }

    //==========================================================================
    // 并发上限与排队：同时最多 10 个，其余排队，排队超过 64 个时拒绝。
    // 带 requestId 的任务可由 http.abort 与弹出窗口关闭取消，排队中的任务取消后立即执行并以
    // CANCELLED 结束，不等名额
    //==========================================================================
    class HttpJobs {
    public:
        static constexpr int kMaxRunning = 10;
        static constexpr size_t kMaxQueued = 64;

        static HttpJobs& Get() {
            static HttpJobs jobs;
            return jobs;
        }

        // 排队已满或组件正在退出时返回 false，work 不会执行
        bool Submit(std::string id, std::string windowId, std::shared_ptr<hf::CancelSource> cancel,
                    std::function<void()> work) {
            std::lock_guard lock(mutex_);
            if (closed_) return false;
            if (running_ >= kMaxRunning && queued_.size() >= kMaxQueued) return false;
            if (!id.empty()) live_[id] = Entry{std::move(cancel), std::move(windowId)};
            Job job{std::move(id), std::move(work)};
            if (running_ < kMaxRunning) {
                ++running_;
                StartLocked(std::move(job), true);
            } else {
                queued_.push_back(std::move(job));
            }
            return true;
        }

        // 不占并发名额
        void RunNow(std::function<void()> work) {
            std::lock_guard lock(mutex_);
            if (!closed_) StartLocked(Job{{}, std::move(work)}, false);
        }

        bool Abort(const std::string& id) {
            std::lock_guard lock(mutex_);
            const auto it = live_.find(id);
            if (it == live_.end()) return false;
            it->second.cancel->Cancel();
            StartQueuedNowLocked(id);
            return true;
        }

        int AbortWindow(const std::string& windowId) {
            if (windowId.empty()) return 0;
            std::lock_guard lock(mutex_);
            std::vector<std::string> ids;
            for (const auto& [id, entry] : live_) {
                if (entry.windowId != windowId) continue;
                entry.cancel->Cancel();
                ids.push_back(id);
            }
            for (const auto& id : ids) StartQueuedNowLocked(id);
            return static_cast<int>(ids.size());
        }

        // 组件退出：拒绝新任务，取消已登记的任务，丢弃排队中的任务
        void Close() {
            std::lock_guard lock(mutex_);
            closed_ = true;
            for (const auto& [id, entry] : live_) entry.cancel->Cancel();
            for (const Job& job : queued_) live_.erase(job.id);
            queued_.clear();
        }

        bool WaitIdle(std::chrono::milliseconds wait) {
            std::unique_lock lock(mutex_);
            return idle_.wait_for(lock, wait, [this] { return threads_ == 0; });
        }

    private:
        struct Job {
            std::string id;
            std::function<void()> work;
        };
        struct Entry {
            std::shared_ptr<hf::CancelSource> cancel;
            std::string windowId;
        };

        void StartQueuedNowLocked(const std::string& id) {
            const auto it = std::find_if(queued_.begin(), queued_.end(), [&id](const Job& job) { return job.id == id; });
            if (it == queued_.end()) return;
            Job job = std::move(*it);
            queued_.erase(it);
            StartLocked(std::move(job), false);
        }

        void StartLocked(Job job, bool counted) {
            ++threads_;
            const std::string id = job.id;
            try {
                std::thread([this, job = std::move(job), counted]() mutable noexcept { Run(job, counted); }).detach();
            } catch (...) {
                --threads_;
                if (counted) --running_;
                if (!id.empty()) live_.erase(id);
                console::printf("[HTTP] Failed to start a request thread");
            }
        }

        void Run(Job& job, bool counted) noexcept {
            try {
                job.work();
            } catch (...) {
            }
            try {
                // 先释放 work 捕获的对象，WaitIdle 返回时它们已经析构
                job.work = nullptr;
                std::lock_guard lock(mutex_);
                if (!job.id.empty()) live_.erase(job.id);
                if (counted) {
                    --running_;
                    if (!closed_ && !queued_.empty()) {
                        Job next = std::move(queued_.front());
                        queued_.pop_front();
                        ++running_;
                        StartLocked(std::move(next), true);
                    }
                }
                if (--threads_ == 0) idle_.notify_all();
            } catch (...) {
            }
        }

        std::mutex mutex_;
        std::condition_variable idle_;
        int running_ = 0;
        int threads_ = 0;
        bool closed_ = false;
        std::deque<Job> queued_;
        std::unordered_map<std::string, Entry> live_;
    };

    api::Failure TooManyRequests() {
        return api::Fail("Too many concurrent requests", ApiErrorCode::OPERATION_FAILED);
    }

    api::Failure ToFailure(const hf::Outcome& outcome, bool download) {
        switch (outcome.failure) {
        case hf::Failure::Cancelled:
            return api::Fail(download ? "Download cancelled" : "Request cancelled", ApiErrorCode::CANCELLED,
                             {{"cancelled", true}});
        case hf::Failure::AddressRejected:
            return api::Fail(outcome.redirected
                                 ? "Redirect target is a local network address"
                                 : "Access to local network is disabled. Enable in Advanced Settings if needed.",
                             ApiErrorCode::PERMISSION_DENIED);
        case hf::Failure::InvalidUrl:
            return api::Fail(outcome.message, ApiErrorCode::INVALID_PARAMS);
        case hf::Failure::TooLarge:
            return api::Fail(download ? "Download too large (exceeds 500MB limit)"
                                      : "Response too large (exceeds 100MB limit)",
                             ApiErrorCode::OPERATION_FAILED);
        case hf::Failure::RedirectRejected:
            if (outcome.redirectStatus != 0) {
                return api::Fail(outcome.message, ApiErrorCode::OPERATION_FAILED, {{"status", outcome.redirectStatus}});
            }
            return api::Fail(outcome.message, ApiErrorCode::OPERATION_FAILED);
        default:
            return api::Fail(outcome.message, ApiErrorCode::OPERATION_FAILED);
        }
    }

    // 字符串原样发送，对象与数组发送其 JSON 文本，其余值按空请求体发送
    std::string RequestBody(const std::optional<json>& body) {
        if (!body) return "";
        if (body->is_string()) return body->get<std::string>();
        if (body->is_object() || body->is_array()) return body->dump();
        return "";
    }

    // A declared timeout beyond the int range saturates instead of wrapping.
    int TimeoutMs(std::int64_t timeout) {
        return static_cast<int>(std::clamp<std::int64_t>(
            timeout, std::numeric_limits<int>::min(), std::numeric_limits<int>::max()));
    }

    // 已有方法的公共选项：timeout 同时作连接超时与空闲超时，不设总时限，大文件下载不会因此中断。
    // 开启自动解压、只用 HTTP/1.1、允许从 HTTPS 重定向到 HTTP，与迁移前一致
    hf::Request BuildRequest(const char* method, const std::string& url,
                             const std::optional<std::map<std::string, std::string>>& headers,
                             std::int64_t timeout, const std::string& redirect, bool insecureTls,
                             std::uint64_t maxBytes) {
        hf::Request request;
        request.method = method;
        request.url = url;
        if (headers) {
            for (const auto& [name, value] : *headers) request.headers.push_back({name, value});
        }
        if (const int ms = TimeoutMs(timeout); ms > 0) {
            request.connectTimeout = std::chrono::milliseconds(ms);
            request.idleTimeout = std::chrono::milliseconds(ms);
        }
        request.redirect = redirect == "error"    ? hf::RedirectMode::Error
                           : redirect == "manual" ? hf::RedirectMode::Manual
                                                  : hf::RedirectMode::Follow;
        request.decompress = true;
        // TLS 证书校验双层门禁：请求显式 opt-in 且宿主设置允许时才跳过
        request.insecureTls = insecureTls && security_config::IsInsecureTlsAllowed();
        if (request.insecureTls) {
            console::printf("[HTTP] TLS validation skipped for %s (user opt-in)", hf::LogTarget(url).c_str());
        }
        request.maxBytes = maxBytes;
        if (!security_config::IsLocalNetworkAccessAllowed()) {
            request.allowAddress = [](const hf::IpAddress& ip) { return !hf::IsPrivateAddress(ip); };
        }
        request.cancel = std::make_shared<hf::CancelSource>();
        return request;
    }

    HttpOutcome Execute(const hf::Request& request, bool base64) {
        HttpResponseData data;
        std::string body;
        hf::Handlers handlers;
        handlers.onHead = [&data](const hf::ResponseHead& head) {
            data.status = static_cast<DWORD>(head.status);
            // 重复的响应头以最后一个为准，与声明一致
            for (const hf::Header& header : head.headers) data.headers[header.name] = header.value;
            return true;
        };
        handlers.onChunk = [&body](const std::uint8_t* bytes, std::size_t size) {
            body.append(reinterpret_cast<const char*>(bytes), size);
            return true;
        };
        const hf::Outcome outcome = hf::Perform(request, handlers);
        if (outcome.failure != hf::Failure::None) return ToFailure(outcome, false);

        // arraybuffer/binary 视为 base64 别名 — 二进制响应统一以 base64 字符串传输，
        // 避免非 UTF-8 字节让 nlohmann::json 序列化失败。
        if (base64) {
            data.body = utils::Base64Encode(reinterpret_cast<const uint8_t*>(body.data()), body.size());
            data.responseType = "base64";
        } else {
            data.body = std::move(body);
            data.responseType = "text";
        }
        return data;
    }

    template <class R>
    api::Result<R> ToRequestResult(HttpOutcome outcome) {
        if (auto* failure = std::get_if<api::Failure>(&outcome)) {
            return std::move(*failure);
        }
        auto& data = std::get<HttpResponseData>(outcome);
        R result;
        result.status = static_cast<std::int64_t>(data.status);
        if constexpr (requires(const R& r) { r.contentLength; }) {
            if (const auto length = ContentLength(data.headers)) result.contentLength = *length;
        }
        result.headers = std::move(data.headers);
        result.body = std::move(data.body);
        result.responseType = std::move(data.responseType);
        return result;
    }

    //==========================================================================
    // http.get / head / post / put / delete / patch
    // The six differ only in the method name, whether a body is sent and
    // whether responseType applies (HEAD answers with no body).
    // async (the default) returns { requestId, async } at once and delivers
    // the response as http:response; otherwise the call answers when the
    // response is in. Both run on a worker thread.
    //==========================================================================
    template <class P>
    void RunRequest(const char* method, const P& p, const CallerContext& caller,
                    const DeferredResponder& responder) {
        using R = typename P::Result;
        hf::Request built = BuildRequest(method, p.url, p.headers, p.timeout, p.redirect, p.insecureTls,
                                         kMaxResponseBytes);
        if constexpr (requires(const P& q) { q.body; }) {
            built.body = RequestBody(p.body);
        }
        bool base64 = false;
        if constexpr (requires(const P& q) { q.responseType; }) {
            base64 = p.responseType != "text";
        }
        // 任务闭包只捕获移动不抛出的成员，请求本身经 shared_ptr 共享
        const auto request = std::make_shared<const hf::Request>(std::move(built));
        auto& jobs = HttpJobs::Get();

        if (!p.async) {
            const bool accepted = jobs.Submit({}, {}, request->cancel, [request, base64, responder]() {
                try {
                    api::Send(responder, ToRequestResult<R>(Execute(*request, base64)));
                } catch (const std::exception& e) {
                    api::Send(responder, api::Result<R>(api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED)));
                }
            });
            if (!accepted) api::Send(responder, api::Result<R>(TooManyRequests()));
            return;
        }

        const std::string requestId = GenerateRequestId();
        console::printf("[HTTP Async] Starting async request %s for: %s", requestId.c_str(),
                        hf::LogTarget(p.url).c_str());
        R receipt;
        receipt.requestId = requestId;
        receipt.async = true;
        api::Send(responder, api::Result<R>(std::move(receipt)));

        const bool head = std::string_view(method) == "HEAD";
        const HWND callerHwnd = caller.callerHwnd;
        const std::string callerWindowId = caller.windowId;
        const bool accepted = jobs.Submit(
            requestId, callerWindowId, request->cancel,
            [request, base64, head, requestId, callerHwnd, callerWindowId]() {
                try {
                    PreparedResponse result(ResponseEventPayload(requestId, Execute(*request, base64), head));
                    console::printf("[HTTP Async] Request %s completed, emitting event", requestId.c_str());
                    EmitToCaller<ht::events::Response>(callerHwnd, callerWindowId, std::move(result));
                } catch (const std::exception& e) {
                    console::printf("[HTTP Async] Request %s failed: %s", requestId.c_str(), e.what());
                    FailureHook::LogAsync(ht::events::Response::kName, ApiErrorCode::OPERATION_FAILED, e.what(),
                                          requestId.c_str());
                    EmitToCaller<ht::events::Response>(
                        callerHwnd, callerWindowId,
                        FailurePayload<ht::ResponsePayload>(
                            requestId, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED)));
                }
            });
        if (!accepted) {
            EmitToCaller<ht::events::Response>(callerHwnd, callerWindowId,
                                               FailurePayload<ht::ResponsePayload>(requestId, TooManyRequests()));
        }
    }

    void HttpGet(const ht::GetParams& p, const CallerContext& caller, const DeferredResponder& responder) {
        RunRequest("GET", p, caller, responder);
    }

    void HttpPost(const ht::PostParams& p, const CallerContext& caller, const DeferredResponder& responder) {
        RunRequest("POST", p, caller, responder);
    }

    void HttpHead(const ht::HeadParams& p, const CallerContext& caller, const DeferredResponder& responder) {
        RunRequest("HEAD", p, caller, responder);
    }

    void HttpPut(const ht::PutParams& p, const CallerContext& caller, const DeferredResponder& responder) {
        RunRequest("PUT", p, caller, responder);
    }

    void HttpDelete(const ht::DeleteParams& p, const CallerContext& caller, const DeferredResponder& responder) {
        RunRequest("DELETE", p, caller, responder);
    }

    void HttpPatch(const ht::PatchParams& p, const CallerContext& caller, const DeferredResponder& responder) {
        RunRequest("PATCH", p, caller, responder);
    }

    //==========================================================================
    // http.download
    //==========================================================================

    // 地址预检与建目录。失败时调用本身失败，与迁移前一致
    std::optional<api::Failure> PrepareDownload(const hf::Request& request, const std::wstring& path) {
        const hf::Outcome check = hf::Precheck(request);
        if (check.failure != hf::Failure::None) return ToFailure(check, true);
        std::error_code error;
        const fs::path parent = fs::path(path).parent_path();
        if (!parent.empty() && !fs::exists(parent, error)) fs::create_directories(parent, error);
        if (error) {
            return api::Fail("Failed to create directory (error " + std::to_string(error.value()) + ")",
                             ApiErrorCode::OPERATION_FAILED);
        }
        return std::nullopt;
    }

    // 先写 <path>.part，完成后再替换目标文件：下载失败时原文件保留
    DownloadOutcome DownloadTo(const hf::Request& request, const std::wstring& path) {
        const std::wstring partPath = path + L".part";
        std::ofstream file;
        DWORD status = 0;
        const char* writeError = nullptr;
        hf::Handlers handlers;
        handlers.onHead = [&](const hf::ResponseHead& head) {
            status = static_cast<DWORD>(head.status);
            file.open(partPath, std::ios::binary | std::ios::trunc);
            if (file.is_open()) return true;
            writeError = "Failed to create output file";
            return false;
        };
        handlers.onChunk = [&](const std::uint8_t* bytes, std::size_t size) {
            file.write(reinterpret_cast<const char*>(bytes), static_cast<std::streamsize>(size));
            if (file) return true;
            writeError = "Failed to write output file";
            return false;
        };
        const hf::Outcome outcome = hf::Perform(request, handlers);
        const bool opened = file.is_open();
        if (opened) file.close();

        std::error_code ignored;
        if (outcome.failure != hf::Failure::None || file.fail()) {
            if (opened) fs::remove(partPath, ignored);
            if (writeError) return api::Fail(writeError, ApiErrorCode::OPERATION_FAILED);
            if (outcome.failure == hf::Failure::None) {
                return api::Fail("Failed to write output file", ApiErrorCode::OPERATION_FAILED);
            }
            return ToFailure(outcome, true);
        }
        if (!MoveFileExW(partPath.c_str(), path.c_str(), MOVEFILE_REPLACE_EXISTING)) {
            fs::remove(partPath, ignored);
            return api::Fail("Failed to replace the output file", ApiErrorCode::OPERATION_FAILED);
        }
        DownloadData data;
        data.status = status;
        data.bytesWritten = static_cast<size_t>(outcome.bytes);
        data.path = WideToUtf8(path);
        return data;
    }

    api::Result<ht::DownloadResult> ToDownloadResult(DownloadOutcome outcome) {
        if (auto* failure = std::get_if<api::Failure>(&outcome)) {
            return std::move(*failure);
        }
        auto& data = std::get<DownloadData>(outcome);
        ht::DownloadResult result;
        result.status = static_cast<std::int64_t>(data.status);
        result.bytesWritten = static_cast<std::int64_t>(data.bytesWritten);
        result.path = std::move(data.path);
        return result;
    }

    // saveTo 的路径检查与变量展开在主线程；预检与建目录在不占并发名额的工作线程上做，
    // 排在别的下载后面时回执也能及时送达
    void HttpDownload(const ht::DownloadParams& p, const CallerContext& caller,
                      const DeferredResponder& responder) {
        const auto request = std::make_shared<const hf::Request>(
            BuildRequest("GET", p.url, p.headers, p.timeout, p.redirect, p.insecureTls, kMaxDownloadBytes));
        const std::wstring path = PathExpansion::Expand(p.saveTo);
        const std::string requestId = p.async ? GenerateRequestId() : std::string();
        const HWND callerHwnd = caller.callerHwnd;
        const std::string callerWindowId = caller.windowId;

        HttpJobs::Get().RunNow([request, path, requestId, callerHwnd, callerWindowId, responder]() {
            using Result = api::Result<ht::DownloadResult>;
            try {
                if (auto failure = PrepareDownload(*request, path)) {
                    api::Send(responder, Result(std::move(*failure)));
                    return;
                }
            } catch (const std::exception& e) {
                api::Send(responder, Result(api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED)));
                return;
            }
            auto& jobs = HttpJobs::Get();
            if (requestId.empty()) {
                const bool accepted = jobs.Submit({}, {}, request->cancel, [request, path, responder]() {
                    try {
                        api::Send(responder, ToDownloadResult(DownloadTo(*request, path)));
                    } catch (const std::exception& e) {
                        api::Send(responder, Result(api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED)));
                    }
                });
                if (!accepted) api::Send(responder, Result(TooManyRequests()));
                return;
            }

            console::printf("[HTTP Download] Starting async download %s for: %s", requestId.c_str(),
                            hf::LogTarget(request->url).c_str());
            ht::DownloadResult receipt;
            receipt.requestId = requestId;
            receipt.async = true;
            receipt.message = "Download started";
            api::Send(responder, Result(std::move(receipt)));

            const bool accepted = jobs.Submit(
                requestId, callerWindowId, request->cancel, [request, path, requestId, callerHwnd, callerWindowId]() {
                    ht::DownloadCompletePayload result;
                    try {
                        result = DownloadEventPayload(requestId, DownloadTo(*request, path));
                    } catch (const std::exception& e) {
                        result = FailurePayload<ht::DownloadCompletePayload>(
                            requestId, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED));
                    }
                    EmitToCaller<ht::events::DownloadComplete>(callerHwnd, callerWindowId, std::move(result));
                });
            if (!accepted) {
                EmitToCaller<ht::events::DownloadComplete>(
                    callerHwnd, callerWindowId,
                    FailurePayload<ht::DownloadCompletePayload>(requestId, TooManyRequests()));
            }
        });
    }

    //==========================================================================
    // http.abort - Cancel an async HTTP request
    //==========================================================================
    api::Result<ht::AbortResult> HttpAbort(const ht::AbortParams& p) {
        ht::AbortResult result;
        result.requestId = p.requestId;
        result.cancelled = HttpJobs::Get().Abort(p.requestId);
        return result;
    }

    // 组件退出时取消全部请求，最多等 2 秒。没等到时钉住本模块，
    // 避免 WinHTTP 回调与工作线程进入已卸载的代码
    class HttpShutdownInitQuit : public initquit {
    public:
        void on_quit() override {
            // 从 on_quit 抛出会打断宿主的关停序列，自己兜住
            try {
                const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(2);
                HttpJobs::Get().Close();
                hf::Shutdown(std::chrono::seconds(2));
                const auto left = std::chrono::duration_cast<std::chrono::milliseconds>(
                    deadline - std::chrono::steady_clock::now());
                if (!HttpJobs::Get().WaitIdle(std::max(left, std::chrono::milliseconds(0)))) PinThisModule();
            } catch (...) {
            }
        }
    };

    initquit_factory_t<HttpShutdownInitQuit> g_httpShutdownInitQuit;

} // anonymous namespace

//==========================================================================
// Cancel all HTTP requests for a window (called on popup close)
//==========================================================================
void CancelAllHttpRequestsForWindow(const std::string& windowId) {
    const int count = HttpJobs::Get().AbortWindow(windowId);
    if (count > 0) {
        console::printf("[HTTP] Cancelled %d pending requests for window %s", count, windowId.c_str());
    }
}

//==========================================================================
// Register HTTP API
//==========================================================================
void RegisterHttpApi() {
    // Parameters, results and the saveTo security level come from
    // src/api/schema/http.ts through the generated types.
    api::RegisterApiDeferred("http.get", HttpGet);
    api::RegisterApiDeferred("http.post", HttpPost);
    api::RegisterApiDeferred("http.head", HttpHead);
    api::RegisterApiDeferred("http.download", HttpDownload);
    api::RegisterApiDeferred("http.put", HttpPut);
    api::RegisterApiDeferred("http.delete", HttpDelete);
    api::RegisterApiDeferred("http.patch", HttpPatch);
    api::RegisterApi("http.abort", HttpAbort);

    LOG("HTTP API registered (8 APIs)");
}
