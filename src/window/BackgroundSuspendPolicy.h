#pragma once

namespace background_suspend_policy {

// Lifecycle logs record these bits (reasons=0x...), so the values must stay stable.
inline constexpr unsigned kLocked     = 1u << 0;
inline constexpr unsigned kMinimized  = 1u << 2;
inline constexpr unsigned kTrayHidden = 1u << 3;

struct Projection {
    bool hideSurface;
    bool useLowMemory;
    // Deep suspend (TrySuspend): freeze renderer timers/animations so the OS
    // can reclaim renderer memory. Only meaningful after put_IsVisible(FALSE),
    // hence always equal to hideSurface (keep-alive veto folded in). Whether the
    // deep-suspend preference (off by default) turns it into a suspend or into the
    // Low path is an apply-site concern, not a projection concern.
    bool deepSuspend;
};

struct VisibilityApplyResult {
    bool pageHidden;
    bool retryResume;
};

enum class PageHealthRecoveryAction {
    Accept,
    Reload,
    Rebuild,
};

constexpr PageHealthRecoveryAction DecidePageHealthRecovery(
    bool healthy, unsigned reloadAttempts, unsigned reloadLimit) {
    if (healthy) return PageHealthRecoveryAction::Accept;
    return reloadAttempts >= reloadLimit
        ? PageHealthRecoveryAction::Rebuild
        : PageHealthRecoveryAction::Reload;
}

// A requested visibility projection is not applied until WebView2 confirms
// the controller state. In particular, a failed hidden-to-visible transition
// must retain pageHidden=true so a later lifecycle signal can retry it.
constexpr VisibilityApplyResult ApplyVisibilityResult(
    bool pageHidden, bool desiredHidden, bool commandSucceeded) {
    if (pageHidden == desiredHidden) {
        return {pageHidden, false};
    }
    if (commandSucceeded) {
        return {desiredHidden, false};
    }
    return {pageHidden, pageHidden && !desiredHidden};
}

// Suspending the page (visibilityState=hidden) breaks CDP automation
// consumers: screenshots need frames and hidden-page timers are intensively
// throttled. Automation keep-alive therefore vetoes every page-hiding path;
// memory-target trimming stays allowed because it does not stop frame output.
constexpr bool MayHidePage(bool automationKeepAlive) {
    return !automationKeepAlive;
}

constexpr Projection Project(unsigned reasons, bool automationKeepAlive) {
    // Session lock, minimize and tray hiding leave no visible consumer of the
    // DirectComposition surface, so any of them may remove it.
    const bool hideSurface = MayHidePage(automationKeepAlive) &&
        (reasons & (kLocked | kMinimized | kTrayHidden)) != 0;
    return {
        hideSurface,
        // Manual Low is exclusive to the keep-alive veto, where the page stays
        // visible. Deep-suspend paths let TrySuspend manage the target (auto
        // Low on suspend, auto Normal on resume); the deep-suspend preference is
        // handled at the apply site.
        reasons != 0 && !hideSurface,
        hideSurface,
    };
}

constexpr Projection Project(unsigned reasons) {
    return Project(reasons, false);
}

}  // namespace background_suspend_policy
