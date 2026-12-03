#include "pch.h"
#include "core/HttpFetch.h"

#include "version.h"

#include <winsock2.h>
#include <ws2tcpip.h>
#include <winhttp.h>

#include <algorithm>
#include <atomic>
#include <condition_variable>
#include <mutex>
#include <optional>
#include <stdexcept>
#include <unordered_set>

#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "ws2_32.lib")

namespace http_fetch {
namespace {

using Clock = std::chrono::steady_clock;
constexpr Clock::time_point kNoDeadline = Clock::time_point::max();
constexpr int kMaxRedirects = 10;
constexpr DWORD kBufferSize = 64 * 1024;
constexpr wchar_t kUserAgent[] = L"foo_ui_webview2/" PLUGIN_VERSION_WSTR L" (WinHTTP)";

std::wstring Widen(std::string_view s) {
    if (s.empty()) return {};
    const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
    std::wstring w(static_cast<size_t>(n), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), w.data(), n);
    return w;
}

std::string Narrow(std::wstring_view w) {
    if (w.empty()) return {};
    const int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
    std::string s(static_cast<size_t>(n), '\0');
    WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), s.data(), n, nullptr, nullptr);
    return s;
}

HANDLE NewEvent(bool manualReset) {
    HANDLE event = CreateEventW(nullptr, manualReset, FALSE, nullptr);
    if (!event) throw std::runtime_error("CreateEvent failed");
    return event;
}

void PinModule() noexcept {
    HMODULE module = nullptr;
    GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_PIN,
                       reinterpret_cast<LPCWSTR>(&PinModule), &module);
}

std::string DescribeError(DWORD error) {
    switch (error) {
    case ERROR_WINHTTP_SECURE_FAILURE: return "TLS/SSL certificate verification failed";
    case ERROR_WINHTTP_CANNOT_CONNECT: return "Cannot connect to server";
    case ERROR_WINHTTP_TIMEOUT: return "Connection timed out";
    case ERROR_WINHTTP_NAME_NOT_RESOLVED: return "DNS name not resolved";
    case ERROR_WINHTTP_CONNECTION_ERROR: return "Connection error (reset or aborted)";
    case ERROR_WINHTTP_SECURE_CERT_DATE_INVALID: return "TLS certificate date is invalid";
    case ERROR_WINHTTP_SECURE_CERT_CN_INVALID: return "TLS certificate CN mismatch";
    case ERROR_WINHTTP_SECURE_INVALID_CA: return "TLS certificate authority is invalid or untrusted";
    case ERROR_WINHTTP_SECURE_CERT_REV_FAILED: return "TLS certificate revocation check failed";
    case ERROR_WINHTTP_SECURE_CERT_REVOKED: return "TLS certificate has been revoked";
    default: return "WinHTTP error (code " + std::to_string(error) + ")";
    }
}

Outcome Fail(Failure failure, std::string message) {
    Outcome outcome;
    outcome.failure = failure;
    outcome.message = std::move(message);
    return outcome;
}

// ---- 进程级状态 ----

struct State {
    std::mutex mutex;
    std::condition_variable idle;
    HINTERNET session = nullptr;
    bool shuttingDown = false;
    std::unordered_multiset<CancelSource*> active;
};

State& Global() {
    static State state;
    return state;
}

// 在 Shutdown 之后返回 false，请求不再开始
bool Enter(CancelSource* cancel) {
    State& g = Global();
    std::lock_guard lock(g.mutex);
    if (g.shuttingDown) return false;
    g.active.insert(cancel);
    return true;
}

void Leave(CancelSource* cancel) noexcept {
    try {
        State& g = Global();
        std::lock_guard lock(g.mutex);
        if (const auto it = g.active.find(cancel); it != g.active.end()) g.active.erase(it);
        if (g.active.empty()) g.idle.notify_all();
    } catch (...) {
    }
}

class ActiveScope {
public:
    explicit ActiveScope(CancelSource* cancel) : cancel_(cancel), entered_(Enter(cancel)) {}
    ~ActiveScope() {
        if (entered_) Leave(cancel_);
    }
    ActiveScope(const ActiveScope&) = delete;
    ActiveScope& operator=(const ActiveScope&) = delete;
    bool Entered() const { return entered_; }

private:
    CancelSource* cancel_;
    bool entered_;
};

HINTERNET Session() {
    State& g = Global();
    std::lock_guard lock(g.mutex);
    if (g.session || g.shuttingDown) return g.session;
    g.session = WinHttpOpen(kUserAgent, WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME,
                            WINHTTP_NO_PROXY_BYPASS, WINHTTP_FLAG_ASYNC);
    if (g.session) {
        // 旧系统不认识的选项以 ERROR_WINHTTP_INVALID_OPTION 失败，不影响使用
        DWORD on = TRUE;
        WinHttpSetOption(g.session, WINHTTP_OPTION_ASSURED_NON_BLOCKING_CALLBACKS, &on, sizeof on);
        WinHttpSetOption(g.session, WINHTTP_OPTION_DISABLE_GLOBAL_POOLING, &on, sizeof on);
    }
    return g.session;
}

// ---- 地址 ----

bool ToIp(const sockaddr* address, IpAddress& ip) {
    if (address->sa_family == AF_INET) {
        ip.v6 = false;
        memcpy(ip.bytes, &reinterpret_cast<const sockaddr_in*>(address)->sin_addr, 4);
        return true;
    }
    if (address->sa_family == AF_INET6) {
        ip.v6 = true;
        memcpy(ip.bytes, &reinterpret_cast<const sockaddr_in6*>(address)->sin6_addr, 16);
        return true;
    }
    return false;
}

bool ParseIp(std::wstring text, IpAddress& ip) {
    if (text.size() >= 2 && text.front() == L'[' && text.back() == L']') text = text.substr(1, text.size() - 2);
    if (InetPtonW(AF_INET, text.c_str(), ip.bytes) == 1) {
        ip.v6 = false;
        return true;
    }
    if (InetPtonW(AF_INET6, text.c_str(), ip.bytes) == 1) {
        ip.v6 = true;
        return true;
    }
    return false;
}

void EnsureWinsock() {
    static const int started = [] {
        WSADATA data;
        return WSAStartup(MAKEWORD(2, 2), &data);
    }();
    (void)started;
}

DWORD WaitMs(Clock::time_point deadline) {
    if (deadline == kNoDeadline) return INFINITE;
    const auto now = Clock::now();
    if (now >= deadline) return 0;
    const auto ms = std::chrono::ceil<std::chrono::milliseconds>(deadline - now).count();
    return static_cast<DWORD>(std::min<long long>(ms, INFINITE - 1));
}

// ---- 一跳请求的回调上下文 ----

struct Call {
    HANDLE done = NewEvent(false);
    HANDLE closed = NewEvent(true);
    HINTERNET request = nullptr;
    std::atomic<bool> closing{false};
    std::atomic<bool> sending{false};
    std::atomic<Clock::rep> sendingAt{0};
    std::atomic<bool> addressRejected{false};
    const std::function<bool(const IpAddress&)>* allowAddress = nullptr;
    // 以下三项由回调写入，工作线程在 done 有信号之后读取
    DWORD error = 0;
    DWORD available = 0;
    DWORD bytesRead = 0;

    Call() = default;
    Call(const Call&) = delete;
    Call& operator=(const Call&) = delete;
    ~Call() {
        CloseHandle(done);
        CloseHandle(closed);
    }

    // 取消、超时与地址被拒都靠关闭请求句柄结束，工作线程与回调都可能先到
    void CloseRequest() noexcept {
        if (request && !closing.exchange(true)) WinHttpCloseHandle(request);
    }
};

bool ViaProxy(HINTERNET request) {
    WINHTTP_PROXY_INFO info{};
    DWORD size = sizeof info;
    if (!WinHttpQueryOption(request, WINHTTP_OPTION_PROXY, &info, &size)) return false;
    if (info.lpszProxy) GlobalFree(info.lpszProxy);
    if (info.lpszProxyBypass) GlobalFree(info.lpszProxyBypass);
    return info.dwAccessType == WINHTTP_ACCESS_TYPE_NAMED_PROXY;
}

void RejectAddress(Call& call) noexcept {
    call.addressRejected.store(true);
    call.CloseRequest();
}

// 连接前先按 WinHTTP 报告的 IP 核对，使得 DNS 重绑定到私有地址时，无论端口开着与否，页面看到的都是
// “地址被拒”。这个通知不带端口，也解析不出时交给发送前的核对
void CheckConnectingAddress(Call& call, HINTERNET request, const wchar_t* text) {
    IpAddress ip;
    if (text && ParseIp(text, ip) && !(*call.allowAddress)(ip) && !ViaProxy(request)) RejectAddress(call);
}

// 这是请求头发出前最后一个能看到对端地址的回调。查不到地址时同样拒绝
void CheckConnectedAddress(Call& call, HINTERNET request) {
    WINHTTP_CONNECTION_INFO info{};
    info.cbSize = sizeof info;
    DWORD size = sizeof info;
    IpAddress ip;
    if (WinHttpQueryOption(request, WINHTTP_OPTION_CONNECTION_INFO, &info, &size) &&
        ToIp(reinterpret_cast<const sockaddr*>(&info.RemoteAddress), ip) && (*call.allowAddress)(ip)) {
        return;
    }
    if (!ViaProxy(request)) RejectAddress(call);
}

// 回调只记录结果、置事件。例外是两处地址核对：它们要在请求发出前查询并关闭句柄
void CALLBACK OnStatus(HINTERNET handle, DWORD_PTR context, DWORD status, LPVOID info, DWORD length) {
    auto* call = reinterpret_cast<Call*>(context);
    if (!call) return;
    try {
        switch (status) {
        case WINHTTP_CALLBACK_STATUS_CONNECTING_TO_SERVER:
            if (call->allowAddress) CheckConnectingAddress(*call, handle, static_cast<const wchar_t*>(info));
            break;
        case WINHTTP_CALLBACK_STATUS_SENDING_REQUEST:
            call->sendingAt.store(Clock::now().time_since_epoch().count());
            call->sending.store(true);
            if (call->allowAddress) CheckConnectedAddress(*call, handle);
            break;
        case WINHTTP_CALLBACK_STATUS_DATA_AVAILABLE:
            call->available = *static_cast<const DWORD*>(info);
            call->error = 0;
            SetEvent(call->done);
            break;
        case WINHTTP_CALLBACK_STATUS_READ_COMPLETE:
            call->bytesRead = length;
            call->error = 0;
            SetEvent(call->done);
            break;
        case WINHTTP_CALLBACK_STATUS_SENDREQUEST_COMPLETE:
        case WINHTTP_CALLBACK_STATUS_HEADERS_AVAILABLE:
        case WINHTTP_CALLBACK_STATUS_WRITE_COMPLETE:
            call->error = 0;
            SetEvent(call->done);
            break;
        case WINHTTP_CALLBACK_STATUS_REQUEST_ERROR:
            call->error = static_cast<const WINHTTP_ASYNC_RESULT*>(info)->dwError;
            SetEvent(call->done);
            break;
        case WINHTTP_CALLBACK_STATUS_HANDLE_CLOSING:
            SetEvent(call->closed);
            break;
        default:
            break;
        }
    } catch (...) {
        // 地址核对的回调抛出时按拒绝处理
        RejectAddress(*call);
    }
}

constexpr DWORD kCallbackFlags = WINHTTP_CALLBACK_FLAG_ALL_COMPLETIONS | WINHTTP_CALLBACK_FLAG_HANDLES |
                                 WINHTTP_CALLBACK_FLAG_SEND_REQUEST | WINHTTP_CALLBACK_FLAG_CONNECT_TO_SERVER;

// 一跳的连接与请求句柄。析构时关闭请求句柄并等到 HANDLE_CLOSING：这是最后一个回调，
// 之后 Call 才能复用或释放
class Hop {
public:
    explicit Hop(Call& call) : call_(call) {}
    Hop(const Hop&) = delete;
    Hop& operator=(const Hop&) = delete;
    ~Hop() {
        if (call_.request) {
            call_.CloseRequest();
            if (callbackSet_) WaitForSingleObject(call_.closed, INFINITE);
            call_.request = nullptr;
        }
        if (connect_) WinHttpCloseHandle(connect_);
    }

    bool Open(HINTERNET session, const std::wstring& host, INTERNET_PORT port, const std::wstring& method,
              const std::wstring& path, bool https) {
        ResetEvent(call_.done);
        ResetEvent(call_.closed);
        call_.closing.store(false);
        call_.sending.store(false);
        call_.error = 0;
        connect_ = WinHttpConnect(session, host.c_str(), port, 0);
        if (!connect_) return false;
        call_.request = WinHttpOpenRequest(connect_, method.c_str(), path.c_str(), nullptr, WINHTTP_NO_REFERER,
                                           WINHTTP_DEFAULT_ACCEPT_TYPES, https ? WINHTTP_FLAG_SECURE : 0);
        if (!call_.request) return false;
        auto context = reinterpret_cast<DWORD_PTR>(&call_);
        if (!WinHttpSetOption(call_.request, WINHTTP_OPTION_CONTEXT_VALUE, &context, sizeof context)) return false;
        if (WinHttpSetStatusCallback(call_.request, OnStatus, kCallbackFlags, 0) == WINHTTP_INVALID_STATUS_CALLBACK) {
            return false;
        }
        callbackSet_ = true;
        return true;
    }

private:
    Call& call_;
    HINTERNET connect_ = nullptr;
    bool callbackSet_ = false;
};

enum class Step { Done, Cancelled, TimedOut };

Step WaitFor(const Call& call, const CancelSource& cancel, Clock::time_point deadline) {
    HANDLE handles[2] = {call.done, cancel.EventHandle()};
    const DWORD result = WaitForMultipleObjects(2, handles, FALSE, WaitMs(deadline));
    if (result == WAIT_OBJECT_0) return Step::Done;
    if (result == WAIT_OBJECT_0 + 1) return Step::Cancelled;
    return Step::TimedOut;
}

struct Target {
    std::wstring host;
    INTERNET_PORT port = 0;
    std::wstring path;
    bool https = false;
};

std::optional<Outcome> ParseTarget(const std::string& url, Target& target) {
    const std::wstring wide = Widen(url);
    URL_COMPONENTS parts{};
    parts.dwStructSize = sizeof parts;
    parts.dwHostNameLength = static_cast<DWORD>(-1);
    parts.dwUrlPathLength = static_cast<DWORD>(-1);
    parts.dwExtraInfoLength = static_cast<DWORD>(-1);
    if (wide.empty() || !WinHttpCrackUrl(wide.c_str(), static_cast<DWORD>(wide.size()), 0, &parts)) {
        return Fail(Failure::InvalidUrl, "Invalid URL");
    }
    if (parts.nScheme != INTERNET_SCHEME_HTTP && parts.nScheme != INTERNET_SCHEME_HTTPS) {
        return Fail(Failure::InvalidUrl, "Only http and https protocols are allowed");
    }
    target.host.assign(parts.lpszHostName, parts.dwHostNameLength);
    if (target.host.empty()) return Fail(Failure::InvalidUrl, "Invalid URL");
    target.port = parts.nPort;
    target.https = parts.nScheme == INTERNET_SCHEME_HTTPS;
    if (parts.lpszUrlPath) target.path.assign(parts.lpszUrlPath, parts.dwUrlPathLength);
    if (parts.lpszExtraInfo) target.path.append(parts.lpszExtraInfo, parts.dwExtraInfoLength);
    target.path.erase(std::min(target.path.find(L'#'), target.path.size()));
    if (target.path.empty() || target.path.front() != L'/') target.path.insert(0, 1, L'/');
    return std::nullopt;
}

// URL 主机的预检：localhost 与 IP 字面量直接核对，其余主机名解析后逐个核对。
// 解析失败不算失败：只能走代理的网络里本机常常解析不了外网域名，直连时则由连接后的核对把关
std::optional<Outcome> CheckHost(const std::wstring& host, const Request& request, const CancelSource& cancel,
                                 Clock::time_point deadline) {
    if (!request.allowAddress) return std::nullopt;
    const Outcome rejected = Fail(Failure::AddressRejected, "Address not allowed");

    IpAddress ip;
    if (IsLocalhostName(Narrow(host))) {
        ip.bytes[0] = 127;
        ip.bytes[3] = 1;
        return request.allowAddress(ip) ? std::nullopt : std::optional(rejected);
    }
    if (ParseIp(host, ip)) return request.allowAddress(ip) ? std::nullopt : std::optional(rejected);

    EnsureWinsock();
    ADDRINFOEXW hints{};
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    OVERLAPPED overlapped{};
    overlapped.hEvent = NewEvent(true);
    PADDRINFOEXW results = nullptr;
    HANDLE lookup = nullptr;
    int rc = GetAddrInfoExW(host.c_str(), nullptr, NS_ALL, nullptr, &hints, &results, nullptr, &overlapped,
                            nullptr, &lookup);
    std::optional<Outcome> outcome;
    if (rc == WSA_IO_PENDING) {
        HANDLE handles[2] = {overlapped.hEvent, cancel.EventHandle()};
        const DWORD wait = WaitForMultipleObjects(2, handles, FALSE, WaitMs(deadline));
        if (wait != WAIT_OBJECT_0) {
            GetAddrInfoExCancel(&lookup);
            outcome = wait == WAIT_OBJECT_0 + 1 ? Fail(Failure::Cancelled, "Request cancelled")
                                                : Fail(Failure::Network, "Send failed: Connection timed out");
        }
        // 取消之后查询仍会结束并置位事件，结果要等它结束才能释放
        WaitForSingleObject(overlapped.hEvent, INFINITE);
        rc = GetAddrInfoExOverlappedResult(&overlapped);
    }
    CloseHandle(overlapped.hEvent);
    if (!outcome && rc == NO_ERROR) {
        for (const ADDRINFOEXW* entry = results; entry; entry = entry->ai_next) {
            if (entry->ai_addr && ToIp(entry->ai_addr, ip) && !request.allowAddress(ip)) {
                outcome = rejected;
                break;
            }
        }
    }
    if (results) FreeAddrInfoExW(results);
    return outcome;
}

bool IsRedirect(DWORD status) {
    return status == 301 || status == 302 || status == 303 || status == 307 || status == 308;
}

void SetHopOptions(HINTERNET request, const Request& options, bool https, bool firstHop) {
    DWORD policy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
    WinHttpSetOption(request, WINHTTP_OPTION_REDIRECT_POLICY, &policy, sizeof policy);
    if (options.decompress) {
        DWORD flags = WINHTTP_DECOMPRESSION_FLAG_ALL;
        WinHttpSetOption(request, WINHTTP_OPTION_DECOMPRESSION, &flags, sizeof flags);
    }
    if (https && options.insecureTls) {
        DWORD flags = SECURITY_FLAG_IGNORE_UNKNOWN_CA | SECURITY_FLAG_IGNORE_CERT_DATE_INVALID |
                      SECURITY_FLAG_IGNORE_CERT_CN_INVALID | SECURITY_FLAG_IGNORE_CERT_WRONG_USAGE;
        WinHttpSetOption(request, WINHTTP_OPTION_SECURITY_FLAGS, &flags, sizeof flags);
    }
    // 计时由工作线程负责。WinHTTP 自己的超时只作兜底，设得比内核的都长；
    // 解析超时保持默认，非默认值会让每次解析多开一个线程
    const auto longest = std::max({options.connectTimeout, options.idleTimeout, options.totalTimeout});
    if (longest.count() > 0) {
        const int backstop = static_cast<int>(std::min<long long>(longest.count() + 5000, INT_MAX));
        WinHttpSetTimeouts(request, 0, backstop, backstop, backstop);
        DWORD receive = static_cast<DWORD>(backstop);
        WinHttpSetOption(request, WINHTTP_OPTION_RECEIVE_RESPONSE_TIMEOUT, &receive, sizeof receive);
    }
    if (!firstHop) return;
    for (const Header& header : options.headers) {
        const auto hasLineBreak = [](const std::string& s) { return s.find_first_of("\r\n") != std::string::npos; };
        if (hasLineBreak(header.name) || hasLineBreak(header.value)) continue;
        const std::wstring line = Widen(header.name) + L": " + Widen(header.value);
        WinHttpAddRequestHeaders(request, line.c_str(), static_cast<DWORD>(-1), WINHTTP_ADDREQ_FLAG_ADD);
    }
}

std::vector<Header> QueryHeaders(HINTERNET request) {
    DWORD size = 0;
    (void)WinHttpQueryHeaders(request, WINHTTP_QUERY_RAW_HEADERS_CRLF, WINHTTP_HEADER_NAME_BY_INDEX, nullptr, &size,
                        WINHTTP_NO_HEADER_INDEX);
    if (size == 0) return {};
    std::wstring raw(size / sizeof(wchar_t) + 1, L'\0');
    if (!WinHttpQueryHeaders(request, WINHTTP_QUERY_RAW_HEADERS_CRLF, WINHTTP_HEADER_NAME_BY_INDEX, raw.data(),
                             &size, WINHTTP_NO_HEADER_INDEX)) {
        return {};
    }
    raw.resize(size / sizeof(wchar_t));
    return ParseRawHeaders(Narrow(raw));
}

class Runner {
public:
    Runner(const Request& request, const Handlers& handlers, const CancelSource& cancel)
        : request_(request), handlers_(handlers), cancel_(cancel) {
        if (request.totalTimeout.count() > 0) totalDeadline_ = Clock::now() + request.totalTimeout;
        if (request.allowAddress) call_.allowAddress = &request.allowAddress;
    }

    Outcome Run() {
        std::string url = request_.url;
        std::string method = request_.method;
        std::string body = request_.body;
        bool previousHttps = false;
        for (int hop = 0;; ++hop) {
            Target target;
            if (auto failure = ParseTarget(url, target)) return Finish(std::move(*failure));
            if (hop > 0 && previousHttps && !target.https && !request_.allowHttpsToHttp) {
                return Finish(Fail(Failure::RedirectRejected, "Redirect from HTTPS to HTTP is not allowed"));
            }
            previousHttps = target.https;
            connectDeadline_ = request_.connectTimeout.count() > 0 ? Clock::now() + request_.connectTimeout
                                                                    : kNoDeadline;
            if (auto failure = CheckHost(target.host, request_, cancel_, Earliest(connectDeadline_))) {
                return Finish(std::move(*failure));
            }

            HINTERNET session = Session();
            if (!session) {
                return Finish(cancel_.IsCancelled() ? Fail(Failure::Cancelled, "Request cancelled")
                                                    : Fail(Failure::Network, "Failed to open HTTP session"));
            }
            Hop handles(call_);
            if (!handles.Open(session, target.host, target.port, Widen(method), target.path, target.https)) {
                return Finish(Fail(Failure::Network, "Failed to create request"));
            }
            SetHopOptions(call_.request, request_, target.https, hop == 0);

            if (auto failure = Exchange(body)) return Finish(std::move(*failure));

            DWORD status = 0;
            DWORD size = sizeof status;
            (void)WinHttpQueryHeaders(call_.request, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                      WINHTTP_HEADER_NAME_BY_INDEX, &status, &size, WINHTTP_NO_HEADER_INDEX);
            ResponseHead head;
            head.status = static_cast<int>(status);
            head.headers = QueryHeaders(call_.request);
            head.url = url;
            head.redirected = redirected_;

            if (IsRedirect(status) && request_.redirect == RedirectMode::Error) {
                Outcome outcome = Fail(Failure::RedirectRejected, "Redirect not allowed");
                outcome.redirectStatus = static_cast<int>(status);
                return Finish(std::move(outcome));
            }
            if (IsRedirect(status) && request_.redirect == RedirectMode::Follow) {
                if (hop + 1 > kMaxRedirects) {
                    return Finish(Fail(Failure::RedirectRejected, "Too many redirects (limit: 10)"));
                }
                const Header* location = FindHeader(head.headers, "Location");
                if (!location || location->value.empty()) {
                    return Finish(Fail(Failure::RedirectRejected, "Redirect without Location header"));
                }
                auto next = ResolveReference(url, location->value);
                if (!next) return Finish(Fail(Failure::InvalidUrl, "Invalid URL"));
                url = std::move(*next);
                if (status == 301 || status == 302 || status == 303) {
                    method = "GET";
                    body.clear();
                }
                redirected_ = true;
                continue;
            }

            if (handlers_.onHead && !handlers_.onHead(head)) {
                return Finish(Fail(Failure::Aborted, "Aborted by the caller"));
            }
            return Finish(ReadBody(method, head));
        }
    }

private:
    Clock::time_point Earliest(Clock::time_point deadline) const { return std::min(deadline, totalDeadline_); }

    Outcome Finish(Outcome outcome) const {
        outcome.redirected = redirected_;
        return outcome;
    }

    // 等待一次异步操作。连接阶段按连接超时计，请求开始发送之后按空闲超时计。
    // allowResend 时，WinHTTP 要求重发的结果不关闭句柄，只置 resendRequested_
    std::optional<Outcome> Await(const char* stage, bool allowResend = false) {
        for (;;) {
            const bool sending = call_.sending.load();
            Clock::time_point deadline = connectDeadline_;
            if (sending) {
                const Clock::time_point since{Clock::duration(call_.sendingAt.load())};
                deadline = request_.idleTimeout.count() > 0 ? std::max(since, idleFrom_) + request_.idleTimeout
                                                            : kNoDeadline;
            }
            const Step step = WaitFor(call_, cancel_, Earliest(deadline));
            if (step == Step::TimedOut && !sending && call_.sending.load()) continue;
            const bool rejected = call_.addressRejected.load();
            if (step == Step::Done && !rejected && call_.error == 0) {
                idleFrom_ = Clock::now();
                return std::nullopt;
            }
            if (step == Step::Done && !rejected && allowResend && call_.error == ERROR_WINHTTP_RESEND_REQUEST) {
                resendRequested_ = true;
                return std::nullopt;
            }
            call_.CloseRequest();
            if (call_.addressRejected.load()) return Fail(Failure::AddressRejected, "Address not allowed");
            if (step == Step::Cancelled || cancel_.IsCancelled()) return Fail(Failure::Cancelled, "Request cancelled");
            const DWORD error = step == Step::TimedOut ? ERROR_WINHTTP_TIMEOUT : call_.error;
            // 服务器开始应答之前，WinHTTP 不报告发送完成（§12）。请求已经开始发送时，
            // 发送阶段的超时其实是在等服务器应答
            const bool awaitingResponse = std::string_view(stage) == "Send" && call_.sending.load();
            return Fail(Failure::Network,
                        std::string(awaitingResponse ? "Receive" : stage) + " failed: " + DescribeError(error));
        }
    }

    // 发送请求并等到响应头。WinHTTP 要求重发时最多再发两次
    std::optional<Outcome> Exchange(const std::string& body) {
        for (int attempt = 0;; ++attempt) {
            void* data = body.empty() ? WINHTTP_NO_REQUEST_DATA : const_cast<char*>(body.data());
            const auto length = static_cast<DWORD>(body.size());
            if (!WinHttpSendRequest(call_.request, WINHTTP_NO_ADDITIONAL_HEADERS, 0, data, length, length,
                                    reinterpret_cast<DWORD_PTR>(&call_))) {
                return Fail(Failure::Network, "Send failed: " + DescribeError(GetLastError()));
            }
            if (auto failure = Await("Send")) return failure;
            if (!WinHttpReceiveResponse(call_.request, nullptr)) {
                return Fail(Failure::Network, "Receive failed: " + DescribeError(GetLastError()));
            }
            if (auto failure = Await("Receive", attempt < 2)) return failure;
            if (!resendRequested_) return std::nullopt;
            resendRequested_ = false;
        }
    }

    Outcome ReadBody(const std::string& method, const ResponseHead& head) {
        std::vector<std::uint8_t> buffer(kBufferSize);
        std::uint64_t received = 0;
        for (;;) {
            if (!WinHttpQueryDataAvailable(call_.request, nullptr)) {
                return Fail(Failure::Network, "Read failed: " + DescribeError(GetLastError()));
            }
            if (auto failure = Await("Read")) return std::move(*failure);
            const DWORD want = call_.available ? std::min(call_.available, kBufferSize) : kBufferSize;
            if (!WinHttpReadData(call_.request, buffer.data(), want, nullptr)) {
                return Fail(Failure::Network, "Read failed: " + DescribeError(GetLastError()));
            }
            if (auto failure = Await("Read")) return std::move(*failure);
            if (call_.bytesRead == 0) break;
            received += call_.bytesRead;
            if (request_.maxBytes != 0 && received > request_.maxBytes) {
                return Fail(Failure::TooLarge, "Response exceeds the size limit");
            }
            if (handlers_.onChunk && !handlers_.onChunk(buffer.data(), call_.bytesRead)) {
                return Fail(Failure::Aborted, "Aborted by the caller");
            }
        }
        const Header* length = FindHeader(head.headers, "Content-Length");
        if (IsTruncated(method, head.status, length ? ParseContentLength(length->value) : std::nullopt, received)) {
            return Fail(Failure::Network, "Read failed: the response ended before Content-Length bytes arrived");
        }
        Outcome outcome;
        outcome.bytes = received;
        return outcome;
    }

    const Request& request_;
    const Handlers& handlers_;
    const CancelSource& cancel_;
    Call call_;
    Clock::time_point totalDeadline_ = kNoDeadline;
    Clock::time_point connectDeadline_ = kNoDeadline;
    Clock::time_point idleFrom_;
    bool redirected_ = false;
    bool resendRequested_ = false;
};

}  // namespace

CancelSource::CancelSource() : event_(NewEvent(true)) {}

CancelSource::~CancelSource() { CloseHandle(static_cast<HANDLE>(event_)); }

void CancelSource::Cancel() noexcept { SetEvent(static_cast<HANDLE>(event_)); }

bool CancelSource::IsCancelled() const noexcept {
    return WaitForSingleObject(static_cast<HANDLE>(event_), 0) == WAIT_OBJECT_0;
}

Outcome Perform(const Request& request, const Handlers& handlers) {
    const auto cancel = request.cancel ? request.cancel : std::make_shared<CancelSource>();
    const ActiveScope scope(cancel.get());
    if (!scope.Entered() || cancel->IsCancelled()) return Fail(Failure::Cancelled, "Request cancelled");
    Runner runner(request, handlers, *cancel);
    return runner.Run();
}

Outcome Precheck(const Request& request) {
    const auto cancel = request.cancel ? request.cancel : std::make_shared<CancelSource>();
    const ActiveScope scope(cancel.get());
    if (!scope.Entered() || cancel->IsCancelled()) return Fail(Failure::Cancelled, "Request cancelled");
    Target target;
    if (auto failure = ParseTarget(request.url, target)) return std::move(*failure);
    const auto now = Clock::now();
    auto deadline = kNoDeadline;
    if (request.connectTimeout.count() > 0) deadline = now + request.connectTimeout;
    if (request.totalTimeout.count() > 0) deadline = std::min(deadline, now + request.totalTimeout);
    if (auto failure = CheckHost(target.host, request, *cancel, deadline)) return std::move(*failure);
    return {};
}

bool Shutdown(std::chrono::milliseconds wait) {
    State& g = Global();
    std::unique_lock lock(g.mutex);
    g.shuttingDown = true;
    for (CancelSource* cancel : g.active) cancel->Cancel();
    if (!g.idle.wait_for(lock, wait, [&g] { return g.active.empty(); })) {
        PinModule();
        return false;
    }
    if (g.session) {
        WinHttpCloseHandle(g.session);
        g.session = nullptr;
    }
    return true;
}

}  // namespace http_fetch
