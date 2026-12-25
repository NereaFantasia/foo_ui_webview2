#pragma once
// HTTP 请求内核：WinHTTP 异步模式，可在任何工作线程上调用，不依赖 foobar2000 SDK。
// 设计见 docs/superpowers/specs/2026-12-02-http-api-modernization-design.md §3

#include "core/HttpFetchRules.h"

#include <chrono>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <string_view>
#include <vector>

namespace http_fetch {

// 任何线程都可以调用 Cancel，请求正在等待的步骤立即结束
class CancelSource {
public:
    CancelSource();
    ~CancelSource();
    CancelSource(const CancelSource&) = delete;
    CancelSource& operator=(const CancelSource&) = delete;

    void Cancel() noexcept;
    bool IsCancelled() const noexcept;
    // Cancel 之后保持有信号的事件句柄
    void* EventHandle() const noexcept { return event_; }

private:
    void* event_;
};

enum class RedirectMode { Follow, Error, Manual };

struct Request {
    std::string method = "GET";
    std::string url;
    // 名称或值含换行符的请求头不发送
    std::vector<Header> headers;
    std::string body;
    // 非空时以这个文件作请求体，body 须为空。文件须小于 4 GiB；每次发送都重新打开文件并从头读取
    std::wstring bodyFile;
    // 0 表示不限。连接超时从每一跳开始，计到请求开始发送；空闲超时是此后两次进展之间的最长间隔
    std::chrono::milliseconds connectTimeout{0};
    std::chrono::milliseconds idleTimeout{0};
    std::chrono::milliseconds totalTimeout{0};
    // 跟随时最多 10 跳
    RedirectMode redirect = RedirectMode::Follow;
    // 跟随重定向时怎样改写请求。false：301、302、303 改为不带请求体的 GET，此后不再发送 headers。
    // true：按 Fetch 标准，见 FetchRedirectMethod 与 StripRedirectHeaders
    bool fetchRedirects = false;
    bool allowHttpsToHttp = true;
    // gzip 与 deflate。WinHTTP 解压后，响应头里不再有 Content-Encoding 与 Content-Length
    bool decompress = false;
    // 由调用方先核对宿主设置
    bool insecureTls = false;
    // 为 false 时只用 HTTP/1.1。为 true 时同时启用 HTTP/2 与 HTTP/3，系统不支持时逐级退回
    bool http2 = false;
    // 为 false 时只向代理自动发送当前 Windows 用户的凭据（PROXY_ONLY）。为 true 时沿用 WinHTTP 的缺省
    // 级别 MEDIUM，会向内网主机自动发送
    bool autoLogonToIntranet = true;
    // 0 表示不限
    std::uint64_t maxBytes = 0;
    // username 非空时，服务器返回 401 就用这对凭据应答一轮质询，Negotiate、NTLM、Digest、Basic 依次优先；
    // 跨源重定向之后不再应答。这样的请求使用按 sessionKey、首跳来源与用户名分开的会话，
    // 已认证的连接不会交给其他请求复用
    std::string username;
    std::string password;
    std::string sessionKey;
    // 为空时不限制地址。参数是要连接的地址与当前这一跳的 URL。会在 WinHTTP 的回调线程上调用，不能阻塞。
    // 经系统代理的请求只核对 URL 的主机，不核对实际连接的对端（对端是代理）
    std::function<bool(const IpAddress&, std::string_view url)> allowAddress;
    // 为空时由内核自建；Shutdown 同样能取消这个请求
    std::shared_ptr<CancelSource> cancel;
};

struct ResponseHead {
    int status = 0;
    std::vector<Header> headers;
    std::string url;
    bool redirected = false;
    // "http/1.1"、"h2" 或 "h3"
    std::string protocol;
};

// BodyFile：请求体文件打不开、读取失败、不小于 4 GiB，或者发送期间变短
enum class Failure {
    None, Network, Cancelled, TooLarge, AddressRejected, RedirectRejected, InvalidUrl, Aborted, BodyFile
};

struct Outcome {
    Failure failure = Failure::None;
    // 英文说明，不含 URL 的路径与查询串、请求头和响应内容
    std::string message;
    std::uint64_t bytes = 0;
    // redirect 为 Error 时被拒绝的重定向状态码
    int redirectStatus = 0;
    // 结束前已经跟随过重定向
    bool redirected = false;
};

struct Handlers {
    // 最终响应的头部到达时调用一次。返回 false 时请求以 Aborted 结束
    std::function<bool(const ResponseHead&)> onHead;
    // 返回 false 时请求以 Aborted 结束
    std::function<bool(const std::uint8_t*, std::size_t)> onChunk;
    // 每次读取响应体之前调用。返回 true 时暂停读取，20 ms 后再问。暂停期间空闲超时不计时，
    // 总时限与取消照常生效
    std::function<bool()> paused;
    // 发送 bodyFile 时每写出一块调用一次，参数是已写出与总共的字节数。请求重发时从 0 重新计数
    std::function<void(std::uint64_t sent, std::uint64_t total)> onSent;
};

// 在调用线程上执行到请求结束，handlers 也在这个线程上调用。handlers 抛出的异常会在
// 释放 WinHTTP 句柄之后继续向外传播
Outcome Perform(const Request& request, const Handlers& handlers);

struct MemoryResponse {
    // 最终响应的状态不是 2xx 时以 Aborted 结束，不读响应体
    Outcome outcome;
    // 最终响应的状态码，没有收到响应时为 0
    int status = 0;
    std::string body;
};

// 在调用线程上执行请求，把响应体读进内存。响应体超过请求的 maxBytes 时以 TooLarge 结束
MemoryResponse FetchToMemory(const Request& request);

// 只做 Perform 开头的检查：协议、URL 主机与 DNS 预检，不连接服务器
Outcome Precheck(const Request& request);

// 组件退出时调用一次。此后的请求以 Cancelled 结束；取消进行中的请求，最多等待 wait，
// 全部结束后关闭会话。没有等到时钉住本模块，避免 WinHTTP 回调进入已卸载的代码，并返回 false
bool Shutdown(std::chrono::milliseconds wait);

}  // namespace http_fetch
