#pragma once

namespace webview_focus_policy {

// Snapshot of MainWindow's Win32 and WebView2 focus/visibility state used to
// decide whether keyboard focus should be routed into the CompositionController
// via ICoreWebView2Controller::MoveFocus(PROGRAMMATIC).
struct HostFocusSyncInput {
    bool windowValidAndVisible = false;
    bool isMinimized = false;
    bool isTrayHidden = false;
    bool bgSuspendPageHidden = false;
    bool startupRevealPending = false;
    bool startupRevealCommitted = false;
    bool startupSurfaceCommitPending = false;
    bool webViewReady = false;
    bool webViewProcessDead = false;
    bool webViewHasFocus = false;
    bool hostOwnsForeground = false;
    bool hostOwnsWin32Focus = false;
};

// Direct WM_SETFOCUS handler: route focus immediately when the controller is
// live and visible. When WebView2 is not ready yet (ShortRevealTimer fired
// before OnWebViewReady) or the controller is intentionally hidden/collapsed
// (startup first-present commit or background suspend), defer instead of
// calling MoveFocus on an invisible or zero-bounds controller.
constexpr bool ShouldMoveFocusOnHostSetFocus(const HostFocusSyncInput& s) {
    return s.windowValidAndVisible &&
           !s.isMinimized &&
           !s.isTrayHidden &&
           !s.bgSuspendPageHidden &&
           !s.startupSurfaceCommitPending &&
           s.webViewReady &&
           !s.webViewProcessDead;
}

// Deferred / post-transition focus sync (OnWebViewReady, post-show startup
// surface commit in TryCommitStartupReveal, OnNavigationCompleted,
// WM_DEFERRED_SURFACE_CONVERGE, RestoreSurfaceAfterHidden, bg-resume):
// route focus only when the host is revealed, visible, currently holds both
// Win32 foreground and keyboard focus (never stealing from external apps,
// modal dialogs, popups, or menus), and WebView2 does not already hold focus.
constexpr bool ShouldSyncFocusWhenHostFocused(const HostFocusSyncInput& s) {
    return ShouldMoveFocusOnHostSetFocus(s) &&
           !s.startupRevealPending &&
           s.startupRevealCommitted &&
           !s.webViewHasFocus &&
           s.hostOwnsForeground &&
           s.hostOwnsWin32Focus;
}

// Post-crash in-process reload recovery (OnWebViewProcessFailed with
// recovered=true): the renderer restarted in place and may not have emitted
// LostFocus, so ignore webViewHasFocus, but still refuse to steal foreground
// focus when the main window is hidden, minimized, suspended, or inactive.
constexpr bool ShouldRestoreFocusAfterRecoveredCrash(const HostFocusSyncInput& s) {
    return ShouldMoveFocusOnHostSetFocus(s) &&
           !s.startupRevealPending &&
           s.startupRevealCommitted &&
           s.hostOwnsForeground;
}

}  // namespace webview_focus_policy
