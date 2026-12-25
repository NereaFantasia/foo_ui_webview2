#include "pch.h"
#include "window/WindowShellBase.h"

namespace {

// 无边框主窗口去掉了 WS_SYSMENU，WS_POPUP 样式的 popup 本来就没有，GetSystemMenu 对它们返回空。
// 这时借用一个从不显示的标准窗口的系统菜单，菜单项的文字由系统按界面语言给出。菜单随这个窗口销毁
struct SystemMenuDonor {
    HWND hwnd = CreateWindowExW(0, WC_STATICW, nullptr, WS_OVERLAPPEDWINDOW, 0, 0, 0, 0,
                                nullptr, nullptr, core_api::get_my_instance(), nullptr);
    SystemMenuDonor() = default;
    SystemMenuDonor(const SystemMenuDonor&) = delete;
    SystemMenuDonor& operator=(const SystemMenuDonor&) = delete;
    ~SystemMenuDonor() {
        if (hwnd) DestroyWindow(hwnd);
    }
};

}  // namespace

void WindowShellBase::FitRectToAspectRatio(RECT& rect, const window_geometry::ResizeEdges& edges) const {
    if (!(aspectRatio_ > 0)) return;
    HWND hwnd = GetShellHwnd();
    RECT window{};
    RECT client{};
    if (!hwnd || !GetWindowRect(hwnd, &window) || !GetClientRect(hwnd, &client)) return;

    const int dpi = static_cast<int>(GetDpiForWindow(hwnd));
    int minW = 0, minH = 0, maxW = 0, maxH = 0;
    GetMinSizeDip(minW, minH);
    GetMaxSizeDip(maxW, maxH);
    const auto fitted = window_geometry::FitToAspectRatio(
        {rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top}, edges, aspectRatio_,
        (window.right - window.left) - client.right, (window.bottom - window.top) - client.bottom,
        window_geometry::DipToPhysical(minW, dpi), window_geometry::DipToPhysical(minH, dpi),
        window_geometry::DipToPhysical(maxW, dpi), window_geometry::DipToPhysical(maxH, dpi));
    rect = {fitted.x, fitted.y, fitted.x + fitted.width, fitted.y + fitted.height};
}

void WindowShellBase::FitSizingRectToAspectRatio(WPARAM edge, LPARAM rect) const {
    if (!(aspectRatio_ > 0) || !rect) return;
    const window_geometry::ResizeEdges edges{
        edge == WMSZ_LEFT || edge == WMSZ_TOPLEFT || edge == WMSZ_BOTTOMLEFT,
        edge == WMSZ_RIGHT || edge == WMSZ_TOPRIGHT || edge == WMSZ_BOTTOMRIGHT,
        edge == WMSZ_TOP || edge == WMSZ_TOPLEFT || edge == WMSZ_TOPRIGHT,
        edge == WMSZ_BOTTOM || edge == WMSZ_BOTTOMLEFT || edge == WMSZ_BOTTOMRIGHT
    };
    FitRectToAspectRatio(*reinterpret_cast<RECT*>(rect), edges);
}

bool WindowShellBase::ShowSystemMenu(const RECT& anchor) const {
    HWND hwnd = GetShellHwnd();
    if (!hwnd) return false;

    std::optional<SystemMenuDonor> donor;
    HMENU menu = GetSystemMenu(hwnd, FALSE);
    if (!menu) {
        donor.emplace();
        menu = donor->hwnd ? GetSystemMenu(donor->hwnd, FALSE) : nullptr;
    }
    if (!menu) return false;

    const LONG_PTR style = GetWindowLongPtrW(hwnd, GWL_STYLE);
    const bool normal = !IsZoomed(hwnd) && !IsIconic(hwnd) && !IsFullscreen();
    const auto enable = [menu](UINT command, bool enabled) {
        EnableMenuItem(menu, command, MF_BYCOMMAND | (enabled ? MF_ENABLED : MF_GRAYED));
    };
    enable(SC_RESTORE, !normal);
    enable(SC_MOVE, normal);
    enable(SC_SIZE, normal && (style & WS_THICKFRAME));
    enable(SC_MINIMIZE, (style & WS_MINIMIZEBOX) != 0);
    const bool canMaximize = normal && (style & WS_MAXIMIZEBOX) && IsResizableShell();
    enable(SC_MAXIMIZE, canMaximize);
    // 默认项与双击标题栏的动作一致；两者都不可用时不设默认项
    UINT defaultCommand = normal ? static_cast<UINT>(-1) : SC_RESTORE;
    if (canMaximize) defaultCommand = SC_MAXIMIZE;
    SetMenuDefaultItem(menu, defaultCommand, FALSE);

    const bool avoid = anchor.right > anchor.left && anchor.bottom > anchor.top;
    TPMPARAMS exclude{sizeof(TPMPARAMS), anchor};
    const UINT flags = TPM_LEFTALIGN | TPM_TOPALIGN | TPM_RIGHTBUTTON | TPM_RETURNCMD |
                       (avoid ? TPM_VERTICAL : 0);
    const auto command = static_cast<UINT>(
        TrackPopupMenuEx(menu, flags, anchor.left, avoid ? anchor.bottom : anchor.top, hwnd,
                         avoid ? &exclude : nullptr));
    // 从这里起 this 可能已经失效
    if (command != 0) PostMessageW(hwnd, WM_SYSCOMMAND, command, 0);
    return true;
}
