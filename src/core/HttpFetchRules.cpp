#include "pch.h"
#include "core/HttpFetchRules.h"

#include <algorithm>
#include <cctype>

namespace http_fetch {
namespace {

bool IEquals(std::string_view a, std::string_view b) {
    if (a.size() != b.size()) return false;
    for (size_t i = 0; i < a.size(); ++i) {
        if (std::tolower(static_cast<unsigned char>(a[i])) != std::tolower(static_cast<unsigned char>(b[i]))) {
            return false;
        }
    }
    return true;
}

std::string_view Trim(std::string_view s) {
    const auto isSpace = [](char c) { return c == ' ' || c == '\t' || c == '\r' || c == '\n'; };
    while (!s.empty() && isSpace(s.front())) s.remove_prefix(1);
    while (!s.empty() && isSpace(s.back())) s.remove_suffix(1);
    return s;
}

// RFC 3986 的 scheme 名：字母开头，后接字母、数字、+、-、.，在任何 /、?、# 之前出现冒号
size_t SchemeLength(std::string_view s) {
    if (s.empty() || !std::isalpha(static_cast<unsigned char>(s[0]))) return 0;
    for (size_t i = 1; i < s.size(); ++i) {
        const auto c = static_cast<unsigned char>(s[i]);
        if (c == ':') return i;
        if (!std::isalnum(c) && c != '+' && c != '-' && c != '.') return 0;
    }
    return 0;
}

struct UriParts {
    std::string_view scheme;
    std::string_view authority;
    std::string_view path;
    std::string_view query;
    bool hasAuthority = false;
    bool hasQuery = false;
};

// 片段已在调用前去掉
UriParts SplitRelative(std::string_view s) {
    UriParts parts;
    if (s.starts_with("//")) {
        const size_t end = s.find_first_of("/?", 2);
        parts.hasAuthority = true;
        parts.authority = s.substr(2, end == std::string_view::npos ? std::string_view::npos : end - 2);
        s = end == std::string_view::npos ? std::string_view{} : s.substr(end);
    }
    const size_t q = s.find('?');
    parts.path = s.substr(0, q);
    if (q != std::string_view::npos) {
        parts.hasQuery = true;
        parts.query = s.substr(q + 1);
    }
    return parts;
}

std::string_view StripFragment(std::string_view s) { return s.substr(0, s.find('#')); }

// RFC 3986 §5.2.4
std::string RemoveDotSegments(std::string_view path) {
    std::string input(path);
    std::string output;
    const auto popLastSegment = [&output] {
        const size_t slash = output.rfind('/');
        output.erase(slash == std::string::npos ? 0 : slash);
    };
    while (!input.empty()) {
        if (input.starts_with("../")) {
            input.erase(0, 3);
        } else if (input.starts_with("./")) {
            input.erase(0, 2);
        } else if (input.starts_with("/./")) {
            input.replace(0, 3, "/");
        } else if (input == "/.") {
            input = "/";
        } else if (input.starts_with("/../")) {
            input.replace(0, 4, "/");
            popLastSegment();
        } else if (input == "/..") {
            input = "/";
            popLastSegment();
        } else if (input == "." || input == "..") {
            input.clear();
        } else {
            const size_t next = input.find('/', input[0] == '/' ? 1 : 0);
            output.append(input, 0, next);
            input.erase(0, next);
        }
    }
    return output;
}

bool IsPrivateIpv4(const std::uint8_t* b) {
    return b[0] == 0 ||                                  // 0.0.0.0/8
           b[0] == 10 ||                                 // 10.0.0.0/8
           b[0] == 127 ||                                // 127.0.0.0/8
           (b[0] == 169 && b[1] == 254) ||               // 169.254.0.0/16
           (b[0] == 172 && (b[1] & 0xF0) == 16) ||       // 172.16.0.0/12
           (b[0] == 192 && b[1] == 168) ||               // 192.168.0.0/16
           b[0] >= 224;                                  // 224.0.0.0/4 组播与 240.0.0.0/4 保留
}

bool AllZero(const std::uint8_t* b, size_t n) {
    for (size_t i = 0; i < n; ++i) {
        if (b[i] != 0) return false;
    }
    return true;
}

// IPv4 地址本身，或 IPv6 里嵌入的 IPv4（兼容、映射、NAT64 与 6to4 形式）；都不是时返回 nullptr
const std::uint8_t* Ipv4Of(const IpAddress& address) {
    const std::uint8_t* b = address.bytes;
    if (!address.v6) return b;
    if (AllZero(b, 12)) return b + 12;                                       // ::a.b.c.d，含 :: 与 ::1
    if (AllZero(b, 10) && b[10] == 0xFF && b[11] == 0xFF) return b + 12;      // ::ffff:0:0/96
    if (b[0] == 0x00 && b[1] == 0x64 && b[2] == 0xFF && b[3] == 0x9B && AllZero(b + 4, 8)) return b + 12;  // 64:ff9b::/96
    if (b[0] == 0x20 && b[1] == 0x02) return b + 2;                          // 2002::/16
    return nullptr;
}

std::string Lowercase(std::string_view s) {
    std::string out(s);
    for (char& c : out) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return out;
}

// 127.0.0.0/8 中的点分十进制地址
bool IsLoopbackIpv4Literal(std::string_view host) {
    int octets = 0;
    int first = -1;
    while (!host.empty()) {
        size_t digits = 0;
        int value = 0;
        while (digits < host.size() && digits < 4 && host[digits] >= '0' && host[digits] <= '9') {
            value = value * 10 + (host[digits] - '0');
            ++digits;
        }
        if (digits == 0 || digits > 3 || value > 255) return false;
        if (first < 0) first = value;
        ++octets;
        host.remove_prefix(digits);
        if (host.empty()) break;
        if (host.front() != '.' || octets == 4) return false;
        host.remove_prefix(1);
        if (host.empty()) return false;
    }
    return octets == 4 && first == 127;
}

}  // namespace

std::string Origin(std::string_view url) {
    const size_t schemeLength = SchemeLength(url);
    if (schemeLength == 0) return {};
    const std::string scheme = Lowercase(url.substr(0, schemeLength));
    const UriParts parts = SplitRelative(StripFragment(url.substr(schemeLength + 1)));
    if (!parts.hasAuthority) return {};
    std::string_view hostPort = parts.authority;
    if (const size_t at = hostPort.rfind('@'); at != std::string_view::npos) hostPort.remove_prefix(at + 1);
    // 端口在最后一个冒号之后；IPv6 字面量的冒号都在方括号里
    std::string_view host = hostPort;
    std::string_view port;
    if (const size_t colon = hostPort.rfind(':');
        colon != std::string_view::npos && hostPort.find(']', colon) == std::string_view::npos) {
        host = hostPort.substr(0, colon);
        port = hostPort.substr(colon + 1);
    }
    if (port.empty()) port = scheme == "https" ? "443" : scheme == "http" ? "80" : "";
    while (port.size() > 1 && port.front() == '0') port.remove_prefix(1);
    return scheme + "://" + Lowercase(host) + ":" + std::string(port);
}

std::optional<std::string> ResolveReference(std::string_view base, std::string_view reference) {
    base = StripFragment(base);
    const size_t baseSchemeLength = SchemeLength(base);
    if (baseSchemeLength == 0) return std::nullopt;
    const std::string_view scheme = base.substr(0, baseSchemeLength);
    const UriParts b = SplitRelative(base.substr(baseSchemeLength + 1));
    if (!b.hasAuthority) return std::nullopt;

    reference = StripFragment(Trim(reference));
    if (SchemeLength(reference) != 0) return std::string(reference);
    if (reference.starts_with("//")) return std::string(scheme) + ":" + std::string(reference);

    const UriParts r = SplitRelative(reference);
    std::string path;
    std::string_view query = r.query;
    bool hasQuery = r.hasQuery;
    if (r.path.empty()) {
        path = b.path;
        if (!hasQuery) {
            query = b.query;
            hasQuery = b.hasQuery;
        }
    } else if (r.path.front() == '/') {
        path = RemoveDotSegments(r.path);
    } else {
        // RFC 3986 §5.2.3：把引用接在基准路径最后一个 / 之后
        std::string merged;
        if (b.path.empty()) {
            merged = "/";
        } else {
            const size_t slash = b.path.rfind('/');
            if (slash != std::string_view::npos) merged = b.path.substr(0, slash + 1);
        }
        merged += r.path;
        path = RemoveDotSegments(merged);
    }

    std::string result = std::string(scheme) + "://" + std::string(b.authority) + path;
    if (hasQuery) {
        result += '?';
        result += query;
    }
    return result;
}

bool IsPrivateAddress(const IpAddress& address) {
    if (const std::uint8_t* v4 = Ipv4Of(address)) return IsPrivateIpv4(v4);
    const std::uint8_t* b = address.bytes;
    if ((b[0] & 0xFE) == 0xFC) return true;                  // fc00::/7
    if (b[0] == 0xFE && (b[1] & 0xC0) == 0x80) return true;  // fe80::/10
    return false;
}

bool IsLoopbackAddress(const IpAddress& address) {
    const std::uint8_t* b = address.bytes;
    if (address.v6 && AllZero(b, 15) && b[15] == 1) return true;  // ::1
    const std::uint8_t* v4 = Ipv4Of(address);
    return v4 && v4[0] == 127;
}

bool IsSharedAddress(const IpAddress& address) {
    const std::uint8_t* v4 = Ipv4Of(address);
    return v4 && v4[0] == 100 && (v4[1] & 0xC0) == 64;
}

std::string FetchRedirectMethod(int status, std::string_view method) {
    if ((status == 301 || status == 302) && IEquals(method, "POST")) return "GET";
    if (status == 303 && !IEquals(method, "GET") && !IEquals(method, "HEAD")) return "GET";
    return std::string(method);
}

std::optional<std::string> NormalizeFetchMethod(std::string_view method) {
    constexpr std::string_view kTokenSymbols = "!#$%&'*+-.^_`|~";
    const auto isTokenChar = [&](char c) {
        return std::isalnum(static_cast<unsigned char>(c)) || kTokenSymbols.find(c) != std::string_view::npos;
    };
    if (method.empty() || !std::all_of(method.begin(), method.end(), isTokenChar)) return std::nullopt;
    for (const std::string_view forbidden : {"CONNECT", "TRACE", "TRACK"}) {
        if (IEquals(method, forbidden)) return std::nullopt;
    }
    for (const std::string_view known : {"DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"}) {
        if (IEquals(method, known)) return std::string(known);
    }
    return std::string(method);
}

bool SameOrigin(std::string_view a, std::string_view b) {
    const std::string origin = Origin(a);
    return !origin.empty() && origin == Origin(b);
}

bool IsHttpUrl(std::string_view text) {
    const std::string origin = Origin(text);
    const size_t host = origin.starts_with("https://") ? 8 : origin.starts_with("http://") ? 7 : 0;
    return host != 0 && origin[host] != ':';
}

std::optional<std::string> LoopbackOrigin(std::string_view text) {
    const size_t schemeLength = SchemeLength(text);
    if (schemeLength == 0 || text.find('#') != std::string_view::npos) return std::nullopt;
    const std::string scheme = Lowercase(text.substr(0, schemeLength));
    if (scheme != "http" && scheme != "https") return std::nullopt;
    const UriParts parts = SplitRelative(text.substr(schemeLength + 1));
    if (!parts.hasAuthority || parts.hasQuery || (!parts.path.empty() && parts.path != "/")) return std::nullopt;
    if (parts.authority.find('@') != std::string_view::npos) return std::nullopt;

    std::string_view host = parts.authority;
    std::string_view port;
    if (const size_t colon = host.rfind(':');
        colon != std::string_view::npos && host.find(']', colon) == std::string_view::npos) {
        port = host.substr(colon + 1);
        host = host.substr(0, colon);
        if (port.empty() || port.size() > 5) return std::nullopt;
        int value = 0;
        for (const char c : port) {
            if (c < '0' || c > '9') return std::nullopt;
            value = value * 10 + (c - '0');
        }
        if (value < 1 || value > 65535) return std::nullopt;
    }
    if (!IEquals(host, "localhost") && host != "[::1]" && !IsLoopbackIpv4Literal(host)) return std::nullopt;
    return Origin(text);
}

void StripRedirectHeaders(std::vector<Header>& headers, bool bodyDropped, bool crossOrigin) {
    constexpr std::string_view kBodyHeaders[] = {"Content-Type", "Content-Encoding", "Content-Language",
                                                 "Content-Location"};
    constexpr std::string_view kCredentialHeaders[] = {"Authorization", "Proxy-Authorization", "Cookie", "Host"};
    const auto listed = [](const std::string& name, const auto& list) {
        return std::any_of(std::begin(list), std::end(list), [&name](std::string_view n) { return IEquals(name, n); });
    };
    std::erase_if(headers, [&](const Header& header) {
        return (bodyDropped && listed(header.name, kBodyHeaders)) ||
               (crossOrigin && listed(header.name, kCredentialHeaders));
    });
}

MergedHeaders MergeHeaders(const std::vector<Header>& headers) {
    MergedHeaders merged;
    for (const Header& header : headers) {
        std::string name = Lowercase(header.name);
        if (name == "set-cookie") {
            merged.setCookie.push_back(header.value);
            continue;
        }
        auto [it, inserted] = merged.headers.try_emplace(std::move(name), header.value);
        if (!inserted) it->second += ", " + header.value;
    }
    return merged;
}

bool IsLocalhostName(std::string_view host) {
    if (host.ends_with('.')) host.remove_suffix(1);
    constexpr std::string_view kLocalhost = "localhost";
    if (IEquals(host, kLocalhost)) return true;
    return host.size() > kLocalhost.size() + 1 && host[host.size() - kLocalhost.size() - 1] == '.' &&
           IEquals(host.substr(host.size() - kLocalhost.size()), kLocalhost);
}

std::vector<Header> ParseRawHeaders(std::string_view raw) {
    std::vector<Header> headers;
    bool statusLine = true;
    while (!raw.empty()) {
        const size_t end = raw.find("\r\n");
        const std::string_view line = raw.substr(0, end);
        raw = end == std::string_view::npos ? std::string_view{} : raw.substr(end + 2);
        if (statusLine) {
            statusLine = false;
            continue;
        }
        const size_t colon = line.find(':');
        if (colon == std::string_view::npos || colon == 0) continue;
        headers.push_back({std::string(line.substr(0, colon)), std::string(Trim(line.substr(colon + 1)))});
    }
    return headers;
}

const Header* FindHeader(const std::vector<Header>& headers, std::string_view name) {
    for (const Header& header : headers) {
        if (IEquals(header.name, name)) return &header;
    }
    return nullptr;
}

std::optional<std::uint64_t> ParseContentLength(std::string_view value) {
    value = Trim(value);
    if (value.empty() || value.size() > 19) return std::nullopt;
    std::uint64_t n = 0;
    for (const char c : value) {
        if (c < '0' || c > '9') return std::nullopt;
        n = n * 10 + static_cast<std::uint64_t>(c - '0');
    }
    return n;
}

bool IsTruncated(std::string_view method, int status, std::optional<std::uint64_t> contentLength,
                 std::uint64_t received) {
    if (!contentLength || IEquals(method, "HEAD")) return false;
    if (status < 200 || status == 204 || status == 304) return false;
    return received < *contentLength;
}

std::string LogTarget(std::string_view url) {
    const size_t schemeLength = SchemeLength(url);
    if (schemeLength == 0) return "(invalid URL)";
    const UriParts parts = SplitRelative(StripFragment(url.substr(schemeLength + 1)));
    if (!parts.hasAuthority) return std::string(url.substr(0, schemeLength)) + ":";
    std::string_view hostPort = parts.authority;
    if (const size_t at = hostPort.rfind('@'); at != std::string_view::npos) hostPort.remove_prefix(at + 1);
    return std::string(url.substr(0, schemeLength)) + "://" + std::string(hostPort);
}

}  // namespace http_fetch
