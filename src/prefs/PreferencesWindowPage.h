#pragma once

// ============================================
// PreferencesWindowPage.h - WebView2 UI › Window 子页
// Preferences → Display → WebView2 UI → Window
//
// 位置与后台模式、托盘、任务栏和快捷键转发。可用状态随后台模式草稿和托盘图标更新
// ============================================

#include <string>

#include "prefs/PreferencesPageBase.h"

namespace webview_prefs {

class WebViewPrefsWindowPage : public preferences_page_v3 {
public:
    const char* get_name() override;
    GUID get_guid() override;
    GUID get_parent_guid() override;
    double get_sort_priority() override;
    bool get_help_url(pfc::string_base& p_out) override;
    preferences_page_instance::ptr instantiate(fb2k::hwnd_t parent, preferences_page_callback::ptr callback) override;
};

class WebViewPrefsWindowInstance : public PreferencesPageBase {
public:
    WebViewPrefsWindowInstance(HWND parent, preferences_page_callback::ptr callback);

protected:
    // PreferencesPageBase
    void CreateControls(HWND hwnd) override;
    void LayoutContent(prefs_layout::PageLayoutBuilder& builder) override;
    void SyncControlsFromDraft() override;
    std::wstring FieldDisplayName(size_t field) const override;
    INT_PTR OnMessage(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) override;

private:
    // 「启动时恢复后台窗口可见状态」只在草稿里勾了后台模式时可编辑；说明行随之切换。
    void RefreshRestoreVisibilityState();
    // 托盘图标由主题通过 tray API 创建；没有图标时两个托盘开关禁用并说明原因，值保留。
    void RefreshTrayState();
};

} // namespace webview_prefs
