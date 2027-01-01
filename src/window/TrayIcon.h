#pragma once
#include "pch.h"
#include "window/MenuActionContract.h"
#include "window/TrayClickPolicy.h"
#include "window/MenuResourceLimits.h"
#include "window/TaskbarTrayContracts.h"
#include "utils/I18n.h"
#include <string>
#include <string_view>
#include <vector>
#include <map>
#include <utility>
#include <functional>
#include <optional>
#include <array>
#include <algorithm>
#include <cmath>
#include <cstdint>

// One segment of a "segmented" rich item (webview backend only): an inline
// single-select control. Each segment shows its inline SVG icon when present,
// otherwise its label; a disabled segment is greyed out and cannot be picked.
struct TraySegment {
    std::string label;
    std::string iconSvgViewBox;
    std::string iconSvgContent;
    bool enabled = true;
};

// Appearance of a row in one host state (public `TrayMenuItem.states` value).
struct TrayStateLook {
    std::optional<std::string> label;
    std::string iconSvgViewBox;
    std::string iconSvgContent;
};

struct TrayMenuItem {
    std::string id;
    std::string label;
    std::optional<std::string> shortcut;  // Display text for the WebView menu only.
    // "normal" | "separator" | "checkbox" | "submenu" plus the webview-only rich
    // kinds "nowplaying" | "rating" | "slider" | "segmented" (degraded on the
    // native backend; segmented degrades to a plain text item).
    std::string type;
    bool enabled = true;
    bool visible = true;
    bool checked = false;
    // True when the caller explicitly supplied `checked` (including false), set
    // type to "checkbox", or later called setMenuItemState with checked. Preserves
    // checkable identity so checked:false is not lost as "not a checkbox".
    bool checkable = false;
    std::optional<bool> keepOpen;  // 回读时区分省略与显式 false
    std::string icon;   // base64 or empty

    // Inline monochrome SVG icon (webview backend only): viewBox + inner markup
    // (paths/shapes). Rendered as <svg viewBox=...>content</svg> with
    // fill:currentColor so it follows the menu text colour; the native
    // TrackPopupMenu backend ignores it (text-only).
    std::string iconSvgViewBox;
    std::string iconSvgContent;

    // Rich-item payload. Only the self-drawn (webview) backend renders these;
    // the native TrackPopupMenu backend degrades them (see TrayIcon::BuildMenu).
    std::string cover;       // nowplaying: album-art data URL or raw base64
    std::string title;       // nowplaying: primary line (track title)
    std::string subtitle;    // nowplaying: secondary line (artist / album)
    int value = 0;           // rating: 0-5 stars; slider: current value in [min,max];
                             // segmented: zero-based index of the selected segment
    int minValue = 0;        // slider: range minimum
    int maxValue = 100;      // slider: range maximum; rating: star count (see RatingStarCount)
    int step = 0;            // slider: wheel / arrow-key step; 0 = a twentieth of the range
    // Slider-only axis. Exact "vertical" is vertical; missing /
    // "horizontal" / unknown → horizontal. Non-slider types ignore this field.
    // Native backend ignores orientation and keeps the stepped-submenu degrade.
    std::string orientation;

    // Caller-declared native playback action (public API field).
    // One of "play-pause" | "previous" | "next" | "stop", or empty. Unlike the
    // internal origin/builtinAction below, this IS parsed from setContextMenu
    // JSON and round-tripped by getMenuItems. Effective-zone composition stamps
    // a normal leaf that carries a valid value with Origin::BuiltinPlayback so
    // selection executes natively (reliable while the main page is suspended)
    // instead of firing tray:menuItemClicked. The API layer rejects invalid
    // values fail-loud, so a stored item only ever holds a valid token or "".
    std::string playbackAction;

    // Host-bound fields (public API, round-tripped by getMenuItems). The API
    // layer validates their placement, so stored values are always well-formed.
    std::string playbackOrder;   // normal leaf: one of the seven order names, or ""
    std::string hostState;       // "", "playback", "mute" or "playbackOrder"
    std::map<std::string, TrayStateLook> states;   // keyed by state name of hostState
    std::string bind;            // slider: "volume" or ""
    std::string volumeScale;     // with bind: "linear" (also when empty), "db" or "perceptual"

    // 仅供菜单渲染。设备临时接管音量时保留调用方原有的操作权限
    std::string activeState;
    bool volumeBlocked = false;

    // segmented: the inline single-select options (webview backend only).
    std::vector<TraySegment> segments;

    std::vector<TrayMenuItem> submenu;

    // Internal routing identity (NOT a public API field): never parsed from
    // setContextMenu JSON and never serialized by getMenuItems / any event. A
    // frontend item starts as Origin::User; effective-menu composition may
    // promote only the exact tray compatibility ids `_sys_show` / `_sys_exit`.
    // Playback ids supplied by a frontend remain user actions. Routing never
    // uses a prefix.
    menu_action::Origin origin = menu_action::Origin::User;
    menu_action::Builtin builtinAction = menu_action::Builtin::None;
    int builtinArg = 0;
};

inline UINT NativeTraySubmenuFlags(const TrayMenuItem& item) {
    return MF_POPUP | (item.enabled ? 0u : MF_GRAYED);
}

// Win32 把 & 当作助记符前缀、制表符当作快捷键分隔符。只转义宿主填入的曲目信息
inline std::string NativeTrayTrackText(std::string_view text) {
    std::string out;
    out.reserve(text.size());
    for (const char ch : text) {
        if (ch == '&') out += '&';
        out += (ch == '\t' || ch == '\r' || ch == '\n') ? ' ' : ch;
    }
    return out;
}

// Single action authority for the native command map and the WebView token
// transport. Effective-zone composition may stamp the exact `_sys_show` /
// `_sys_exit` compatibility items; malformed metadata always falls back to a
// user action.
inline menu_action::ResolvedAction ResolveTrayMenuItemAction(const TrayMenuItem& item) {
    return menu_action::NormalizeResolvedAction({
        item.id, item.origin, item.builtinAction, item.builtinArg
    });
}

inline menu_action::InternalActionFields TrayMenuItemActionFields(const TrayMenuItem& item) {
    return menu_action::MakeInternalActionFields(ResolveTrayMenuItemAction(item));
}

// Menu zones for customPosition.
enum class TrayMenuPosition {
    Top = 0,
    Playback = 1,
    Bottom = 2,
};

// Render backend for the tray context menu.
// Native  = Win32 TrackPopupMenu (default, backward compatible).
// WebView = self-drawn overlay via MenuOverlayHost (owner-mode routing).
enum class TrayMenuRender {
    Native = 0,
    WebView = 1,
};

// WebView tray DOM structure mode.
// Flat  = default; root keeps direct-child .fb-item / separator DOM (legacy selectors).
// Zones = opt-in; emits .fb-zone[data-zone] wrappers for top/playback/bottom.
// Native backends ignore this field and always flatten from effective zones.
enum class TrayMenuLayoutMode {
    Flat = 0,
    Zones = 1,
};

struct TrayMenuConfig {
    bool showPlaybackControls = true;
    bool showSystemItems = true;
    TrayMenuPosition customPosition = TrayMenuPosition::Top;
    TrayMenuRender render = TrayMenuRender::Native;
    // 自绘菜单持续更新留空的字段，原生菜单仅在打开时填充文字
    bool autoNowPlaying = false;
    int nowPlayingCoverSize = 64;  // Longest edge in physical pixels, independent of menu DPI.
    std::string submenuSide = "auto";

    // Frontend style takeover for the self-drawn (webview) tray menu only
    // css is injected into the overlay's
    // <style id="fb-user">; cssReplace=true switches to replace mode (default
    // styles disabled, only the user CSS + protected structural layer remain),
    // false (default) keeps override/append on top of the built-in styles.
    // Ignored by the native TrackPopupMenu backend.
    std::string css;
    bool cssReplace = false;

    // DWM system backdrop for the self-drawn (webview) tray menu only. Shares the
    // main/popup window effect vocabulary (none/mica/mica-alt/acrylic -> DWMSBT
    // 1/2/4/3). Default "acrylic" = transient-surface material (correct for a
    // pop-up menu); applied per-show via PopupWindow::UpdateBackdropPolicy.
    // backdropDarkMode = backdrop dark tint (false follows a light theme).
    // Ignored by the native TrackPopupMenu backend.
    std::string backdrop = "acrylic";
    bool backdropDarkMode = true;

    // Exit (fade-out) animation for the self-drawn (webview) tray menu only
    // (opt-in). 0 (default) = hide immediately on close, no animation (zero
    // regression); >0 = wait this many milliseconds (clamped to 0..1000) for the
    // renderer to play the exit transition before hiding. Set it to ~your
    // `#menu.out` transition duration. Ignored by the native backend; the
    // replaced / timeout close paths always hide immediately regardless.
    int closeAnimationMs = 0;

    // Opt-in WebView DOM layout mode. Default Flat preserves `#menu > .fb-item`.
    // Zones is WebView-only; native ignores it. Unknown JSON values coerce to Flat.
    TrayMenuLayoutMode layoutMode = TrayMenuLayoutMode::Flat;
};

// Compose the three tray zones (top / playback / bottom, each already carrying
// any injected built-in items) into one flat list, inserting a separator only
// between zones that have at least one VISIBLE item. A zone whose items are all
// hidden contributes neither a separator nor content, so no orphan separator
// survives: visible filtering precedes the separator decision (DESIGN 7.7 / 8.2).
// Both backends drop !visible items downstream (native BuildMenu skips them,
// webview TrayItemsToMenuJson filters them), so the separator gate must match to
// avoid a leading / trailing / doubled divider. Header-only (inline) so the
// separator contract is unit-testable without linking the Win32 TrayIcon.cpp.
inline std::vector<TrayMenuItem> ComposeTrayZones(const std::vector<TrayMenuItem>& top,
                                                  const std::vector<TrayMenuItem>& playback,
                                                  const std::vector<TrayMenuItem>& bottom) {
    std::vector<TrayMenuItem> composed;
    auto hasVisible = [](const std::vector<TrayMenuItem>& items) {
        for (const auto& it : items) if (it.visible) return true;
        return false;
    };
    auto appendZone = [&](const std::vector<TrayMenuItem>& items, bool addLeadingSeparator) {
        if (!hasVisible(items)) return;
        if (addLeadingSeparator && !composed.empty()) {
            TrayMenuItem sep; sep.type = "separator";
            composed.push_back(sep);
        }
        composed.insert(composed.end(), items.begin(), items.end());
    };
    appendZone(top, false);
    appendZone(playback, true);
    appendZone(bottom, true);
    return composed;
}

// Single effective-zone authority:
//   top
//   playback = builtin playback + user playback
//   bottom   = user bottom + builtin system
// Native / WebView flat / WebView zones all consume this structure.
struct EffectiveTrayZones {
    std::vector<TrayMenuItem> top;
    std::vector<TrayMenuItem> playback;
    std::vector<TrayMenuItem> bottom;

    // After BuildEffectiveTrayZones normalization, zones contain only visible
    // nodes (hidden descendants stripped; empty submenus degraded to leaves).
    bool HasAnyVisible() const {
        return !top.empty() || !playback.empty() || !bottom.empty();
    }
};

// Recursively drop !visible nodes before any backend consumes the tree
// A visible submenu parent whose children are all hidden is
// degraded to a normal leaf so native does not open an empty popup and the
// WebView does not keep an empty submenu array that would still look like a
// parent row.
// The seven built-in playback orders by name, in foobar2000's numbering; the
// names of playback.setPlaybackOrder. Third-party orders have no name here.
inline constexpr std::array<const char*, menu_action::kPlaybackOrderCount> kTrayPlaybackOrderNames{{
    "default", "repeat-playlist", "repeat-track", "random",
    "shuffle-tracks", "shuffle-albums", "shuffle-folders",
}};

inline std::optional<int> TrayPlaybackOrderIndex(const std::string& name) {
    for (int i = 0; i < menu_action::kPlaybackOrderCount; ++i) {
        if (name == kTrayPlaybackOrderNames[static_cast<size_t>(i)]) return i;
    }
    return std::nullopt;
}

// Name of a built-in order index, or nullptr for a third-party or invalid index.
inline const char* TrayPlaybackOrderName(int index) {
    if (index < 0 || index >= menu_action::kPlaybackOrderCount) return nullptr;
    return kTrayPlaybackOrderNames[static_cast<size_t>(index)];
}

inline menu_action::VolumeScale TrayVolumeScaleFromString(const std::string& s) {
    if (s == "db") return menu_action::VolumeScale::Db;
    if (s == "perceptual") return menu_action::VolumeScale::Perceptual;
    return menu_action::VolumeScale::Linear;
}

// Volume-bound slider mapping between position 0..100 and decibels. Position 0
// and anything at or below -100 dB are muted; the formulas are those of the
// public `volumeScale` declaration.
inline constexpr double kTrayMuteDb = -100.0;

inline double TrayVolumeDbFromPosition(int position, menu_action::VolumeScale scale) {
    const double p = std::clamp(position, 0, 100) / 100.0;
    if (p <= 0.0) return kTrayMuteDb;
    switch (scale) {
        case menu_action::VolumeScale::Db:         return 100.0 * p - 100.0;
        case menu_action::VolumeScale::Perceptual: return 50.0 * std::log10(0.99 * p + 0.01);
        case menu_action::VolumeScale::Linear:     break;
    }
    return std::max(kTrayMuteDb, 20.0 * std::log10(p));
}

inline int TrayVolumePositionFromDb(double db, menu_action::VolumeScale scale) {
    if (!(db > kTrayMuteDb)) return 0;
    double p = 0.0;
    switch (scale) {
        case menu_action::VolumeScale::Db:         p = (db + 100.0) / 100.0; break;
        case menu_action::VolumeScale::Perceptual: p = (std::pow(10.0, db / 50.0) - 0.01) / 0.99; break;
        case menu_action::VolumeScale::Linear:     p = std::pow(10.0, db / 20.0); break;
    }
    return std::clamp(static_cast<int>(std::lround(p * 100.0)), 0, 100);
}

inline std::vector<TrayMenuItem> NormalizeVisibleMenuItems(std::vector<TrayMenuItem> items) {
    std::vector<TrayMenuItem> out;
    out.reserve(items.size());
    for (auto& it : items) {
        if (!it.visible) continue;
        if (!it.submenu.empty()) {
            it.submenu = NormalizeVisibleMenuItems(std::move(it.submenu));
        }
        if (it.type == "submenu" && it.submenu.empty()) {
            it.type = "normal";
        }
        out.push_back(std::move(it));
    }
    return out;
}

// Single recursive slider normalization shared by storage / WebView / native /
// token index / getMenuItems:
//   - max < min → swap
//   - max == min → constant slider (display only; no value change)
//   - value clamped into the normalized range
//   - orientation: only exact "vertical" kept; else cleared (horizontal default)
//   - non-slider types drop orientation
//   - recurses into submenu
inline void NormalizeSliderMenuItems(std::vector<TrayMenuItem>& items) {
    for (auto& it : items) {
        if (it.type == "slider") {
            if (it.maxValue < it.minValue) {
                std::swap(it.minValue, it.maxValue);
            }
            if (it.value < it.minValue) it.value = it.minValue;
            if (it.value > it.maxValue) it.value = it.maxValue;
            if (it.orientation != "vertical") {
                // Keep explicit "horizontal"; unknown / empty → empty (horizontal).
                if (it.orientation != "horizontal") it.orientation.clear();
            }
        } else {
            it.orientation.clear();
        }
        if (!it.submenu.empty()) {
            NormalizeSliderMenuItems(it.submenu);
        }
    }
}

// Exact "vertical" only; everything else (including empty / horizontal / unknown)
// is horizontal. Non-slider callers should not rely on this.
inline bool TraySliderIsVertical(const TrayMenuItem& item) {
    return item.type == "slider" && item.orientation == "vertical";
}

// Constant slider: normalized max == min. Display the value; never emit changes.
inline bool TraySliderIsConstant(const TrayMenuItem& item) {
    return item.type == "slider" && item.maxValue == item.minValue;
}

// Built-in playback controls injected when TrayMenuConfig.showPlaybackControls
// is on. Each carries Origin::BuiltinPlayback + its Builtin action so routing is
// by trusted origin, not by the "_pb_" id prefix. The ids keep the historical
// "_pb_*" spelling for backward compatibility only — a user item with the same
// id is still Origin::User and never runs a built-in. Header-only so the origin
// stamping is unit-testable.
inline std::vector<TrayMenuItem> BuildPlaybackDefaultItems() {
    std::vector<TrayMenuItem> items;
    auto add = [&](const char* id, const char* label, menu_action::Builtin action) {
        TrayMenuItem m;
        m.id = id;
        m.label = label;
        m.type = "normal";
        m.enabled = true;
        m.visible = true;
        m.origin = menu_action::Origin::BuiltinPlayback;
        m.builtinAction = action;
        items.push_back(std::move(m));
    };
    // Ids stay stable across locales; only the display label follows the fb2k UI language.
    add("_pb_playPause", TRU("Play / Pause", "播放 / 暂停"), menu_action::Builtin::PlayPause);
    add("_pb_prev",      TRU("Previous Track", "上一首"),    menu_action::Builtin::Previous);
    add("_pb_next",      TRU("Next Track", "下一首"),        menu_action::Builtin::Next);
    add("_pb_stop",      TRU("Stop", "停止"),                menu_action::Builtin::Stop);
    return items;
}

// Built-in system items injected when TrayMenuConfig.showSystemItems is on.
// Origin::BuiltinSystem; the exact "_sys_show" / "_sys_exit" spellings are also
// tray-only public compatibility commands handled by promotion above.
//
// "_sys_show" (show main window) must be native for the same reason Exit is:
// hiding to tray applies put_IsVisible(FALSE) + TrySuspend to the main page, so
// a tray:menuItemClicked handler cannot run to call window.focus itself. A
// frontend-event route would be dead in exactly the state the item exists for.
// It is injected before Exit (show/restore first, quit last), matching the
// conventional Windows tray menu order.
inline std::vector<TrayMenuItem> BuildSystemDefaultItems() {
    std::vector<TrayMenuItem> items;
    auto add = [&](const char* id, const std::string& label, menu_action::Builtin action) {
        TrayMenuItem m;
        m.id = id;
        m.label = label;
        m.type = "normal";
        m.enabled = true;
        m.visible = true;
        m.origin = menu_action::Origin::BuiltinSystem;
        m.builtinAction = action;
        items.push_back(std::move(m));
    };
    // Ids stay stable across locales; only the display label follows the fb2k UI language.
    add("_sys_show", TRU("Show Main Window", "显示主窗口"),
        menu_action::Builtin::ShowMainWindow);
    add("_sys_exit", TRU("Exit foobar2000", "退出 foobar2000"),
        menu_action::Builtin::Exit);
    return items;
}

// Apply the exact tray reserved-id compatibility contract recursively. Public
// JSON cannot provide an origin or action; this function derives both from the
// fixed `_sys_show` / `_sys_exit` allowlist. Similar ids and all caller-supplied
// `_pb_*` ids remain Origin::User.
inline void PromoteReservedBuiltinItems(std::vector<TrayMenuItem>& items) {
    for (auto& item : items) {
        if (auto reserved = menu_action::ReservedBuiltinForPublicId(item.id)) {
            item.origin = reserved->origin;
            item.builtinAction = reserved->builtin;
        }
        if (!item.submenu.empty()) {
            PromoteReservedBuiltinItems(item.submenu);
        }
    }
}

// Stamp caller-declared native playback actions recursively. A
// normal leaf whose public `playbackAction` maps to a playback Builtin gains
// Origin::BuiltinPlayback so selection routes to ExecutePlayback natively,
// reliable while the main page is suspended, and never fires
// tray:menuItemClicked. The caller keeps full control of label / icon / id.
// Only normal leaves qualify: separators, submenus and rich controls
// (rating / slider / segmented / nowplaying) ignore the field. The API layer
// already rejected invalid tokens fail-loud, so a non-empty value here is a
// valid playback action; PlaybackActionFromString still gates defensively.
// Runs after reserved-id promotion and before default injection so the stamp
// is present when the token table indexes the internal action fields.
//
// The same pass stamps the other host-bound rows: a normal leaf declaring
// `playbackOrder` gets SetPlaybackOrder with the order index, and a slider with
// `bind: "volume"` gets SetVolume with its scale, so its value changes route
// natively through the value sink.
inline void PromoteDeclaredPlaybackItems(std::vector<TrayMenuItem>& items) {
    for (auto& item : items) {
        if (!item.submenu.empty()) {
            PromoteDeclaredPlaybackItems(item.submenu);
            continue;  // a submenu parent is not itself a selectable leaf
        }
        if (item.type == "slider" && item.bind == "volume") {
            item.origin = menu_action::Origin::BuiltinPlayback;
            item.builtinAction = menu_action::Builtin::SetVolume;
            item.builtinArg = static_cast<int>(TrayVolumeScaleFromString(item.volumeScale));
            continue;
        }
        if (item.type != "normal") continue;
        if (auto order = TrayPlaybackOrderIndex(item.playbackOrder)) {
            item.origin = menu_action::Origin::BuiltinPlayback;
            item.builtinAction = menu_action::Builtin::SetPlaybackOrder;
            item.builtinArg = *order;
            continue;
        }
        if (item.playbackAction.empty()) continue;
        if (auto action = menu_action::PlaybackActionFromString(item.playbackAction)) {
            item.origin = menu_action::Origin::BuiltinPlayback;
            item.builtinAction = *action;
        }
    }
}

// 一次刷新中的所有行共用同一份播放状态
struct TrayHostSnapshot {
    std::string playback = "stopped";   // "playing", "paused" or "stopped"
    bool muted = false;
    int orderIndex = -1;                // active playback order; >= kPlaybackOrderCount for third-party orders
    double volumeDb = 0.0;
    bool customVolume = false;          // output device controls its own volume

    std::string title, subtitle, cover;

    enum Field : unsigned {
        Playback = 1, Order = 2, Mute = 4, Volume = 8,
        Title = 16, Subtitle = 32, Cover = 64,
        Text = Title | Subtitle, NowPlaying = Text | Cover
    };

    static unsigned FieldsOf(const TrayMenuItem& item, bool autoNowPlaying = false) {
        unsigned fields = 0;
        if (item.type == "nowplaying") {
            using taskbar_tray_contracts::TrayShouldAutoFillField;
            if (TrayShouldAutoFillField(autoNowPlaying, !item.title.empty())) fields |= Title;
            if (TrayShouldAutoFillField(autoNowPlaying, !item.subtitle.empty())) fields |= Subtitle;
            if (TrayShouldAutoFillField(autoNowPlaying, !item.cover.empty())) fields |= Cover;
            return fields;
        }
        if (item.hostState == "playback") fields |= Playback;
        if (item.hostState == "mute") fields |= Mute;
        if (item.hostState == "playbackOrder" || !item.playbackOrder.empty()) fields |= Order;
        if (item.type == "slider" && item.bind == "volume") fields |= Volume;
        return fields;
    }
};

// 每次从原始行计算，缺少对应状态时沿用调用方的图文
inline TrayMenuItem ProjectTrayHostRow(TrayMenuItem item, const TrayHostSnapshot& host) {
    const char* activeOrder = TrayPlaybackOrderName(host.orderIndex);
    if (!item.hostState.empty()) {
        std::string state;
        if (item.hostState == "playback") state = host.playback;
        else if (item.hostState == "mute") state = host.muted ? "muted" : "unmuted";
        else if (item.hostState == "playbackOrder" && activeOrder) state = activeOrder;
        item.activeState = state;
        if (auto look = item.states.find(state); look != item.states.end()) {
            if (look->second.label) item.label = *look->second.label;
            if (!look->second.iconSvgContent.empty()) {
                item.iconSvgViewBox = look->second.iconSvgViewBox;
                item.iconSvgContent = look->second.iconSvgContent;
            }
        }
    }
    if (!item.playbackOrder.empty()) {
        item.checkable = true;
        item.checked = activeOrder != nullptr && item.playbackOrder == activeOrder;
    }
    if (item.type == "slider" && item.bind == "volume") {
        item.minValue = 0;
        item.maxValue = 100;
        item.value = TrayVolumePositionFromDb(host.volumeDb, TrayVolumeScaleFromString(item.volumeScale));
        item.volumeBlocked = item.enabled && host.customVolume;
        if (host.customVolume) item.enabled = false;
    }
    return item;
}

inline void ApplyTrayHostState(std::vector<TrayMenuItem>& items, const TrayHostSnapshot& host) {
    for (auto& item : items) {
        if (TrayHostSnapshot::FieldsOf(item)) item = ProjectTrayHostRow(std::move(item), host);
        if (!item.submenu.empty()) ApplyTrayHostState(item.submenu, host);
    }
}

inline nlohmann::json TrayHostRowUpdate(const TrayMenuItem& source, const TrayHostSnapshot& host,
                                        unsigned fields = 0) {
    using Json = nlohmann::json;
    Json update = Json::object();
    if (source.type == "nowplaying") {
        // 字段缺省表示保留，null 表示清空。封面可晚于文字到达
        const auto value = [](const std::string& s) { return s.empty() ? Json(nullptr) : Json(s); };
        if (fields & TrayHostSnapshot::Title) update["title"] = value(host.title);
        if (fields & TrayHostSnapshot::Subtitle) update["subtitle"] = value(host.subtitle);
        if (fields & TrayHostSnapshot::Cover) update["cover"] = value(host.cover);
        return update;
    }
    const auto row = ProjectTrayHostRow(source, host);
    if (!row.hostState.empty()) {
        update["label"] = row.label;
        update["state"] = row.activeState.empty() ? Json(nullptr) : Json(row.activeState);
        update["iconSvg"] = taskbar_tray_contracts::TrayItemHasRenderableIconSvg(
            row.iconSvgViewBox, row.iconSvgContent)
            ? Json{{"viewBox", row.iconSvgViewBox}, {"content", row.iconSvgContent}} : Json(nullptr);
    }
    if (!row.playbackOrder.empty()) update["checked"] = row.checked;
    if (row.bind == "volume") {
        update["value"] = row.value;
        update["enabled"] = row.enabled;
    }
    return update;
}

// 建表前只知道行序。按实际输出的层级核对一次令牌，之后不再依赖行序或公开 ID
struct TrayHostRows {
    explicit TrayHostRows(bool autoFill = false) : autoNowPlaying(autoFill) {}

    struct Row {
        size_t ordinal;
        unsigned fields;
        std::string token;
        TrayMenuItem source;
    };
    bool autoNowPlaying;
    unsigned fields = 0;
    std::vector<Row> rows;
    std::vector<std::pair<size_t, std::string>> layout;

    void Capture(const std::vector<TrayMenuItem>& items, size_t depth = 0) {
        for (const auto& item : items) {
            if (!item.visible || item.type == "separator") continue;
            const bool parent = item.type == "submenu" && !item.submenu.empty();
            const bool rich = taskbar_tray_contracts::IsRichTrayItemType(item.type);
            layout.emplace_back(depth, rich ? item.type : (parent ? "submenu" : "normal"));
            if (const unsigned watched = TrayHostSnapshot::FieldsOf(item, autoNowPlaying)) {
                auto& row = rows.emplace_back();
                row.ordinal = layout.size() - 1;
                row.fields = watched;
                fields |= watched;
                // 自动字段只保存填充前的掩码，无需复制封面或子树
                auto& source = row.source;
                source.type = item.type;
                source.hostState = item.hostState;
                source.states = item.states;
                source.label = item.label;
                source.iconSvgViewBox = item.iconSvgViewBox;
                source.iconSvgContent = item.iconSvgContent;
                source.playbackOrder = item.playbackOrder;
                source.bind = item.bind;
                source.volumeScale = item.volumeScale;
                source.enabled = item.enabled;
            }
            if (parent) Capture(item.submenu, depth + 1);
        }
    }

    bool Bind(const nlohmann::json& model) {
        size_t ordinal = 0, next = 0;
        const auto visit = [&](auto&& self, const nlohmann::json& items, size_t depth) -> bool {
            for (const auto& item : items) {
                auto kind = item.value("type", std::string("normal"));
                if (kind == "separator") continue;
                const bool parent = item.contains("submenu") && !item["submenu"].empty();
                if (parent) kind = "submenu";
                if (ordinal >= layout.size() || layout[ordinal].first != depth ||
                    layout[ordinal].second != kind) return false;
                if (next < rows.size() && rows[next].ordinal == ordinal) {
                    auto& row = rows[next++];
                    row.token = item.value("_token", std::string());
                    if (row.token.empty()) return false;
                }
                ++ordinal;
                if (parent && !self(self, item["submenu"], depth + 1)) return false;
            }
            return true;
        };
        if (!visit(visit, model.at("items"), 0)) return false;
        for (const auto& zone : model.at("zones")) {
            if (!visit(visit, zone.at("items"), 0)) return false;
        }
        return ordinal == layout.size() && next == rows.size();
    }
};

// 换曲、换图和清空共用一个序号。编码期间只保留最新请求，原图由菜单会话持有
class TrayCoverRequests {
public:
    void Replace(bool hasCover) {
        ++generation_;
        pending_ = hasCover;
    }

    std::optional<uint64_t> Begin() {
        if (running_ || !pending_) return std::nullopt;
        pending_ = false;
        running_ = generation_;
        return running_;
    }

    bool Finish(uint64_t request) {
        if (running_ != request) return false;
        running_.reset();
        return generation_ == request;
    }

private:
    uint64_t generation_ = 0;
    std::optional<uint64_t> running_;
    bool pending_ = false;
};

inline bool TrayMenuContainsPublicId(const std::vector<TrayMenuItem>& items,
                                     const std::string& publicId) {
    for (const auto& item : items) {
        if (item.id == publicId) return true;
        if (!item.submenu.empty() && TrayMenuContainsPublicId(item.submenu, publicId)) {
            return true;
        }
    }
    return false;
}

inline bool EffectiveTrayZonesContainPublicId(const EffectiveTrayZones& zones,
                                              const std::string& publicId) {
    return TrayMenuContainsPublicId(zones.top, publicId)
        || TrayMenuContainsPublicId(zones.playback, publicId)
        || TrayMenuContainsPublicId(zones.bottom, publicId);
}

inline EffectiveTrayZones BuildEffectiveTrayZones(
    const std::vector<TrayMenuItem>& top,
    const std::vector<TrayMenuItem>& playback,
    const std::vector<TrayMenuItem>& bottom,
    const TrayMenuConfig& config) {
    EffectiveTrayZones z;
    // Visibility normalization precedes reserved-id promotion and built-in
    // injection. A hidden user item therefore does not suppress a visible
    // configured default, while a visible exact reserved item becomes the one
    // authoritative presentation of that action.
    z.top = NormalizeVisibleMenuItems(top);
    z.playback = NormalizeVisibleMenuItems(playback);
    z.bottom = NormalizeVisibleMenuItems(bottom);
    PromoteReservedBuiltinItems(z.top);
    PromoteReservedBuiltinItems(z.playback);
    PromoteReservedBuiltinItems(z.bottom);

    // Caller-declared playbackAction is stamped after reserved-id promotion and
    // before default injection, so a declared leaf routes natively without
    // colliding with the exact `_sys_show` / `_sys_exit` compatibility contract.
    PromoteDeclaredPlaybackItems(z.top);
    PromoteDeclaredPlaybackItems(z.playback);
    PromoteDeclaredPlaybackItems(z.bottom);

    if (config.showPlaybackControls) {
        auto defaults = BuildPlaybackDefaultItems();
        z.playback.insert(z.playback.begin(),
                          std::make_move_iterator(defaults.begin()),
                          std::make_move_iterator(defaults.end()));
    }
    if (config.showSystemItems) {
        auto defaults = BuildSystemDefaultItems();
        for (auto& item : defaults) {
            if (!EffectiveTrayZonesContainPublicId(z, item.id)) {
                z.bottom.push_back(std::move(item));
            }
        }
    }
    return z;
}

inline std::vector<TrayMenuItem> FlattenEffectiveZones(const EffectiveTrayZones& z) {
    return ComposeTrayZones(z.top, z.playback, z.bottom);
}

// Flat list with per-node zone stamps for WebView flat DOM / tests.
// Inter-zone separators inherit the *last emitted* zone id (not a hardcoded
// neighbour name), so top→bottom with an empty playback zone tags the
// separator as "top".
struct ZoneTaggedTrayItem {
    TrayMenuItem item;
    std::string zone;
};

inline std::vector<ZoneTaggedTrayItem> FlattenEffectiveZonesTagged(const EffectiveTrayZones& z) {
    std::vector<ZoneTaggedTrayItem> out;
    const char* lastEmittedZone = nullptr;
    auto appendZone = [&](const char* zoneId, const std::vector<TrayMenuItem>& items) {
        if (items.empty()) return;
        if (lastEmittedZone != nullptr) {
            TrayMenuItem sep;
            sep.type = "separator";
            sep.visible = true;
            out.push_back(ZoneTaggedTrayItem{ std::move(sep), lastEmittedZone });
        }
        for (const auto& it : items) {
            out.push_back(ZoneTaggedTrayItem{ it, zoneId });
        }
        lastEmittedZone = zoneId;
    };
    appendZone("top", z.top);
    appendZone("playback", z.playback);
    appendZone("bottom", z.bottom);
    return out;
}

// Compose the three storage zones plus built-in injection (same口径 as
// TrayIcon::ComposeMenu) so resource preflight sees the menu that would open.
inline std::vector<TrayMenuItem> ComposeTrayMenuSnapshot(
    const std::vector<TrayMenuItem>& top,
    const std::vector<TrayMenuItem>& playback,
    const std::vector<TrayMenuItem>& bottom,
    const TrayMenuConfig& config) {
    return FlattenEffectiveZones(BuildEffectiveTrayZones(top, playback, bottom, config));
}

// Discard any single SVG content > 32 KiB (item icon, segmented option icons
// and per-state icons, recursive into submenu). Oversized singles do not count
// toward the 256 KiB total and do not fail the API (DESIGN 8.5).
inline void StripOversizedSvgInTree(std::vector<TrayMenuItem>& items) {
    for (auto& m : items) {
        menu_limits::StripOneSvgIfOversized(m.iconSvgViewBox, m.iconSvgContent);
        for (auto& s : m.segments) {
            menu_limits::StripOneSvgIfOversized(s.iconSvgViewBox, s.iconSvgContent);
        }
        for (auto& entry : m.states) {
            menu_limits::StripOneSvgIfOversized(entry.second.iconSvgViewBox, entry.second.iconSvgContent);
        }
        if (!m.submenu.empty()) StripOversizedSvgInTree(m.submenu);
    }
}

namespace detail_tray_limits {

inline void AddSvg(long long& total, const std::string& content, menu_limits::CheckResult& breach) {
    if (!breach.ok) return;
    const long long n = static_cast<long long>(content.size());
    if (n <= 0) return;
    total += n;
    if (total > menu_limits::kMaxTotalSvgBytes) {
        breach = menu_limits::CheckResult::Breach("svgTotal", menu_limits::kMaxTotalSvgBytes, total);
    }
}

inline void TallyTrayItem(const TrayMenuItem& item, long long& itemCount, long long& svgTotal,
                          menu_limits::CheckResult& breach) {
    if (!breach.ok) return;
    ++itemCount;
    if (itemCount > menu_limits::kMaxMenuItems) {
        breach = menu_limits::CheckResult::Breach("items", menu_limits::kMaxMenuItems, itemCount);
        return;
    }
    if (item.type == "segmented") {
        const long long segCount = static_cast<long long>(item.segments.size());
        if (segCount > menu_limits::kMaxSegmentOptions) {
            breach = menu_limits::CheckResult::Breach(
                "segments", menu_limits::kMaxSegmentOptions, segCount);
            return;
        }
    }
    AddSvg(svgTotal, item.iconSvgContent, breach);
    if (!breach.ok) return;
    for (const auto& s : item.segments) {
        AddSvg(svgTotal, s.iconSvgContent, breach);
        if (!breach.ok) return;
    }
    for (const auto& entry : item.states) {
        AddSvg(svgTotal, entry.second.iconSvgContent, breach);
        if (!breach.ok) return;
    }
    for (const auto& sub : item.submenu) {
        TallyTrayItem(sub, itemCount, svgTotal, breach);
        if (!breach.ok) return;
    }
}

}  // namespace detail_tray_limits

// Validate a composed tray menu tree + css AFTER StripOversizedSvgInTree.
// Tray ContentSized expand depth (root+1) is NOT a fail here — deeper nodes are
// kept but non-expandable at runtime (DESIGN 8.5).
inline menu_limits::CheckResult ValidateTrayMenuResources(
    const std::vector<TrayMenuItem>& composed, const std::string& css) {
    menu_limits::CheckResult breach = menu_limits::ValidateCssBytes(css);
    if (!breach.ok) return breach;
    long long itemCount = 0;
    long long svgTotal = 0;
    for (const auto& it : composed) {
        detail_tray_limits::TallyTrayItem(it, itemCount, svgTotal, breach);
        if (!breach.ok) return breach;
    }
    return breach;
}

// Mutable three-zone + config storage used by tray preflight. Header-only so
// GoogleTest can drive the same transactional writer TrayIcon/TrayApi use
// without linking TrayIcon.cpp (Win32 / foobar2000).
struct TrayMenuStorage {
    std::vector<TrayMenuItem> zones[3];
    TrayMenuConfig config;
};

// New rows per zone, indexed by TrayMenuPosition; std::nullopt keeps the
// stored zone, an empty vector clears it.
using TrayZoneReplacement = std::array<std::optional<std::vector<TrayMenuItem>>, 3>;
static_assert(std::tuple_size_v<TrayZoneReplacement> == std::extent_v<decltype(TrayMenuStorage::zones)>,
              "one replacement slot per stored zone");

// Strip oversized single SVGs, validate the post-change composed snapshot
// (untouched zones + built-in injection + css), and only then mutate storage.
// On breach the previous zones/config are left untouched (DESIGN 8.5).
inline menu_limits::CheckResult TryReplaceTrayZones(
    TrayMenuStorage& storage,
    TrayZoneReplacement zones,
    const std::optional<TrayMenuConfig>& newConfig) {
    TrayMenuConfig conf = newConfig.has_value() ? *newConfig : storage.config;

    std::vector<TrayMenuItem> preview[3] = {
        storage.zones[0], storage.zones[1], storage.zones[2]
    };
    // zones, preview and storage.zones all hold three zones (static_assert above).
    for (size_t i = 0; i < std::size(preview); ++i) {
        if (!zones[i]) continue;
        StripOversizedSvgInTree(*zones[i]);
        // Shared recursive slider normalization before storage / backends share
        // the same min/max/value/orientation.
        NormalizeSliderMenuItems(*zones[i]);
        preview[i] = std::move(*zones[i]);
    }

    auto composed = ComposeTrayMenuSnapshot(preview[0], preview[1], preview[2], conf);
    auto breach = ValidateTrayMenuResources(composed, conf.css);
    if (!breach.ok) return breach;

    storage.config = conf;
    for (size_t i = 0; i < std::size(preview); ++i) {
        storage.zones[i] = std::move(preview[i]);
    }
    return menu_limits::CheckResult::Ok();
}

// tray.setContextMenu: replace the zone named by the resulting config's
// customPosition and keep the other two.
inline menu_limits::CheckResult TryReplaceContextMenuZone(
    TrayMenuStorage& storage,
    std::vector<TrayMenuItem> items,
    const std::optional<TrayMenuConfig>& newConfig) {
    const TrayMenuConfig& conf = newConfig.has_value() ? *newConfig : storage.config;
    auto target = static_cast<int>(conf.customPosition);
    if (target < 0 || target > 2) target = 0;
    TrayZoneReplacement zones;
    zones[static_cast<size_t>(target)] = std::move(items);
    return TryReplaceTrayZones(storage, std::move(zones), newConfig);
}

inline menu_limits::CheckResult TryAppendMenuItemsToStorage(
    TrayMenuStorage& storage,
    std::vector<TrayMenuItem> items,
    TrayMenuPosition position) {
    StripOversizedSvgInTree(items);
    NormalizeSliderMenuItems(items);

    int zone = static_cast<int>(position);
    if (zone < 0 || zone > 2) zone = 0;

    std::vector<TrayMenuItem> preview[3] = {
        storage.zones[0], storage.zones[1], storage.zones[2]
    };
    preview[zone].insert(preview[zone].end(), items.begin(), items.end());

    auto composed = ComposeTrayMenuSnapshot(preview[0], preview[1], preview[2], storage.config);
    auto breach = ValidateTrayMenuResources(composed, storage.config.css);
    if (!breach.ok) return breach;

    storage.zones[zone].insert(storage.zones[zone].end(), items.begin(), items.end());
    return menu_limits::CheckResult::Ok();
}

// tray.removeMenuItems: drop every row whose id is listed, at any depth, and return how many
// rows went. Submenus are handled before their parent row, so a listed row inside a listed
// submenu is counted as well. A submenu left without rows is degraded to a leaf when the zones
// are composed (NormalizeVisibleMenuItems).
inline int RemoveTrayMenuItemsById(std::vector<TrayMenuItem>& items, const std::vector<std::string>& ids) {
    int removed = 0;
    for (auto& it : items) {
        if (!it.submenu.empty()) removed += RemoveTrayMenuItemsById(it.submenu, ids);
    }
    const size_t erased = std::erase_if(items, [&ids](const TrayMenuItem& it) {
        return std::find(ids.begin(), ids.end(), it.id) != ids.end();
    });
    return removed + static_cast<int>(erased);
}

inline std::vector<TrayMenuItem> FlatZoneItems(const TrayMenuStorage& storage) {
    std::vector<TrayMenuItem> out;
    for (const auto& z : storage.zones) {
        out.insert(out.end(), z.begin(), z.end());
    }
    return out;
}

class TrayIcon {
public:
    static constexpr UINT kCallbackMessage = WM_APP + 0x70;

    static TrayIcon& GetInstance();

    bool Create(HWND hwnd, HICON hIcon, const char* tooltip);
    void Destroy();
    bool IsCreated() const { return m_created; }

    /**
     * Re-register the icon after Explorer (the shell) has restarted.
     * Called by MainWindow when the TaskbarCreated message arrives.
     * No-op if the tray has not been created at least once before.
     */
    void RecreateAfterShellRestart();

    bool SetIcon(HICON hIcon);
    bool SetTooltip(const char* tooltip);

    bool ShowBalloon(const char* title, const char* message, DWORD iconType = NIIF_INFO);

    // Full menu setter. items go into customPosition zone.
    void SetContextMenu(const std::vector<TrayMenuItem>& items);
    void SetContextMenuConfig(const TrayMenuConfig& config) { m_menuConfig = config; }
    const TrayMenuConfig& GetContextMenuConfig() const { return m_menuConfig; }
    const std::vector<TrayMenuItem>& GetZoneItems(TrayMenuPosition position) const;

    // Transactional writers used by tray.setContextMenu / tray.setMenuZones /
    // tray.appendMenuItems: strip oversized single SVGs, validate the
    // post-change composed snapshot (other zones + built-in injection + css),
    // and only then mutate storage. On breach the previous zones/config are
    // left untouched (DESIGN 8.5).
    menu_limits::CheckResult TrySetContextMenu(std::vector<TrayMenuItem> items,
                                               const std::optional<TrayMenuConfig>& config);
    menu_limits::CheckResult TryReplaceMenuZones(TrayZoneReplacement zones,
                                                 const std::optional<TrayMenuConfig>& config);
    menu_limits::CheckResult TryAppendMenuItems(std::vector<TrayMenuItem> items,
                                                TrayMenuPosition position);

    // Incremental menu management.
    void AppendMenuItems(const std::vector<TrayMenuItem>& items, TrayMenuPosition position);
    int  RemoveMenuItems(const std::vector<std::string>& ids);  // returns count removed
    void ClearMenuItems(TrayMenuPosition position);
    void ClearAllMenuItems();
    std::vector<TrayMenuItem> GetMenuItems() const;  // flat list, top->playback->bottom

    // Mutate a single item's checked/enabled state in place (searched across all
    // zones, recursive into submenus). Returns true if the id was found. Native
    // menus are rebuilt from m_zones on each right-click, so the change is
    // reflected on the NEXT open without the frontend re-sending the whole menu
    // via setContextMenu (which is a full-zone replace).
    bool SetMenuItemState(const std::string& id,
                          std::optional<bool> checked,
                          std::optional<bool> enabled);

    void SetMinimizeToTray(bool enabled) { m_minimizeToTray = enabled; }
    void SetCloseToTray(bool enabled) { m_closeToTray = enabled; }
    bool GetMinimizeToTray() const { return m_minimizeToTray; }
    bool GetCloseToTray() const { return m_closeToTray; }
    // gesture: "click", "doubleClick" or "middleClick"; action: a declared
    // tray.setClickAction token already checked by tray_click::IsActionAllowed.
    void SetGestureAction(const std::string& gesture, const std::string& action);

    LRESULT HandleTrayCallback(WPARAM wParam, LPARAM lParam);

    using ClickCallback = std::function<void(int button, int x, int y)>;
    using DoubleClickCallback = std::function<void(int x, int y)>;
    using MenuItemCallback = std::function<void(const std::string& id)>;
    // Fired by rich items (rating / slider) whose value changed without closing
    // the menu. Routed to tray:menuItemClicked with an extra `value` field.
    using MenuItemValueCallback = std::function<void(const std::string& id, int value)>;
    using BeforeMenuCallback = std::function<void(int x, int y)>;
    void SetClickCallback(ClickCallback cb) { m_clickCb = std::move(cb); }
    void SetDoubleClickCallback(DoubleClickCallback cb) { m_doubleClickCb = std::move(cb); }
    void SetMenuItemCallback(MenuItemCallback cb) { m_menuItemCb = std::move(cb); }
    void SetMenuItemValueCallback(MenuItemValueCallback cb) { m_menuItemValueCb = std::move(cb); }
    void SetBeforeMenuCallback(BeforeMenuCallback cb) { m_beforeMenuCb = std::move(cb); }

    UINT GetCallbackMessage() const { return m_callbackMsg; }

private:
    TrayIcon() = default;
    ~TrayIcon() { Destroy(); }
    TrayIcon(const TrayIcon&) = delete;
    TrayIcon& operator=(const TrayIcon&) = delete;

    static LRESULT CALLBACK MessageWindowProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam);
    bool EnsureMessageWindow(HWND ownerHwnd);
    bool RegisterMessageWindowClass();
    void SyncClickTimer();
    void HandleClickTimer(UINT_PTR id);
    void ToggleMainWindowNatively() const;
    void RunGestureAction(const std::string& action);
    void RunDoubleClickAction(int x, int y);
    tray_click::Policy m_clickPolicy;
    tray_click::Timer m_clickTimer;
    // Per-gesture actions (tray.setClickAction tokens); destroy restores these defaults.
    std::string m_clickAction = "event";
    std::string m_doubleClickAction = "followClick";
    std::string m_middleClickAction = "none";

    HWND m_ownerHwnd = nullptr;
    HWND m_hwnd = nullptr;
    bool m_created = false;
    bool m_minimizeToTray = false;
    bool m_closeToTray = false;
    UINT m_callbackMsg = 0;

    // Cached create parameters so RecreateAfterShellRestart can re-register
    // the icon after explorer.exe restart (the Shell drops every NIM_ADD
    // registration when it crashes; TaskbarCreated is broadcast on restart).
    HICON m_cachedIcon = nullptr;
    std::string m_cachedTooltip;

    // Three menu zones: top, playback, bottom.
    std::vector<TrayMenuItem> m_zones[3];
    TrayMenuConfig m_menuConfig;
    // Copy out / write back the zones and config around a transactional writer.
    TrayMenuStorage SnapshotMenuStorage() const;
    void CommitMenuStorage(TrayMenuStorage&& storage);
    // Native-backend command id -> resolved action (public id + trusted origin +
    // built-in). Routing keys off the stored origin, never the id prefix.
    std::map<int, menu_action::ResolvedAction> m_menuIdMap;
    // Native-backend command id -> (resolved action, value) for the degraded
    // rating/slider submenus. Resolved before m_menuIdMap so a value-bearing
    // pick routes through RouteValueChanged instead of RouteResolvedAction.
    std::map<int, std::pair<menu_action::ResolvedAction, int>> m_menuValueMap;

    ClickCallback m_clickCb;
    DoubleClickCallback m_doubleClickCb;
    MenuItemCallback m_menuItemCb;
    MenuItemValueCallback m_menuItemValueCb;
    BeforeMenuCallback m_beforeMenuCb;

    HMENU BuildMenu(const std::vector<TrayMenuItem>& items, int& cmdId);
    // Thin wrappers over the free BuildPlaybackDefaultItems / BuildSystemDefaultItems
    // (TrayIcon.h, header-only + unit-testable). Kept as members so ComposeMenu
    // reads naturally.
    std::vector<TrayMenuItem> BuildPlaybackDefaults() const;
    std::vector<TrayMenuItem> BuildSystemDefaults() const;
    std::vector<TrayMenuItem> ComposeMenu() const;   // 三区组装（native + webview 共用）
    // Route a resolved selection by its trusted origin (never the id prefix):
    // built-in playback/system origins run their fixed command; Origin::User
    // reaches the frontend callback (-> tray:menuItemClicked). Shared sink for
    // native (sync) and, once tokenised, the webview (async) paths.
    void RouteResolvedAction(const menu_action::ResolvedAction& action);
    // Route a rich control's value change (rating, slider, segmented) by its trusted
    // origin: a host-bound control runs natively; every other control reaches the
    // frontend callback.
    void RouteValueChanged(const menu_action::ResolvedAction& action, int value);
    void ShowContextMenu();
};
