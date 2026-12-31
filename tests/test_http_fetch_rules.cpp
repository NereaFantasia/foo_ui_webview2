// test_http_fetch_rules.cpp - HttpFetch 内核中不调用 WinHTTP 的规则
#include "pch.h"
#include "core/HttpFetchRules.h"

namespace hf = http_fetch;

namespace {

hf::IpAddress V4(std::uint8_t a, std::uint8_t b, std::uint8_t c, std::uint8_t d) {
    hf::IpAddress ip;
    ip.bytes[0] = a;
    ip.bytes[1] = b;
    ip.bytes[2] = c;
    ip.bytes[3] = d;
    return ip;
}

hf::IpAddress V6(std::initializer_list<std::uint16_t> groups) {
    hf::IpAddress ip;
    ip.v6 = true;
    size_t i = 0;
    for (const std::uint16_t g : groups) {
        ip.bytes[i++] = static_cast<std::uint8_t>(g >> 8);
        ip.bytes[i++] = static_cast<std::uint8_t>(g & 0xFF);
    }
    return ip;
}

std::string Resolve(std::string_view base, std::string_view ref) {
    return hf::ResolveReference(base, ref).value_or("<nullopt>");
}

}  // namespace

// RFC 3986 §5.4.1 的常规示例
TEST(HttpFetchRules, ResolveReferenceRfcNormalExamples) {
    const std::string base = "http://a/b/c/d;p?q";
    EXPECT_EQ(Resolve(base, "g"), "http://a/b/c/g");
    EXPECT_EQ(Resolve(base, "./g"), "http://a/b/c/g");
    EXPECT_EQ(Resolve(base, "g/"), "http://a/b/c/g/");
    EXPECT_EQ(Resolve(base, "/g"), "http://a/g");
    EXPECT_EQ(Resolve(base, "//g"), "http://g");
    EXPECT_EQ(Resolve(base, "?y"), "http://a/b/c/d;p?y");
    EXPECT_EQ(Resolve(base, "g?y"), "http://a/b/c/g?y");
    EXPECT_EQ(Resolve(base, "#s"), "http://a/b/c/d;p?q");
    EXPECT_EQ(Resolve(base, "g#s"), "http://a/b/c/g");
    EXPECT_EQ(Resolve(base, ""), "http://a/b/c/d;p?q");
    EXPECT_EQ(Resolve(base, "."), "http://a/b/c/");
    EXPECT_EQ(Resolve(base, ".."), "http://a/b/");
    EXPECT_EQ(Resolve(base, "../g"), "http://a/b/g");
    EXPECT_EQ(Resolve(base, "../.."), "http://a/");
    EXPECT_EQ(Resolve(base, "../../g"), "http://a/g");
}

TEST(HttpFetchRules, ResolveReferenceRfcAbnormalExamples) {
    const std::string base = "http://a/b/c/d;p?q";
    EXPECT_EQ(Resolve(base, "../../../g"), "http://a/g");
    EXPECT_EQ(Resolve(base, "/./g"), "http://a/g");
    EXPECT_EQ(Resolve(base, "/../g"), "http://a/g");
    EXPECT_EQ(Resolve(base, "g."), "http://a/b/c/g.");
    EXPECT_EQ(Resolve(base, "./../g"), "http://a/b/g");
    EXPECT_EQ(Resolve(base, "g/./h"), "http://a/b/c/g/h");
    EXPECT_EQ(Resolve(base, "g/../h"), "http://a/b/c/h");
}

TEST(HttpFetchRules, ResolveReferenceKeepsAbsoluteAndUsesBaseScheme) {
    EXPECT_EQ(Resolve("https://a/x", "http://b/y?z"), "http://b/y?z");
    EXPECT_EQ(Resolve("https://a/x", "//cdn.example/f.bin"), "https://cdn.example/f.bin");
    EXPECT_EQ(Resolve("https://a:8443", "next"), "https://a:8443/next");
    EXPECT_EQ(Resolve("https://a/x/y#frag", " /z "), "https://a/z");
}

TEST(HttpFetchRules, ResolveReferenceRejectsBaseWithoutHost) {
    EXPECT_FALSE(hf::ResolveReference("/relative", "g").has_value());
    EXPECT_FALSE(hf::ResolveReference("mailto:x@y", "g").has_value());
}

TEST(HttpFetchRules, PrivateIpv4Ranges) {
    EXPECT_TRUE(hf::IsPrivateAddress(V4(0, 1, 2, 3)));
    EXPECT_TRUE(hf::IsPrivateAddress(V4(10, 0, 0, 1)));
    EXPECT_TRUE(hf::IsPrivateAddress(V4(127, 0, 0, 2)));
    EXPECT_TRUE(hf::IsPrivateAddress(V4(169, 254, 1, 1)));
    EXPECT_TRUE(hf::IsPrivateAddress(V4(172, 16, 0, 1)));
    EXPECT_TRUE(hf::IsPrivateAddress(V4(172, 31, 255, 255)));
    EXPECT_TRUE(hf::IsPrivateAddress(V4(192, 168, 1, 1)));
    EXPECT_TRUE(hf::IsPrivateAddress(V4(224, 0, 0, 1)));
    EXPECT_TRUE(hf::IsPrivateAddress(V4(255, 255, 255, 255)));

    EXPECT_FALSE(hf::IsPrivateAddress(V4(8, 8, 8, 8)));
    EXPECT_FALSE(hf::IsPrivateAddress(V4(172, 32, 0, 1)));
    EXPECT_FALSE(hf::IsPrivateAddress(V4(223, 255, 255, 255)));
    // 代理软件 TUN 模式的假地址段，不能当作私有地址拒绝
    EXPECT_FALSE(hf::IsPrivateAddress(V4(198, 18, 1, 55)));
    // 运营商级 NAT 段只对 http.fetch 拦截，已有方法不变
    EXPECT_FALSE(hf::IsPrivateAddress(V4(100, 64, 0, 1)));
}

TEST(HttpFetchRules, PrivateIpv6RangesAndEmbeddedIpv4) {
    EXPECT_TRUE(hf::IsPrivateAddress(V6({0, 0, 0, 0, 0, 0, 0, 0})));
    EXPECT_TRUE(hf::IsPrivateAddress(V6({0, 0, 0, 0, 0, 0, 0, 1})));
    EXPECT_TRUE(hf::IsPrivateAddress(V6({0xfc00, 0, 0, 0, 0, 0, 0, 1})));
    EXPECT_TRUE(hf::IsPrivateAddress(V6({0xfd12, 0x3456, 0, 0, 0, 0, 0, 1})));
    EXPECT_TRUE(hf::IsPrivateAddress(V6({0xfe80, 0, 0, 0, 0, 0, 0, 1})));
    // ::ffff:127.0.0.1、::10.0.0.1、64:ff9b::192.168.0.1、2002:7f00:0001::
    EXPECT_TRUE(hf::IsPrivateAddress(V6({0, 0, 0, 0, 0, 0xffff, 0x7f00, 0x0001})));
    EXPECT_TRUE(hf::IsPrivateAddress(V6({0, 0, 0, 0, 0, 0, 0x0a00, 0x0001})));
    EXPECT_TRUE(hf::IsPrivateAddress(V6({0x64, 0xff9b, 0, 0, 0, 0, 0xc0a8, 0x0001})));
    EXPECT_TRUE(hf::IsPrivateAddress(V6({0x2002, 0x7f00, 0x0001, 0, 0, 0, 0, 0})));

    EXPECT_FALSE(hf::IsPrivateAddress(V6({0x2001, 0x4860, 0, 0, 0, 0, 0, 0x8888})));
    EXPECT_FALSE(hf::IsPrivateAddress(V6({0, 0, 0, 0, 0, 0xffff, 0x0808, 0x0808})));
    EXPECT_FALSE(hf::IsPrivateAddress(V6({0x2002, 0x0808, 0x0808, 0, 0, 0, 0, 0})));
}

TEST(HttpFetchRules, SharedAddressSpace) {
    EXPECT_TRUE(hf::IsSharedAddress(V4(100, 64, 0, 1)));
    EXPECT_TRUE(hf::IsSharedAddress(V4(100, 127, 255, 255)));
    // ::ffff:100.100.100.100（Tailscale 的 MagicDNS 地址）与 6to4 形式
    EXPECT_TRUE(hf::IsSharedAddress(V6({0, 0, 0, 0, 0, 0xffff, 0x6464, 0x6464})));
    EXPECT_TRUE(hf::IsSharedAddress(V6({0x2002, 0x6440, 0x0001, 0, 0, 0, 0, 0})));

    EXPECT_FALSE(hf::IsSharedAddress(V4(100, 63, 255, 255)));
    EXPECT_FALSE(hf::IsSharedAddress(V4(100, 128, 0, 0)));
    EXPECT_FALSE(hf::IsSharedAddress(V4(10, 0, 0, 1)));
    EXPECT_FALSE(hf::IsSharedAddress(V6({0xfd7a, 0x115c, 0xa1e0, 0, 0, 0, 0, 1})));
}

TEST(HttpFetchRules, FetchRedirectMethod) {
    EXPECT_EQ(hf::FetchRedirectMethod(301, "POST"), "GET");
    EXPECT_EQ(hf::FetchRedirectMethod(302, "POST"), "GET");
    EXPECT_EQ(hf::FetchRedirectMethod(301, "PUT"), "PUT");
    EXPECT_EQ(hf::FetchRedirectMethod(302, "DELETE"), "DELETE");
    EXPECT_EQ(hf::FetchRedirectMethod(303, "PUT"), "GET");
    EXPECT_EQ(hf::FetchRedirectMethod(303, "POST"), "GET");
    EXPECT_EQ(hf::FetchRedirectMethod(303, "HEAD"), "HEAD");
    EXPECT_EQ(hf::FetchRedirectMethod(307, "POST"), "POST");
    EXPECT_EQ(hf::FetchRedirectMethod(308, "PATCH"), "PATCH");
    EXPECT_EQ(hf::FetchRedirectMethod(301, "PROPFIND"), "PROPFIND");
    EXPECT_EQ(hf::FetchRedirectMethod(303, "PROPFIND"), "GET");
}

TEST(HttpFetchRules, NormalizeFetchMethod) {
    EXPECT_EQ(hf::NormalizeFetchMethod("get"), "GET");
    EXPECT_EQ(hf::NormalizeFetchMethod("Post"), "POST");
    EXPECT_EQ(hf::NormalizeFetchMethod("patch"), "PATCH");
    EXPECT_EQ(hf::NormalizeFetchMethod("PROPFIND"), "PROPFIND");
    EXPECT_EQ(hf::NormalizeFetchMethod("mkcol"), "mkcol");
    EXPECT_EQ(hf::NormalizeFetchMethod("X-Custom_1.~"), "X-Custom_1.~");
    EXPECT_FALSE(hf::NormalizeFetchMethod(""));
    EXPECT_FALSE(hf::NormalizeFetchMethod("GET /"));
    EXPECT_FALSE(hf::NormalizeFetchMethod("GET\r\nX: 1"));
    EXPECT_FALSE(hf::NormalizeFetchMethod("M\xC3\xA9"));
    EXPECT_FALSE(hf::NormalizeFetchMethod("connect"));
    EXPECT_FALSE(hf::NormalizeFetchMethod("TRACE"));
    EXPECT_FALSE(hf::NormalizeFetchMethod("Track"));
}

TEST(HttpFetchRules, SameOrigin) {
    EXPECT_TRUE(hf::SameOrigin("https://a.example/x?q", "https://A.EXAMPLE:443/y"));
    EXPECT_TRUE(hf::SameOrigin("http://a.example/", "http://user:pw@a.example:80/"));
    EXPECT_TRUE(hf::SameOrigin("http://[::1]:8080/a", "http://[::1]:8080/b"));
    EXPECT_FALSE(hf::SameOrigin("https://a.example/", "http://a.example/"));
    EXPECT_FALSE(hf::SameOrigin("https://a.example/", "https://b.example/"));
    EXPECT_FALSE(hf::SameOrigin("http://a.example/", "http://a.example:8080/"));
    EXPECT_FALSE(hf::SameOrigin("http://[::1]/", "http://[::1]:8080/"));
    EXPECT_FALSE(hf::SameOrigin("/relative", "/relative"));
}

TEST(HttpFetchRules, HttpUrl) {
    EXPECT_TRUE(hf::IsHttpUrl("https://p1.example.com/cover.jpg?param=300y300"));
    EXPECT_TRUE(hf::IsHttpUrl("HTTP://127.0.0.1:3000/cover"));
    EXPECT_FALSE(hf::IsHttpUrl("http:///cover.jpg"));
    EXPECT_FALSE(hf::IsHttpUrl("//example.com/cover.jpg"));
    EXPECT_FALSE(hf::IsHttpUrl("file:///C:/cover.jpg"));
    EXPECT_FALSE(hf::IsHttpUrl("data:image/png;base64,AAAA"));
    EXPECT_FALSE(hf::IsHttpUrl(""));
}

TEST(HttpFetchRules, LoopbackOrigin) {
    const auto origin = [](std::string_view text) { return hf::LoopbackOrigin(text).value_or("<nullopt>"); };
    EXPECT_EQ(origin("http://127.0.0.1:11434"), "http://127.0.0.1:11434");
    EXPECT_EQ(origin("HTTP://LocalHost:1234/"), "http://localhost:1234");
    EXPECT_EQ(origin("https://localhost"), "https://localhost:443");
    EXPECT_EQ(origin("http://[::1]:8080"), "http://[::1]:8080");
    EXPECT_EQ(origin("http://127.10.0.1"), "http://127.10.0.1:80");

    for (const char* bad : {"http://192.168.1.2:11434", "http://example.com", "ftp://127.0.0.1",
                            "http://127.0.0.1:11434/api", "http://127.0.0.1:11434?a", "http://127.0.0.1#x",
                            "http://user@127.0.0.1", "http://127.0.0.1:0", "http://127.0.0.1:65536",
                            "http://127.0.0.1:", "http://127.0.0", "http://127.0.0.1.5", "http://127.0.0.256",
                            "http://api.localhost", "http://[::2]", "127.0.0.1:11434", ""}) {
        EXPECT_EQ(origin(bad), "<nullopt>") << bad;
    }
}

TEST(HttpFetchRules, LoopbackAddress) {
    EXPECT_TRUE(hf::IsLoopbackAddress(V4(127, 0, 0, 1)));
    EXPECT_TRUE(hf::IsLoopbackAddress(V4(127, 255, 0, 9)));
    EXPECT_TRUE(hf::IsLoopbackAddress(V6({0, 0, 0, 0, 0, 0, 0, 1})));
    EXPECT_TRUE(hf::IsLoopbackAddress(V6({0, 0, 0, 0, 0, 0xffff, 0x7f00, 0x0001})));
    EXPECT_FALSE(hf::IsLoopbackAddress(V4(10, 0, 0, 1)));
    EXPECT_FALSE(hf::IsLoopbackAddress(V6({0, 0, 0, 0, 0, 0, 0, 0})));
    EXPECT_FALSE(hf::IsLoopbackAddress(V6({0xfe80, 0, 0, 0, 0, 0, 0, 1})));
}

TEST(HttpFetchRules, StripRedirectHeaders) {
    const std::vector<hf::Header> original = {{"authorization", "Bearer k"}, {"Content-Type", "application/json"},
                                              {"Cookie", "a=1"},           {"X-Api-Key", "k"},
                                              {"Proxy-Authorization", "p"}, {"content-language", "en"},
                                              {"Host", "h"},               {"Accept", "*/*"}};
    const auto names = [](const std::vector<hf::Header>& headers) {
        std::vector<std::string> out;
        for (const auto& h : headers) out.push_back(h.name);
        return out;
    };

    auto kept = original;
    hf::StripRedirectHeaders(kept, false, false);
    EXPECT_EQ(kept.size(), original.size());

    kept = original;
    hf::StripRedirectHeaders(kept, true, false);
    EXPECT_EQ(names(kept), (std::vector<std::string>{"authorization", "Cookie", "X-Api-Key", "Proxy-Authorization",
                                                     "Host", "Accept"}));

    kept = original;
    hf::StripRedirectHeaders(kept, false, true);
    EXPECT_EQ(names(kept),
              (std::vector<std::string>{"Content-Type", "X-Api-Key", "content-language", "Accept"}));
}

TEST(HttpFetchRules, MergeHeadersLowercasesJoinsAndKeepsSetCookieLines) {
    const auto merged = hf::MergeHeaders({{"Content-Type", "text/event-stream"},
                                          {"Vary", "Accept"},
                                          {"Set-Cookie", "a=1; Expires=Wed, 21 Oct 2026 07:28:00 GMT"},
                                          {"vary", "Origin"},
                                          {"set-cookie", "b=2"}});
    EXPECT_EQ(merged.headers.size(), 2u);
    EXPECT_EQ(merged.headers.at("content-type"), "text/event-stream");
    EXPECT_EQ(merged.headers.at("vary"), "Accept, Origin");
    EXPECT_EQ(merged.setCookie,
              (std::vector<std::string>{"a=1; Expires=Wed, 21 Oct 2026 07:28:00 GMT", "b=2"}));
}

TEST(HttpFetchRules, LocalhostNames) {
    EXPECT_TRUE(hf::IsLocalhostName("localhost"));
    EXPECT_TRUE(hf::IsLocalhostName("LOCALHOST."));
    EXPECT_TRUE(hf::IsLocalhostName("api.localhost"));
    EXPECT_FALSE(hf::IsLocalhostName("localhost.example.com"));
    EXPECT_FALSE(hf::IsLocalhostName("mylocalhost"));
    EXPECT_FALSE(hf::IsLocalhostName(".localhost"));
}

TEST(HttpFetchRules, ParseRawHeadersKeepsDuplicatesAndSkipsStatusLine) {
    const auto headers = hf::ParseRawHeaders(
        "HTTP/1.1 200 OK: fine\r\nSet-Cookie: a=1\r\nset-cookie: b=2\r\nX-Empty:\r\n"
        "Content-Length:  12 \r\nbad line\r\n\r\n");
    ASSERT_EQ(headers.size(), 4u);
    EXPECT_EQ(headers[0].name, "Set-Cookie");
    EXPECT_EQ(headers[0].value, "a=1");
    EXPECT_EQ(headers[1].name, "set-cookie");
    EXPECT_EQ(headers[1].value, "b=2");
    EXPECT_EQ(headers[2].value, "");
    EXPECT_EQ(headers[3].value, "12");

    const hf::Header* length = hf::FindHeader(headers, "content-length");
    ASSERT_NE(length, nullptr);
    EXPECT_EQ(length->value, "12");
    EXPECT_EQ(hf::FindHeader(headers, "Location"), nullptr);
}

TEST(HttpFetchRules, ParseContentLength) {
    EXPECT_EQ(hf::ParseContentLength(" 42 "), 42u);
    EXPECT_EQ(hf::ParseContentLength("0"), 0u);
    EXPECT_FALSE(hf::ParseContentLength("").has_value());
    EXPECT_FALSE(hf::ParseContentLength("-1").has_value());
    EXPECT_FALSE(hf::ParseContentLength("12abc").has_value());
    EXPECT_FALSE(hf::ParseContentLength("5, 5").has_value());
    EXPECT_FALSE(hf::ParseContentLength("99999999999999999999").has_value());
}

TEST(HttpFetchRules, TruncationIgnoresResponsesWithoutBody) {
    EXPECT_TRUE(hf::IsTruncated("GET", 200, 100, 99));
    EXPECT_FALSE(hf::IsTruncated("GET", 200, 100, 100));
    EXPECT_FALSE(hf::IsTruncated("GET", 200, std::nullopt, 0));
    EXPECT_FALSE(hf::IsTruncated("head", 200, 100, 0));
    EXPECT_FALSE(hf::IsTruncated("GET", 101, 100, 0));
    EXPECT_FALSE(hf::IsTruncated("GET", 204, 100, 0));
    EXPECT_FALSE(hf::IsTruncated("GET", 304, 100, 0));
    EXPECT_TRUE(hf::IsTruncated("POST", 404, 10, 3));
}

TEST(HttpFetchRules, LogTargetDropsPathQueryAndUserInfo) {
    EXPECT_EQ(hf::LogTarget("https://user:pw@api.example.com:8443/v1/x?key=secret#f"), "https://api.example.com:8443");
    EXPECT_EQ(hf::LogTarget("http://[::1]:11434/api"), "http://[::1]:11434");
    EXPECT_EQ(hf::LogTarget("not a url"), "(invalid URL)");
}
