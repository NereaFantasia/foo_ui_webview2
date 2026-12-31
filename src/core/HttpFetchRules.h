#pragma once
// HttpFetch 内核中不调用 WinHTTP 的规则：重定向的地址解析与请求改写、私有地址分类、响应头解析与
// 截断判定。单独成文件，测试工程不必引入 winsock2.h 即可编译

#include <cstdint>
#include <map>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace http_fetch {

struct Header {
    std::string name;
    std::string value;
};

// IPv4 地址只用 bytes 的前 4 个字节。两种地址都按网络字节序存放
struct IpAddress {
    bool v6 = false;
    std::uint8_t bytes[16] = {};
};

// 以 base 为基准解析重定向的 Location（RFC 3986 §5.2），结果不含片段。
// base 必须是带主机的绝对地址，否则返回 nullopt
std::optional<std::string> ResolveReference(std::string_view base, std::string_view reference);

// Fetch 标准的重定向方法：303 把 GET、HEAD 以外的方法改成 GET，301、302 只把 POST 改成 GET
std::string FetchRedirectMethod(int status, std::string_view method);

// 按 Fetch 标准规整请求方法：DELETE、GET、HEAD、OPTIONS、POST、PUT 不区分大小写，转成大写，
// 另外 PATCH 也转成大写；其他方法原样返回。不是 RFC 9110 的 token，或者是 CONNECT、TRACE、TRACK 时返回空
std::optional<std::string> NormalizeFetchMethod(std::string_view method);

// 地址的来源：小写的协议与主机加端口，例如 "http://127.0.0.1:11434"。省略的端口按协议的默认端口补上。
// 不是带主机的绝对地址时返回空串
std::string Origin(std::string_view url);

// 两个绝对地址的来源相同时返回 true
bool SameOrigin(std::string_view a, std::string_view b);

// 带主机的 http 或 https 绝对地址
bool IsHttpUrl(std::string_view text);

// 页面申请访问的本机端点：http 或 https，主机为 localhost、127.0.0.0/8 的地址或 [::1]，
// 不带用户信息、查询串与片段，路径只能为空或 "/"。合规时返回它的 Origin，否则返回 nullopt
std::optional<std::string> LoopbackOrigin(std::string_view text);

// 跟随重定向时按 Fetch 标准删去请求头：方法改成 GET、不再带请求体时删去描述请求体的
// Content-Type、Content-Encoding、Content-Language、Content-Location；跨源时删去 Authorization、
// Proxy-Authorization、Cookie 与 Host，与 Node.js 的 fetch 相同
void StripRedirectHeaders(std::vector<Header>& headers, bool bodyDropped, bool crossOrigin);

// 本机、私有网段、链路本地、组播与保留地址返回 true。IPv6 中嵌入的 IPv4
// （映射、兼容、NAT64 与 6to4 形式）按其中的 IPv4 判断
bool IsPrivateAddress(const IpAddress& address);

// 127.0.0.0/8 与 ::1。IPv6 中嵌入的 IPv4 同样判断
bool IsLoopbackAddress(const IpAddress& address);

// 100.64.0.0/10（运营商级 NAT，Tailscale 也用这一段），嵌入 IPv6 的 IPv4 同样判断。
// IsPrivateAddress 不含这一段，只有 http.fetch 拦截它
bool IsSharedAddress(const IpAddress& address);

// localhost 及其子域名，不区分大小写
bool IsLocalhostName(std::string_view host);

// 拆分 WINHTTP_QUERY_RAW_HEADERS_CRLF 的文本：跳过状态行，保留重复项与原始顺序
std::vector<Header> ParseRawHeaders(std::string_view raw);

// 按名称查找第一个响应头，不区分大小写
const Header* FindHeader(const std::vector<Header>& headers, std::string_view name);

// http:fetchHead 的响应头：键名转小写，同名的值按出现顺序以 ", " 连接。
// Set-Cookie 的值里可能有逗号，不合并，按行放进 setCookie
struct MergedHeaders {
    std::map<std::string, std::string> headers;
    std::vector<std::string> setCookie;
};
MergedHeaders MergeHeaders(const std::vector<Header>& headers);

// 十进制非负整数以外的值返回 nullopt
std::optional<std::uint64_t> ParseContentLength(std::string_view value);

// 响应声明了 Content-Length、收到的字节却更少时返回 true。
// HEAD 请求以及 1xx、204、304 响应本来没有响应体，不比较
bool IsTruncated(std::string_view method, int status, std::optional<std::uint64_t> contentLength,
                 std::uint64_t received);

// 日志里只出现协议、主机与端口，路径、查询串与用户信息都去掉
std::string LogTarget(std::string_view url);

}  // namespace http_fetch
