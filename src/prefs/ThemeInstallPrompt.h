#pragma once

// 由用户选取主题并安装，主菜单与首选项共用。内置引导页的安装入口见 window/OnboardingDropSink.h

#include "core/TemplateInstallPlan.h"

#include <functional>
#include <string>

namespace webview_prefs {

// 装好后在主线程收到模板名。此时还没有改动活动模板，由接收方决定是否启用
using ThemeInstalled = std::function<void(const std::string& name)>;

// 在工作线程上安装 source 指向的 .zip 文件或文件夹，超过半秒时显示 foobar2000 的进度对话框。
// 失败时提示原因，不调用 installed。owner 是提示的所有者，可以在安装期间销毁。只能在主线程调用
void InstallTheme(HWND owner, const std::wstring& source, ThemeInstalled installed);

// 由用户在对话框中选取，再按 InstallTheme 安装；用户取消时不调用 installed。选取期间会重入消息循环
void PromptInstallTheme(HWND owner, template_install::SourceKind kind, ThemeInstalled installed);

// 安装拖入的文件。一次只接受一项，多于一项时提示并放弃。释放 drop
void InstallDroppedTheme(HWND owner, HDROP drop, ThemeInstalled installed);

}  // namespace webview_prefs
