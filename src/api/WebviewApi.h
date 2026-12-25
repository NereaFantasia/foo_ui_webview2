#pragma once

#include <optional>
#include <string>

struct CallerContext;

// webview.getSource, webview.getTemplates, webview.setTemplate
/** @brief Register the webview.* API handlers. */
void RegisterWebviewApi();

// 发起调用的页面的作用域，按它隔离本机端点授权与凭据：模板目录里的页面是 "template:<模板名>"，
// 开发服务器与 URL 页面是页面的来源（http_fetch::Origin）。消息的实际来源要与宿主导航的来源一致。
// 内置页面、组件目录、找不到发起调用的实例，以及来源不一致时返回 nullopt。只在主线程调用
std::optional<std::string> ResolveCallerScope(const CallerContext& caller);
