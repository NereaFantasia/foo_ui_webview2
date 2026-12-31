#include "pch.h"
#include "window/WebViewFocusPolicy.h"

namespace {

webview_focus_policy::HostFocusSyncInput ReadyFocusedHost() {
    webview_focus_policy::HostFocusSyncInput s;
    s.windowValidAndVisible = true;
    s.isMinimized = false;
    s.isTrayHidden = false;
    s.bgSuspendPageHidden = false;
    s.startupRevealPending = false;
    s.startupRevealCommitted = true;
    s.startupSurfaceCommitPending = false;
    s.webViewReady = true;
    s.webViewProcessDead = false;
    s.webViewHasFocus = false;
    s.hostOwnsForeground = true;
    s.hostOwnsWin32Focus = true;
    return s;
}

}  // namespace

TEST(WebViewFocusPolicy, ShortRevealTimerThenWebViewReadyRoutesFocus) {
    auto atShowWindow = ReadyFocusedHost();
    atShowWindow.webViewReady = false;
    EXPECT_FALSE(webview_focus_policy::ShouldMoveFocusOnHostSetFocus(atShowWindow));
    EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(atShowWindow));

    auto atWebViewReady = atShowWindow;
    atWebViewReady.webViewReady = true;
    EXPECT_TRUE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(atWebViewReady));
}

TEST(WebViewFocusPolicy, PreShowHiddenSurfaceDefersSetFocusUntilPostShowCommit) {
    auto duringShowWindow = ReadyFocusedHost();
    duringShowWindow.startupSurfaceCommitPending = true;
    EXPECT_FALSE(webview_focus_policy::ShouldMoveFocusOnHostSetFocus(duringShowWindow));
    EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(duringShowWindow));

    auto afterFirstPresent = duringShowWindow;
    afterFirstPresent.startupSurfaceCommitPending = false;
    EXPECT_TRUE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(afterFirstPresent));
}

TEST(WebViewFocusPolicy, BgSuspendDefersSetFocusUntilSurfaceResumes) {
    auto whileSuspended = ReadyFocusedHost();
    whileSuspended.bgSuspendPageHidden = true;
    EXPECT_FALSE(webview_focus_policy::ShouldMoveFocusOnHostSetFocus(whileSuspended));
    EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(whileSuspended));

    auto afterResume = whileSuspended;
    afterResume.bgSuspendPageHidden = false;
    EXPECT_TRUE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(afterResume));
}

TEST(WebViewFocusPolicy, SyncSkipsWhenWebViewAlreadyFocusedToAvoidChurn) {
    auto alreadyFocused = ReadyFocusedHost();
    alreadyFocused.webViewHasFocus = true;
    EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(alreadyFocused));
    // Explicit WM_SETFOCUS (e.g. Alt+Tab) still routes MoveFocus regardless of cached flag.
    EXPECT_TRUE(webview_focus_policy::ShouldMoveFocusOnHostSetFocus(alreadyFocused));
}

TEST(WebViewFocusPolicy, NeverStealsFocusFromBackgroundOrDialogsOrHiddenWindow) {
    {
        auto externalFg = ReadyFocusedHost();
        externalFg.hostOwnsForeground = false;
        EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(externalFg));
        EXPECT_FALSE(webview_focus_policy::ShouldRestoreFocusAfterRecoveredCrash(externalFg));
    }
    {
        auto modalDialogFocused = ReadyFocusedHost();
        modalDialogFocused.hostOwnsWin32Focus = false;
        EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(modalDialogFocused));
    }
    {
        auto stillHiddenPreReveal = ReadyFocusedHost();
        stillHiddenPreReveal.windowValidAndVisible = false;
        stillHiddenPreReveal.startupRevealPending = true;
        stillHiddenPreReveal.startupRevealCommitted = false;
        EXPECT_FALSE(webview_focus_policy::ShouldMoveFocusOnHostSetFocus(stillHiddenPreReveal));
        EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(stillHiddenPreReveal));
    }
    {
        auto minimized = ReadyFocusedHost();
        minimized.isMinimized = true;
        EXPECT_FALSE(webview_focus_policy::ShouldMoveFocusOnHostSetFocus(minimized));
        EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(minimized));
        EXPECT_FALSE(webview_focus_policy::ShouldRestoreFocusAfterRecoveredCrash(minimized));
    }
    {
        auto trayHidden = ReadyFocusedHost();
        trayHidden.isTrayHidden = true;
        EXPECT_FALSE(webview_focus_policy::ShouldMoveFocusOnHostSetFocus(trayHidden));
        EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(trayHidden));
    }
    {
        auto deadProcess = ReadyFocusedHost();
        deadProcess.webViewProcessDead = true;
        EXPECT_FALSE(webview_focus_policy::ShouldMoveFocusOnHostSetFocus(deadProcess));
        EXPECT_FALSE(webview_focus_policy::ShouldSyncFocusWhenHostFocused(deadProcess));
        EXPECT_FALSE(webview_focus_policy::ShouldRestoreFocusAfterRecoveredCrash(deadProcess));
    }
}

TEST(WebViewFocusPolicy, RecoveredCrashRestoresFocusOnlyWhenForegroundAndVisible) {
    auto fg = ReadyFocusedHost();
    fg.webViewHasFocus = true;  // Crashed renderer may not have emitted LostFocus
    EXPECT_TRUE(webview_focus_policy::ShouldRestoreFocusAfterRecoveredCrash(fg));

    auto hidden = fg;
    hidden.bgSuspendPageHidden = true;
    EXPECT_FALSE(webview_focus_policy::ShouldRestoreFocusAfterRecoveredCrash(hidden));
}
