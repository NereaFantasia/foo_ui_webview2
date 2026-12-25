#include "pch.h"
#include "window/ChildWindowRequest.h"

namespace child_window {
namespace {

constexpr size_t kMaxTokenLength = 64;
constexpr size_t kMaxTitleBytes = 1024;

int HexValue(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

// 解码失败（残缺的 %XX）时返回空
std::optional<std::string> PercentDecode(std::string_view in) {
    std::string out;
    out.reserve(in.size());
    for (size_t i = 0; i < in.size(); ++i) {
        const char c = in[i];
        if (c == '+') {
            out.push_back(' ');
        } else if (c == '%') {
            if (i + 2 >= in.size()) return std::nullopt;
            const int hi = HexValue(in[i + 1]);
            const int lo = HexValue(in[i + 2]);
            if (hi < 0 || lo < 0) return std::nullopt;
            out.push_back(static_cast<char>((hi << 4) | lo));
            i += 2;
        } else {
            out.push_back(c);
        }
    }
    return out;
}

bool IsTokenChar(char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' ||
           c == '_';
}

void ApplyFlag(std::string_view value, bool& target) {
    if (value == "1") target = true;
    else if (value == "0") target = false;
}

}  // namespace

bool HasMarker(std::string_view uri) {
    return uri.starts_with(kMarker);
}

std::optional<Request> ParseRequest(std::string_view uri) {
    if (!HasMarker(uri)) return std::nullopt;

    Request request;
    std::string_view rest = uri.substr(kMarker.size());
    while (!rest.empty()) {
        const size_t amp = rest.find('&');
        const std::string_view pair = rest.substr(0, amp);
        rest = amp == std::string_view::npos ? std::string_view() : rest.substr(amp + 1);

        const size_t eq = pair.find('=');
        if (eq == std::string_view::npos) continue;
        const std::string_view key = pair.substr(0, eq);
        const std::string_view value = pair.substr(eq + 1);

        if (key == "token") {
            request.token.assign(value);
        } else if (key == "frame") {
            ApplyFlag(value, request.frame);
        } else if (key == "resizable") {
            ApplyFlag(value, request.resizable);
        } else if (key == "modal") {
            ApplyFlag(value, request.modal);
        } else if (key == "backdrop") {
            if (value == "mica" || value == "acrylic" || value == "none") request.backdrop.assign(value);
        } else if (key == "title") {
            if (auto decoded = PercentDecode(value); decoded && decoded->size() <= kMaxTitleBytes) {
                request.title = std::move(*decoded);
            }
        }
    }

    if (request.token.empty() || request.token.size() > kMaxTokenLength) return std::nullopt;
    for (const char c : request.token) {
        if (!IsTokenChar(c)) return std::nullopt;
    }
    return request;
}

}  // namespace child_window
