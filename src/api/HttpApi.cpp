// HttpApi.cpp - http.* 方法：请求、下载与中止。网络部分由 core/HttpFetch 完成

#include "pch.h"
#include "api/HttpApi.h"
#include "api/HttpJobs.h"
#include "api/BridgeCore.h"
#include "api/CallerContext.h"
#include "api/ErrorEnvelope.h"
#include "api/EventEmit.h"
#include "api/TypedApi.h"
#include "api/WebviewApi.h"
#include "api/generated/HttpSchema.h"
#include "core/HttpFetch.h"
#include "core/WebViewContext.h"
#include "settings/LocalAccessConfig.h"
#include "settings/SecurityConfig.h"
#include "ui/MessageDialog.h"
#include "utils/I18n.h"
#include "utils/Base64.h"
#include "utils/PathExpansion.h"
#include "webview/WebViewHost.h"
#include <wincrypt.h>
#include <wil/resource.h>
#include <filesystem>
#include <random>
#include <unordered_map>
#include <variant>

#pragma comment(lib, "crypt32.lib")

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
            console_log::printf("[HTTP] DispatchHttpEventSafely(%s) failed: %s", E::kName, e.what());
        } catch (...) {
            console_log::printf("[HTTP] DispatchHttpEventSafely(%s) failed: unknown exception", E::kName);
        }
    }

    // 在主线程上把事件发给发起调用的页面。载荷经 shared_ptr 传递：响应体最大 100 MB，
    // 闭包被拷贝时不复制它；std::map 的移动在 MSVC 下会分配，放在闭包里会让闭包的移动可能抛出
    template <class E, class P>
    void EmitToCaller(HWND callerHwnd, const std::string& callerWindowId, P payload) {
        auto shared = std::make_shared<const P>(std::move(payload));
        fb2k::inMainThread([shared = std::move(shared), callerHwnd, callerWindowId = callerWindowId]() noexcept {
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

    using HttpJobs = fb2k_api::HttpJobs<hf::CancelSource>;
    using fb2k_api::HttpJobFailure;

    api::Failure JobFailure(HttpJobFailure why, bool download = false) {
        if (why == HttpJobFailure::Cancelled) {
            return api::Fail(download ? "Download cancelled" : "Request cancelled", ApiErrorCode::CANCELLED,
                             {{"cancelled", true}});
        }
        return api::Fail(why == HttpJobFailure::NoCapacity ? "Too many concurrent requests"
                                                          : "Failed to start HTTP worker",
                         ApiErrorCode::OPERATION_FAILED);
    }

    api::Failure ToFailure(const hf::Outcome& outcome, bool download) {
        switch (outcome.failure) {
        case hf::Failure::Cancelled:
            return JobFailure(HttpJobFailure::Cancelled, download);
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
            console_log::printf("[HTTP] TLS validation skipped for %s (user opt-in)", hf::LogTarget(url).c_str());
        }
        request.maxBytes = maxBytes;
        if (!security_config::IsLocalNetworkAccessAllowed()) {
            request.allowAddress = [](const hf::IpAddress& ip, std::string_view) { return !hf::IsPrivateAddress(ip); };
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
        // 用初始化捕获去掉字符串的顶层 const，避免移动闭包时复制字符串
        const auto request = std::make_shared<const hf::Request>(std::move(built));
        auto& jobs = HttpJobs::Get();

        if (!p.async) {
            jobs.Submit({}, {}, request->cancel, [request, base64, responder]() {
                try {
                    api::Send(responder, ToRequestResult<R>(Execute(*request, base64)));
                } catch (const std::exception& e) {
                    api::Send(responder, api::Result<R>(api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED)));
                }
            }, [responder](HttpJobFailure why) {
                api::Send(responder, api::Result<R>(JobFailure(why)));
            });
            return;
        }

        const std::string requestId = GenerateRequestId();
        console_log::printf("[HTTP Async] Starting async request %s for: %s", requestId.c_str(),
                        hf::LogTarget(p.url).c_str());
        R receipt;
        receipt.requestId = requestId;
        receipt.async = true;
        api::Send(responder, api::Result<R>(std::move(receipt)));

        const bool head = std::string_view(method) == "HEAD";
        const HWND callerHwnd = caller.callerHwnd;
        const std::string callerWindowId = caller.windowId;
        jobs.Submit(
            requestId, callerWindowId, request->cancel,
            [request, base64, head, requestId = requestId, callerHwnd, callerWindowId = callerWindowId]() {
                try {
                    PreparedResponse result(ResponseEventPayload(requestId, Execute(*request, base64), head));
                    console_log::printf("[HTTP Async] Request %s completed, emitting event", requestId.c_str());
                    EmitToCaller<ht::events::Response>(callerHwnd, callerWindowId, std::move(result));
                } catch (const std::exception& e) {
                    console_log::printf("[HTTP Async] Request %s failed: %s", requestId.c_str(), e.what());
                    FailureHook::LogAsync(ht::events::Response::kName, ApiErrorCode::OPERATION_FAILED, e.what(),
                                          requestId.c_str());
                    EmitToCaller<ht::events::Response>(
                        callerHwnd, callerWindowId,
                        FailurePayload<ht::ResponsePayload>(
                            requestId, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED)));
                }
            },
            [requestId = requestId, callerHwnd, callerWindowId = callerWindowId](HttpJobFailure why) {
                EmitToCaller<ht::events::Response>(callerHwnd, callerWindowId,
                                                   FailurePayload<ht::ResponsePayload>(requestId, JobFailure(why)));
            });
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

    std::optional<api::Failure> CreateParentDirectory(const std::wstring& path) {
        std::error_code error;
        const fs::path parent = fs::path(path).parent_path();
        if (!parent.empty() && !fs::exists(parent, error)) fs::create_directories(parent, error);
        if (error) {
            return api::Fail("Failed to create directory (error " + std::to_string(error.value()) + ")",
                             ApiErrorCode::OPERATION_FAILED);
        }
        return std::nullopt;
    }

    // 地址预检与建目录。失败时调用本身失败，与迁移前一致
    std::optional<api::Failure> PrepareDownload(const hf::Request& request, const std::wstring& path) {
        const hf::Outcome check = hf::Precheck(request);
        if (check.failure != hf::Failure::None) return ToFailure(check, true);
        return CreateParentDirectory(path);
    }

    // 响应体先写进 <path>.part，Commit 时再替换目标文件。没有 Commit 就析构时删除 .part，已有文件保持不变
    class PartFile {
    public:
        explicit PartFile(std::wstring path) : path_(std::move(path)), part_(path_ + L".part") {}
        ~PartFile() { Discard(); }
        PartFile(const PartFile&) = delete;
        PartFile& operator=(const PartFile&) = delete;

        bool Open() {
            file_.reset(CreateFileW(part_.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL,
                                    nullptr));
            opened_ = static_cast<bool>(file_);
            if (opened_) return true;
            error_ = "Failed to create output file";
            return false;
        }

        // 每次最多 64 KiB，一次 WriteFile 写完
        bool Write(const std::uint8_t* bytes, std::size_t size) {
            DWORD written = 0;
            if (WriteFile(file_.get(), bytes, static_cast<DWORD>(size), &written, nullptr) && written == size) return true;
            error_ = "Failed to write output file";
            return false;
        }

        bool Commit() {
            file_.reset();
            if (MoveFileExW(part_.c_str(), path_.c_str(), MOVEFILE_REPLACE_EXISTING)) {
                committed_ = true;
                return true;
            }
            error_ = "Failed to replace the output file";
            Discard();
            return false;
        }

        // Open、Write 或 Commit 失败时的英文原因，否则为空
        const char* Error() const { return error_; }

    private:
        void Discard() noexcept {
            file_.reset();
            if (opened_ && !committed_) DeleteFileW(part_.c_str());
        }

        const std::wstring path_;
        const std::wstring part_;
        wil::unique_hfile file_;
        const char* error_ = nullptr;
        bool opened_ = false;
        bool committed_ = false;
    };

    DownloadOutcome DownloadTo(const hf::Request& request, const std::wstring& path) {
        PartFile file(path);
        DWORD status = 0;
        hf::Handlers handlers;
        handlers.onHead = [&](const hf::ResponseHead& head) {
            status = static_cast<DWORD>(head.status);
            return file.Open();
        };
        handlers.onChunk = [&](const std::uint8_t* bytes, std::size_t size) { return file.Write(bytes, size); };
        const hf::Outcome outcome = hf::Perform(request, handlers);
        if (file.Error()) return api::Fail(file.Error(), ApiErrorCode::OPERATION_FAILED);
        if (outcome.failure != hf::Failure::None) return ToFailure(outcome, true);
        if (!file.Commit()) return api::Fail(file.Error(), ApiErrorCode::OPERATION_FAILED);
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

        using Result = api::Result<ht::DownloadResult>;
        const bool started = HttpJobs::Get().RunNow([request, path = path, requestId = requestId,
                                                     callerHwnd, callerWindowId = callerWindowId, responder]() {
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
                jobs.Submit({}, {}, request->cancel, [request, path = path, responder]() {
                    try {
                        api::Send(responder, ToDownloadResult(DownloadTo(*request, path)));
                    } catch (const std::exception& e) {
                        api::Send(responder, Result(api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED)));
                    }
                }, [responder](HttpJobFailure why) {
                    api::Send(responder, Result(JobFailure(why, true)));
                });
                return;
            }

            console_log::printf("[HTTP Download] Starting async download %s for: %s", requestId.c_str(),
                            hf::LogTarget(request->url).c_str());
            ht::DownloadResult receipt;
            receipt.requestId = requestId;
            receipt.async = true;
            receipt.message = "Download started";
            api::Send(responder, Result(std::move(receipt)));

            jobs.Submit(
                requestId, callerWindowId, request->cancel,
                [request, path = path, requestId = requestId, callerHwnd, callerWindowId = callerWindowId]() {
                    ht::DownloadCompletePayload result;
                    try {
                        result = DownloadEventPayload(requestId, DownloadTo(*request, path));
                    } catch (const std::exception& e) {
                        result = FailurePayload<ht::DownloadCompletePayload>(
                            requestId, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED));
                    }
                    EmitToCaller<ht::events::DownloadComplete>(callerHwnd, callerWindowId, std::move(result));
                },
                [requestId = requestId, callerHwnd, callerWindowId = callerWindowId](HttpJobFailure why) {
                    EmitToCaller<ht::events::DownloadComplete>(
                        callerHwnd, callerWindowId,
                        FailurePayload<ht::DownloadCompletePayload>(requestId, JobFailure(why, true)));
                });
        });
        if (!started) api::Send(responder, Result(JobFailure(HttpJobFailure::LaunchFailed, true)));
    }

    //==========================================================================
    // http.fetch：响应头、分块与结束三种事件只发给发起请求的页面
    //==========================================================================

    constexpr std::size_t kFetchFlushBytes = 64 * 1024;
    constexpr DWORD kFetchFlushDelayMs = 30;
    constexpr std::size_t kFetchMaxInFlight = 1024 * 1024;

    // 一个 http.fetch 请求的投递。工作线程与合并定时器把事件交给主线程，主线程发给页面。
    // 交给主线程的事件按调用顺序发出，所以头、各分块与结束的顺序不变
    class FetchStream : public std::enable_shared_from_this<FetchStream> {
    public:
        FetchStream(std::string requestId, HWND page, std::shared_ptr<hf::CancelSource> cancel,
                    std::shared_ptr<const std::atomic<bool>> suspended)
            : requestId_(std::move(requestId)), page_(page), cancel_(std::move(cancel)),
              suspended_(std::move(suspended)), timer_(CreateThreadpoolTimer(OnTimer, this, nullptr)) {}

        ~FetchStream() {
            if (!timer_) return;
            SetThreadpoolTimer(timer_, nullptr, 0, 0);
            WaitForThreadpoolTimerCallbacks(timer_, TRUE);
            CloseThreadpoolTimer(timer_);
        }

        FetchStream(const FetchStream&) = delete;
        FetchStream& operator=(const FetchStream&) = delete;

        const std::string& RequestId() const { return requestId_; }
        HWND Page() const { return page_; }

        // 页面导航或关闭：此后的事件都不再发出。只在主线程调用
        void Detach() {
            detached_ = true;
            cancel_->Cancel();
        }

        bool Suspended() const { return suspended_ && suspended_->load(); }

        // 页面还没取走的数据过多，或页面已深度挂起时暂停读取
        bool Paused() const { return inFlight_.load() > kFetchMaxInFlight || Suspended(); }

        void Head(const ht::FetchHeadPayload& payload) {
            std::lock_guard lock(mutex_);
            PostLocked<ht::events::FetchHead>(payload, 0);
        }

        void Progress(const ht::FetchProgressPayload& payload) {
            std::lock_guard lock(mutex_);
            PostLocked<ht::events::FetchProgress>(payload, 0);
        }

        void Append(const std::uint8_t* bytes, std::size_t size) {
            std::lock_guard lock(mutex_);
            const bool first = pending_.empty();
            pending_.append(reinterpret_cast<const char*>(bytes), size);
            if (pending_.size() >= kFetchFlushBytes || !timer_) {
                FlushLocked();
            } else if (first) {
                // 负值是相对时间，单位 100 纳秒
                LARGE_INTEGER due;
                due.QuadPart = -static_cast<LONGLONG>(kFetchFlushDelayMs) * 10000;
                FILETIME dueTime{static_cast<DWORD>(due.LowPart), static_cast<DWORD>(due.HighPart)};
                SetThreadpoolTimer(timer_, &dueTime, 0, 0);
            }
        }

        // 发出剩下的数据，然后发出结束事件。之后不再调用 Head 与 Append
        void End(const ht::FetchEndPayload& payload) {
            if (timer_) {
                SetThreadpoolTimer(timer_, nullptr, 0, 0);
                WaitForThreadpoolTimerCallbacks(timer_, TRUE);
            }
            std::lock_guard lock(mutex_);
            FlushLocked();
            PostLocked<ht::events::FetchEnd>(payload, 0);
        }

    private:
        static void CALLBACK OnTimer(PTP_CALLBACK_INSTANCE, PVOID context, PTP_TIMER) {
            auto* self = static_cast<FetchStream*>(context);
            try {
                std::lock_guard lock(self->mutex_);
                self->FlushLocked();
            } catch (...) {
                self->cancel_->Cancel();
            }
        }

        void FlushLocked() {
            if (pending_.empty()) return;
            ht::FetchChunkPayload chunk;
            chunk.requestId = requestId_;
            chunk.seq = seq_++;
            chunk.data = utils::Base64Encode(reinterpret_cast<const std::uint8_t*>(pending_.data()), pending_.size());
            const std::size_t size = pending_.size();
            pending_.clear();
            PostLocked<ht::events::FetchChunk>(chunk, size);
        }

        // JSON 在调用线程上生成。页面已不在时取消请求
        template <class E>
        void PostLocked(const typename E::Payload& payload, std::size_t bytes) {
            auto prepared = std::make_shared<const api::emit::Prepared<E>>(payload);
            inFlight_ += bytes;
            fb2k::inMainThread([self = shared_from_this(), prepared = std::move(prepared), bytes]() noexcept {
                try {
                    if (!self->detached_ && !api::emit::ToPage<E>(self->page_, *prepared)) self->cancel_->Cancel();
                } catch (...) {
                    self->cancel_->Cancel();
                }
                self->inFlight_ -= bytes;
            });
        }

        const std::string requestId_;
        const HWND page_;
        const std::shared_ptr<hf::CancelSource> cancel_;
        const std::shared_ptr<const std::atomic<bool>> suspended_;
        // 为空时不合并，每次读取都立即发出
        PTP_TIMER const timer_;
        std::mutex mutex_;
        std::string pending_;
        std::int64_t seq_ = 0;
        std::atomic<std::size_t> inFlight_{0};
        // 只在主线程读写
        bool detached_ = false;
    };

    // 进行中与排队中的 http.fetch，页面导航或关闭时按页面找出来。只在主线程读写
    std::unordered_map<std::string, std::shared_ptr<FetchStream>>& FetchStreams() {
        static std::unordered_map<std::string, std::shared_ptr<FetchStream>> streams;
        return streams;
    }

    std::chrono::milliseconds FetchTimeout(std::int64_t ms) {
        return std::chrono::milliseconds(std::max<std::int64_t>(ms, 0));
    }

    std::optional<std::string> DecodeBase64(const std::string& text) {
        DWORD size = 0;
        if (!CryptStringToBinaryA(text.c_str(), static_cast<DWORD>(text.size()), CRYPT_STRING_BASE64, nullptr, &size,
                                  nullptr, nullptr)) {
            return text.empty() ? std::optional<std::string>(std::string()) : std::nullopt;
        }
        std::string bytes(size, '\0');
        if (!CryptStringToBinaryA(text.c_str(), static_cast<DWORD>(text.size()), CRYPT_STRING_BASE64,
                                  reinterpret_cast<BYTE*>(bytes.data()), &size, nullptr, nullptr)) {
            return std::nullopt;
        }
        bytes.resize(size);
        return bytes;
    }

    ht::FetchEndPayload EndPayload(const std::string& requestId, const api::Failure& failure,
                                   std::uint64_t received) {
        const auto failed = FailurePayload<ht::ResponsePayload>(requestId, failure);
        ht::FetchEndPayload payload;
        payload.requestId = requestId;
        payload.bytes = static_cast<std::int64_t>(received);
        payload.success = false;
        payload.error = failed.error;
        payload.code = failed.code;
        payload.status = failed.status;
        payload.cancelled = failed.cancelled;
        return payload;
    }

    ht::FetchEndPayload EndPayload(const std::string& requestId, const hf::Outcome& outcome,
                                        std::uint64_t received) {
        if (outcome.failure == hf::Failure::None) {
            ht::FetchEndPayload payload;
            payload.requestId = requestId;
            payload.bytes = static_cast<std::int64_t>(received);
            payload.success = true;
            return payload;
        }
        api::Failure failure = ToFailure(outcome, false);
        if (outcome.failure == hf::Failure::TooLarge) failure.error = "Response exceeds maxBytes";
        if (outcome.failure == hf::Failure::AddressRejected && !outcome.redirected) {
            failure.error = "Access to local network is disabled. Call http.requestLocalAccess for a service on this "
                            "computer, or enable local network access in Advanced Settings.";
        }
        return EndPayload(requestId, failure, received);
    }

    constexpr auto kFetchProgressInterval = std::chrono::milliseconds(100);

    // saveTo 非空时，2xx 的响应体写入该文件，不发给页面
    void RunFetch(const std::shared_ptr<FetchStream>& stream, hf::Request request, const std::wstring& saveTo,
                  std::chrono::steady_clock::time_point calledAt) {
        // 总时限从调用算起，包括排队的时间
        if (request.totalTimeout.count() > 0) {
            const auto left = request.totalTimeout - std::chrono::duration_cast<std::chrono::milliseconds>(
                                                         std::chrono::steady_clock::now() - calledAt);
            if (left.count() <= 0) {
                hf::Outcome timedOut;
                timedOut.failure = hf::Failure::Network;
                timedOut.message = "Send failed: Connection timed out";
                stream->End(EndPayload(stream->RequestId(), timedOut, 0));
                return;
            }
            request.totalTimeout = left;
        }
        // 每个阶段最多每 100 ms 发一次，阶段结束时另发一次。页面挂起期间不发
        auto lastProgress = std::chrono::steady_clock::time_point{};
        const auto progress = [&stream, &lastProgress](const char* phase, std::uint64_t bytes,
                                                      std::optional<std::uint64_t> total, bool last) {
            const auto now = std::chrono::steady_clock::now();
            if (!last && now - lastProgress < kFetchProgressInterval) return;
            lastProgress = now;
            if (stream->Suspended()) return;
            ht::FetchProgressPayload payload;
            payload.requestId = stream->RequestId();
            payload.phase = phase;
            payload.bytes = static_cast<std::int64_t>(bytes);
            if (total) payload.total = static_cast<std::int64_t>(*total);
            stream->Progress(payload);
        };

        std::uint64_t received = 0;
        std::optional<PartFile> file;
        std::optional<std::uint64_t> fileTotal;
        std::optional<api::Failure> writeFailure;
        hf::Handlers handlers;
        if (!request.bodyFile.empty()) {
            handlers.onSent = [&progress](std::uint64_t sent, std::uint64_t total) {
                progress("send", sent, total, sent == total);
            };
        }
        handlers.onHead = [&](const hf::ResponseHead& head) {
            if (!saveTo.empty() && head.status >= 200 && head.status < 300) {
                writeFailure = CreateParentDirectory(saveTo);
                if (writeFailure) return false;
                file.emplace(saveTo);
                if (!file->Open()) {
                    writeFailure = api::Fail(file->Error(), ApiErrorCode::OPERATION_FAILED);
                    return false;
                }
                if (const hf::Header* length = hf::FindHeader(head.headers, "Content-Length")) {
                    fileTotal = hf::ParseContentLength(length->value);
                }
            }
            ht::FetchHeadPayload payload;
            payload.requestId = stream->RequestId();
            payload.status = head.status;
            hf::MergedHeaders merged = hf::MergeHeaders(head.headers);
            payload.headers = std::move(merged.headers);
            if (!merged.setCookie.empty()) payload.setCookie = std::move(merged.setCookie);
            payload.url = head.url;
            payload.redirected = head.redirected;
            payload.protocol = head.protocol;
            stream->Head(payload);
            return true;
        };
        handlers.onChunk = [&](const std::uint8_t* bytes, std::size_t size) {
            received += size;
            if (!file) {
                stream->Append(bytes, size);
                return true;
            }
            if (!file->Write(bytes, size)) {
                writeFailure = api::Fail(file->Error(), ApiErrorCode::OPERATION_FAILED);
                return false;
            }
            progress("receive", received, fileTotal, false);
            return true;
        };
        // 写入文件的响应体不经过页面，不必等页面
        handlers.paused = [&stream, &file] { return !file && stream->Paused(); };
        const hf::Outcome outcome = hf::Perform(request, handlers);

        const bool completed = !writeFailure && outcome.failure == hf::Failure::None;
        if (file && completed && !file->Commit()) {
            writeFailure = api::Fail(file->Error(), ApiErrorCode::OPERATION_FAILED);
        }
        const bool saved = file && !writeFailure && completed;
        // 失败时在发出 http:fetchEnd 之前删除 .part
        file.reset();
        if (writeFailure) {
            stream->End(EndPayload(stream->RequestId(), *writeFailure, received));
            return;
        }
        ht::FetchEndPayload end = EndPayload(stream->RequestId(), outcome, received);
        if (saved) {
            progress("receive", received, fileTotal, true);
            end.path = WideToUtf8(saveTo);
        }
        stream->End(end);
    }

    void HttpFetch(const ht::FetchParams& p, const CallerContext& caller, const DeferredResponder& responder) {
        using Result = api::Result<ht::FetchResult>;
        const std::optional<std::string> method = hf::NormalizeFetchMethod(p.method);
        if (!method) {
            api::Send(responder, Result(api::Fail("method must be an HTTP token other than CONNECT, TRACE and TRACK",
                                                  ApiErrorCode::INVALID_PARAMS)));
            return;
        }
        if ((p.body ? 1 : 0) + (p.bodyBase64 ? 1 : 0) + (p.bodyFile ? 1 : 0) > 1) {
            api::Send(responder, Result(api::Fail("Give at most one of body, bodyBase64 and bodyFile",
                                                  ApiErrorCode::INVALID_PARAMS)));
            return;
        }
        if (p.saveTo && *method == "HEAD") {
            api::Send(responder, Result(api::Fail("saveTo cannot be used with HEAD", ApiErrorCode::INVALID_PARAMS)));
            return;
        }
        if (p.password && !p.username) {
            api::Send(responder, Result(api::Fail("password requires username", ApiErrorCode::INVALID_PARAMS)));
            return;
        }
        std::string body;
        if (p.body) body = *p.body;
        if (p.bodyBase64) {
            auto decoded = DecodeBase64(*p.bodyBase64);
            if (!decoded) {
                api::Send(responder, Result(api::Fail("bodyBase64 is not valid Base64", ApiErrorCode::INVALID_PARAMS)));
                return;
            }
            body = std::move(*decoded);
        }
        // 事件只发给发起请求的页面，事先确认它能收到
        WebViewHost* host = WebViewContext::GetInstance().GetWebViewHost(caller.callerHwnd);
        if (!host || !WebViewContext::GetInstance().GetBridge(caller.callerHwnd)) {
            api::Send(responder, Result(api::Fail("The calling page cannot receive http.fetch events",
                                                  ApiErrorCode::OPERATION_FAILED)));
            return;
        }

        hf::Request request = BuildRequest(method->c_str(), p.url, p.headers, 0, p.redirect, p.insecureTls,
                                           static_cast<std::uint64_t>(p.maxBytes));
        request.body = std::move(body);
        if (p.bodyFile) request.bodyFile = PathExpansion::Expand(*p.bodyFile);
        const std::wstring saveTo = p.saveTo ? PathExpansion::Expand(*p.saveTo) : std::wstring();
        request.connectTimeout = FetchTimeout(p.connectTimeout);
        request.idleTimeout = FetchTimeout(p.idleTimeout);
        request.totalTimeout = FetchTimeout(p.totalTimeout);
        request.fetchRedirects = true;
        request.allowHttpsToHttp = false;
        request.http2 = true;
        request.autoLogonToIntranet = false;
        const std::optional<std::string> scope = ResolveCallerScope(caller);
        if (p.username) {
            request.username = *p.username;
            request.password = p.password.value_or("");
            request.sessionKey = scope.value_or("");
        }
        if (request.allowAddress) {
            // 本机地址只对本页面已获准的来源放行，见 http.requestLocalAccess
            std::vector<std::string> allowed;
            if (scope) allowed = local_access::AllowedOrigins(*scope);
            request.allowAddress = [allowed = std::move(allowed)](const hf::IpAddress& ip, std::string_view url) {
                if (!hf::IsPrivateAddress(ip) && !hf::IsSharedAddress(ip)) return true;
                return hf::IsLoopbackAddress(ip) &&
                       std::find(allowed.begin(), allowed.end(), hf::Origin(url)) != allowed.end();
            };
        }

        const std::string requestId = GenerateRequestId();
        console_log::printf("[HTTP Fetch] Starting %s for: %s", requestId.c_str(), hf::LogTarget(p.url).c_str());
        auto stream = std::make_shared<FetchStream>(requestId, caller.callerHwnd, request.cancel, host->SuspendedFlag());
        FetchStreams()[requestId] = stream;
        ht::FetchResult receipt;
        receipt.requestId = requestId;
        api::Send(responder, Result(std::move(receipt)));

        const auto calledAt = std::chrono::steady_clock::now();
        const auto finish = [requestId = requestId]() noexcept {
            try {
                // 已提交的事件仍需通过流登记响应页面导航，清理排在它们之后
                fb2k::inMainThread([requestId = requestId]() noexcept { FetchStreams().erase(requestId); });
            } catch (...) {
                // 主线程队列不可用时不能从工作线程改动流登记表
            }
        };
        const std::shared_ptr<hf::CancelSource> cancel = request.cancel;
        HttpJobs::Fetch().Submit(
            requestId, caller.windowId, cancel,
            [stream, request = std::make_shared<const hf::Request>(std::move(request)),
             saveTo = saveTo, calledAt, finish = finish]() {
                const auto cleanup = wil::scope_exit([&finish] { finish(); });
                try {
                    RunFetch(stream, *request, saveTo, calledAt);
                } catch (const std::exception& e) {
                    hf::Outcome failed;
                    failed.failure = hf::Failure::Network;
                    failed.message = e.what();
                    stream->End(EndPayload(stream->RequestId(), failed, 0));
                }
            },
            [stream, finish = finish](HttpJobFailure why) {
                const auto cleanup = wil::scope_exit([&finish] { finish(); });
                stream->End(EndPayload(stream->RequestId(), JobFailure(why), 0));
            });
    }

    //==========================================================================
    // http.requestLocalAccess：用户允许后，本页面的 http.fetch 可以访问该本机端点
    //==========================================================================

    constexpr size_t kMaxReasonChars = 200;

    // 用户允许时返回 true。对话框是模态的，会重入消息循环
    bool AskLocalAccess(HWND owner, const std::string& scope, const std::string& origin, const std::wstring& reason) {
        const std::wstring endpoint = pfc::stringcvt::string_wide_from_utf8(origin.c_str()).get_ptr();
        const std::wstring instruction = TR("Allow the ", "允许") + local_access::ScopeDisplayName(scope) +
                                         TR(" to connect to ", "连接 ") + endpoint + TR("?", "？");
        // 首选项路径用不换行空格连接，折行时整体移到下一行
        const std::wstring content =
            TR("Reason given by the page: ", "页面给出的理由：") + reason +
            TR("\n\nIf you allow it, the page can send requests to this service and read the responses. "
               "You can revoke this later in Preferences\u00A0>\u00A0Display\u00A0>\u00A0WebView2\u00A0UI.",
               "\n\n允许后，页面可以向这个服务发送请求并读取响应。之后可在 首选项\u00A0>\u00A0显示\u00A0>\u00A0WebView2\u00A0UI 中撤销。");
        message_dialog::Options dialog;
        dialog.owner = owner;
        dialog.instruction = instruction;
        dialog.content = content;
        dialog.buttons = {{IDYES, TR("Allow", "允许")}, {IDNO, TR("Don't allow", "不允许")}};
        dialog.defaultButton = IDNO;
        return message_dialog::Show(dialog) == IDYES;
    }

    api::Result<ht::RequestLocalAccessResult> HttpRequestLocalAccess(const ht::RequestLocalAccessParams& p,
                                                                     const CallerContext& caller) {
        const std::optional<std::string> origin = hf::LoopbackOrigin(p.origin);
        if (!origin) {
            return api::Fail("origin must be http or https on localhost, 127.0.0.0/8 or [::1], without a path",
                             ApiErrorCode::INVALID_PARAMS);
        }
        const std::wstring reason = pfc::stringcvt::string_wide_from_utf8(p.reason.c_str()).get_ptr();
        if (reason.size() > kMaxReasonChars) {
            return api::Fail("reason is longer than 200 characters", ApiErrorCode::INVALID_PARAMS);
        }
        const std::optional<std::string> scope = ResolveCallerScope(caller);
        if (!scope) {
            return api::Fail("This page cannot be allowed to reach local services", ApiErrorCode::PERMISSION_DENIED);
        }
        ht::RequestLocalAccessResult result;
        const std::vector<std::string> allowed = local_access::AllowedOrigins(*scope);
        result.granted = std::find(allowed.begin(), allowed.end(), *origin) != allowed.end();
        if (result.granted) return result;

        // 对话框打开期间消息循环照常运行，同一页面或其他页面可能再次调用
        static bool s_asking = false;
        if (s_asking) {
            return api::Fail("Another local access request is waiting for the user", ApiErrorCode::OPERATION_FAILED);
        }
        struct AskingScope {
            AskingScope() { s_asking = true; }
            ~AskingScope() { s_asking = false; }
        } asking;
        const HWND owner = caller.callerHwnd && IsWindow(caller.callerHwnd) ? GetAncestor(caller.callerHwnd, GA_ROOT)
                                                                            : core_api::get_main_window();
        result.granted = AskLocalAccess(owner, *scope, *origin, reason);
        if (result.granted) local_access::Allow(*scope, *origin);
        return result;
    }

    //==========================================================================
    // http.abort - Cancel an async HTTP request
    //==========================================================================
    api::Result<ht::AbortResult> HttpAbort(const ht::AbortParams& p) {
        ht::AbortResult result;
        result.requestId = p.requestId;
        result.cancelled = HttpJobs::Get().Abort(p.requestId) || HttpJobs::Fetch().Abort(p.requestId);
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
                HttpJobs::Fetch().Close();
                hf::Shutdown(std::chrono::seconds(2));
                const auto left = [&deadline] {
                    return std::max(std::chrono::duration_cast<std::chrono::milliseconds>(
                                        deadline - std::chrono::steady_clock::now()),
                                    std::chrono::milliseconds(0));
                };
                if (!HttpJobs::Get().WaitIdle(left()) || !HttpJobs::Fetch().WaitIdle(left())) PinThisModule();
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
    const int count = HttpJobs::Get().AbortWindow(windowId) + HttpJobs::Fetch().AbortWindow(windowId);
    if (count > 0) {
        console_log::printf("[HTTP] Cancelled %d pending requests for window %s", count, windowId.c_str());
    }
}

void CancelHttpFetchesForPage(HWND page) {
    std::vector<std::string> ids;
    for (const auto& [id, stream] : FetchStreams()) {
        if (stream->Page() != page) continue;
        stream->Detach();
        ids.push_back(id);
    }
    // 排队中的请求要经 Abort 才会立即结束，不等名额
    for (const auto& id : ids) HttpJobs::Fetch().Abort(id);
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
    api::RegisterApiDeferred("http.fetch", HttpFetch);
    api::RegisterApi("http.requestLocalAccess", HttpRequestLocalAccess);

    LOG("HTTP API registered (10 APIs)");
}
