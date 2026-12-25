#pragma once

#include "BridgeCore.h"
#include <string>

// Register all HTTP related APIs
// http.get, http.post, http.download, http.head
/** @brief Register the http.* API handlers. */
void RegisterHttpApi();

// 取消指定窗口的所有未完成异步 HTTP 请求 (popup 关闭时调用)
void CancelAllHttpRequestsForWindow(const std::string& windowId);

// 页面开始顶层导航或 WebView 销毁时，取消它发起的全部 http.fetch，此后不再向它发送这些请求的事件。
// page 是 WebViewPanel 的窗口。只在主线程调用
void CancelHttpFetchesForPage(HWND page);
