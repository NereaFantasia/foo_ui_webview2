#include "pch.h"
#include "window/MainWindow.h"
#include "window/MainWindowInternal.h"
#include "webview/WebViewHost.h"
#include "prefs/PreferencesPage.h"
#include "utils/I18n.h"
#include <array>

using namespace mainwindow_detail;

namespace {

// 每个顶层菜单占一段命令 ID，组件自己的条目排在全部区段之后
constexpr UINT kMainMenuIdSpan = 4000;
constexpr UINT kCmdReload = 30001;
constexpr UINT kCmdDevTools = 30002;

struct TopMenu {
    const GUID* group;
    const wchar_t* en;
    const wchar_t* zh;
};

const TopMenu kTopMenus[] = {
    {&mainmenu_groups::file, L"File", L"文件"},
    {&mainmenu_groups::edit, L"Edit", L"编辑"},
    {&mainmenu_groups::view, L"View", L"视图"},
    {&mainmenu_groups::playback, L"Playback", L"播放"},
    {&mainmenu_groups::library, L"Library", L"媒体库"},
    {&mainmenu_groups::help, L"Help", L"帮助"},
};

}  // namespace

void MainWindow::ShowContextMenu(int screenX, int screenY) {
    OnContextMenu(screenX, screenY);
}

void MainWindow::OnContextMenu(int x, int y) {
    // 哨兵值 -1 表示取当前鼠标位置；多显示器下负坐标是合法的
    if (x == -1 && y == -1) {
        POINT pt;
        GetCursorPos(&pt);
        x = pt.x;
        y = pt.y;
    }

    HMENU hMenu = CreatePopupMenu();
    if (!hMenu) return;

    // 菜单内容由核心与各组件注册的主菜单命令生成，与 foobar2000 主菜单栏一致。
    // 不传 flag_view_reduced 或 flag_view_full 时，核心按弹出时 Shift 是否按下决定是否列出隐藏项
    std::array<service_ptr_t<mainmenu_manager>, std::size(kTopMenus)> managers;
    for (size_t i = 0; i < managers.size(); ++i) {
        HMENU sub = CreatePopupMenu();
        if (!sub) continue;
        try {
            managers[i] = standard_api_create_t<mainmenu_manager>();
            managers[i]->instantiate(*kTopMenus[i].group);
            managers[i]->generate_menu_win32(sub, 1 + static_cast<UINT>(i) * kMainMenuIdSpan, kMainMenuIdSpan,
                                             mainmenu_manager::flag_show_shortcuts);
        } catch (const std::exception& e) {
            console_log::printf("[WebView2 UI] Context menu: failed to build %s: %s",
                            pfc::stringcvt::string_utf8_from_wide(kTopMenus[i].en).get_ptr(), e.what());
            managers[i].release();
        }
        if (managers[i].is_valid() && GetMenuItemCount(sub) > 0) {
            AppendMenuW(hMenu, MF_POPUP, reinterpret_cast<UINT_PTR>(sub), i18n::T(kTopMenus[i].en, kTopMenus[i].zh));
        } else {
            DestroyMenu(sub);
        }
    }

    AppendMenuW(hMenu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(hMenu, MF_STRING, kCmdReload, TR("Reload UI\tF5", "重新加载界面\tF5"));
    if (webview_prefs::GetDevToolsEnabled()) {
        AppendMenuW(hMenu, MF_STRING, kCmdDevTools, TR("Developer Tools\tF12", "开发者工具\tF12"));
    }

    RECT windowRect;
    GetWindowRect(hwnd_, &windowRect);
    x = std::clamp(x, static_cast<int>(windowRect.left), static_cast<int>(windowRect.right));
    y = std::clamp(y, static_cast<int>(windowRect.top), static_cast<int>(windowRect.bottom));

    const UINT cmd = static_cast<UINT>(
        TrackPopupMenu(hMenu, TPM_LEFTALIGN | TPM_TOPALIGN | TPM_RETURNCMD, x, y, 0, hwnd_, nullptr));
    DestroyMenu(hMenu);

    if (cmd == kCmdReload || cmd == kCmdDevTools) {
        if (!webView_ || !webView_->IsReady()) return;
        if (cmd == kCmdReload) {
            webView_->Reload();
        } else {
            webView_->OpenDevTools();
        }
        return;
    }
    if (cmd == 0) return;
    const size_t group = (cmd - 1) / kMainMenuIdSpan;
    if (group < managers.size() && managers[group].is_valid()) {
        managers[group]->execute_command(cmd - 1 - static_cast<UINT>(group) * kMainMenuIdSpan);
    }
}

void MainWindow::ReloadFrontendForTemplateChange() {
    if (!webView_ || !webView_->IsReady()) {
        return;
    }

    console_log::printf("[WebView2 UI] Reloading frontend due to template change...");
    webView_->ClearBrowserCacheThen([this] { NavigateToLocalFrontend(); });
}
