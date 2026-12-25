#pragma once

// ============================================
// ChildWindowRequest.h - 子窗口请求地址的解析
//
// 页面以 window.open('about:blank#fb2k-child?token=…&frame=0…') 请求一个由它直接渲染的
// 子窗口。WebView2 的 WindowFeatures 只给标准字段，自定义选项只能放进地址；地址由 SDK 的
// fb.ui.openChildWindow 生成，两侧的测试共用同一组样例地址。设计见
// docs/superpowers/specs/2026-12-03-child-window-design.md。
//
// 本头文件只做字符串解析，不依赖 Windows 与 WebView2，供测试直接链接。
// ============================================

#include <optional>
#include <string>
#include <string_view>

namespace child_window {

inline constexpr std::string_view kMarker = "about:blank#fb2k-child?";

struct Request {
    // 打开者生成的随机串，原样出现在 window:popupOpened 的 url 里，打开者据此认出自己的窗口
    std::string token;
    bool frame = true;
    // mica、acrylic 或 none；空串取 popup 的背景策略缺省值
    std::string backdrop;
    bool resizable = true;
    // 子窗口显示期间禁用它的归属窗口
    bool modal = false;
    // 已做百分号解码的 UTF-8
    std::string title;
};

// 地址带子窗口标记。带标记却解析失败的请求要拦下，不能交给 WebView2 默认处理
bool HasMarker(std::string_view uri);

// 地址以 kMarker 开头且 token 合法时返回请求。token 只允许字母、数字、- 与 _，最长 64 个字符。
// 认不出的键与取值忽略，取缺省值
std::optional<Request> ParseRequest(std::string_view uri);

}  // namespace child_window
