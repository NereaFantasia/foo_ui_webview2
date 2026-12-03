#pragma once
#include "pch.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

// Register all window-related APIs with BridgeCore
/** @brief Register the window.* API handlers and window:* events. */
void RegisterWindowApi();

// ============================================
// Fullscreen State Query (供 MainWindow 使用)
// ============================================

// 查询当前是否处于全屏状态
bool IsWindowFullscreen();

// 若指定窗口处于全屏，则同步退出全屏并返回 true；否则返回 false。
// 用途：MainWindow / PopupWindow / API handler 在 maximize / restore / 双击标题栏 /
// WM_SYSCOMMAND 等场景下，参考 Electron / Tauri 行为，将这些操作路由到先退出全屏。
// 同时支持 main 与 popup（通过 WindowTargetResolver::ResolveByCallerHwnd 解析 shell）。
bool ExitFullscreenIfActive(HWND hwnd);
