#pragma once

#include <algorithm>
#include <cstddef>
#include <string>
#include <vector>
#include "window/MenuActionContract.h"

namespace taskbar_tray_contracts {

inline bool ShouldUseDedicatedTrayMessageWindow() {
    return true;
}

inline bool CanInstallUserThumbnailButtons(bool usingDefaultButtons,
                                           bool buttonsAdded,
                                           std::size_t buttonCount) {
    // The only hard limit is Windows' 7-slot thumbnail toolbar cap. Within that
    // limit a user setThumbnailButtons call is always serviceable:
    //   - usingDefaultButtons : replace the implicit default toolbar (first call)
    //   - buttonsAdded        : update the existing toolbar via ThumbBarUpdateButtons
    //   - neither             : fresh ThumbBarAddButtons
    // The previous `return !buttonsAdded` wrongly rejected every *repeat* call
    // once a custom toolbar had been installed (buttonsAdded && !usingDefault),
    // so the frontend could only set thumbnail buttons once. SetThumbnailButtons
    // already branches on m_buttonsAdded to pick Add vs Update, so this gate just
    // needs to enforce the slot cap.
    (void)usingDefaultButtons;
    (void)buttonsAdded;
    return buttonCount <= 7;
}

inline std::size_t ThumbnailToolbarSlotCount() {
    return 7;
}

// ---- Rich tray menu items (webview self-drawn branch only) ---------------
// The webview overlay renders rich controls (now-playing card / inline star
// rating / volume slider); the native TrackPopupMenu branch degrades them
// (see TrayIcon::BuildMenu). These predicates keep both branches and the
// contract tests in sync on what "rich" means.

inline bool IsRichTrayItemType(const std::string& type) {
    return type == "nowplaying" || type == "rating" || type == "slider"
        || type == "segmented";
}

// Inline menu icon (webview self-drawn branch only): an item carries a
// renderable monochrome SVG icon only when BOTH the viewBox and the SVG inner
// markup are present. The native TrackPopupMenu branch ignores icons entirely.
// Keeps the TrayItemToMenuJson passthrough and the contract test in sync.
inline bool TrayItemHasRenderableIconSvg(const std::string& viewBox,
                                         const std::string& content) {
    return !viewBox.empty() && !content.empty();
}

// Inline icons attach only to ordinary menu entries: not separators and not the
// rich kinds (nowplaying/rating/slider), which have their own layouts. Used by the
// webview JSON passthrough (TrayItemToMenuJson) and mirrored by the renderer's
// per-layer icon-column scan, so both gate the icon column the same way.
inline bool TrayItemKindRendersIcon(const std::string& type) {
    return type != "separator" && !IsRichTrayItemType(type);
}

// Now-playing smart fallback (generic; any frontend, local or streaming): the
// backend auto-fills a nowplaying field (cover / title / subtitle) only when
// config.autoNowPlaying is on AND the frontend left that field empty
// (frontend-first, backend-fallback). Keeps AutoFillNowPlaying and the test in
// sync.
inline bool TrayShouldAutoFillField(bool autoNowPlaying, bool frontendValuePresent) {
    return autoNowPlaying && !frontendValuePresent;
}

// Rich value controls (rating / slider / segmented) report value changes WITHOUT
// closing the menu; everything else (normal items and the now-playing card)
// selects and closes like an ordinary click. segmented reports the picked index
// through the same value channel (menu.__valueChanged -> tray:menuItemClicked
// {id,value}) and stays open, so it belongs here (DESIGN 8.3 / 10.6).
inline bool RichTrayItemKeepsMenuOpen(const std::string& type) {
    return type == "rating" || type == "slider" || type == "segmented";
}

// Native degrade: a rating item becomes a "1..N stars" submenu, N being the
// row's star count.
inline int RatingNativeLevelCount(int max) {
    return menu_action::RatingStarCount(max);
}

// Native degrade: a slider item becomes a stepped submenu (inclusive of both
// endpoints). Without a usable step, SliderNativeStopCount stops span min..max.
inline int SliderNativeStopCount() {
    return 5;
}

// Most entries a stepped slider submenu may hold before it falls back to
// SliderNativeStopCount evenly spaced stops.
inline constexpr long long kMaxSliderNativeStops = 21;

// Values the native slider submenu offers, ascending and distinct, for a
// normalized range with min < max. A positive step (capped at the range) gives
// min, min + step, … and max when that is at most kMaxSliderNativeStops entries.
inline std::vector<int> SliderNativeStops(int min, int max, int step) {
    std::vector<int> out;
    const long long range = static_cast<long long>(max) - min;
    if (step > 0) {
        const long long s = std::min<long long>(step, range);
        if ((range + s - 1) / s + 1 <= kMaxSliderNativeStops) {
            for (long long v = min; v < max; v += s) out.push_back(static_cast<int>(v));
            out.push_back(max);
            return out;
        }
    }
    const long long span = SliderNativeStopCount() - 1;
    for (long long s = 0; s <= span; ++s) {
        const int val = static_cast<int>(min + range * s / span);
        // A narrow range (e.g. 0..2) would repeat values across five stops.
        if (out.empty() || out.back() != val) out.push_back(val);
    }
    return out;
}

// Returns true when `value` is a whole number. Nothing on the tray path calls
// this; only the contract test does. The `value` of tray:menuItemClicked is an
// int from end to end: the menu.__valueChanged handler (MenuValueChanged) reads
// it as an int, truncating any fractional part the overlay page sent, and
// MenuOverlayHost::ValueSink and TrayIcon::MenuItemValueCallback both take an
// int. The event therefore never carries a fraction, and the declaration types
// the field as Int.
inline bool TrayMenuValueIsIntegral(double value) {
    return value == static_cast<double>(static_cast<long long>(value));
}

}
