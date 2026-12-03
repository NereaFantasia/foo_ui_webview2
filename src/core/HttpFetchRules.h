#pragma once
// HttpFetch 内核中不调用 WinHTTP 的规则：重定向地址解析、私有地址分类、响应头解析与截断判定。
// 单独成文件，测试工程不必引入 winsock2.h 即可编译

#include <cstdint>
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

// 本机、私有网段、链路本地、组播与保留地址返回 true。IPv6 中嵌入的 IPv4
// （映射、兼容、NAT64 与 6to4 形式）按其中的 IPv4 判断
bool IsPrivateAddress(const IpAddress& address);

// localhost 及其子域名，不区分大小写
bool IsLocalhostName(std::string_view host);

// 拆分 WINHTTP_QUERY_RAW_HEADERS_CRLF 的文本：跳过状态行，保留重复项与原始顺序
std::vector<Header> ParseRawHeaders(std::string_view raw);

// 按名称查找第一个响应头，不区分大小写
const Header* FindHeader(const std::vector<Header>& headers, std::string_view name);

// 十进制非负整数以外的值返回 nullopt
std::optional<std::uint64_t> ParseContentLength(std::string_view value);

// 响应声明了 Content-Length、收到的字节却更少时返回 true。
// HEAD 请求以及 1xx、204、304 响应本来没有响应体，不比较
bool IsTruncated(std::string_view method, int status, std::optional<std::uint64_t> contentLength,
                 std::uint64_t received);

// 日志里只出现协议、主机与端口，路径、查询串与用户信息都去掉
std::string LogTarget(std::string_view url);

}  // namespace http_fetch
