#pragma once

#include "api/generated/PrefsSchema.h"
#include "prefs/PreferencesStore.h"
#include "prefs/PreferencesWire.h"

#include <algorithm>
#include <array>
#include <optional>
#include <string>
#include <utility>
#include <vector>

namespace prefs_access {

using prefs_store::Section;
using prefs_draft::Snapshot;
namespace overview = prefs_fields::overview;
namespace window = prefs_fields::window;
namespace performance = prefs_fields::performance;
namespace pf = api::prefs;

struct Page {
    Section section;
    const prefs_draft::FieldTable& fields;
    const Snapshot& startup;
    Snapshot saved;
    std::vector<size_t> written{};

    bool Has(size_t field) const {
        return std::find(written.begin(), written.end(), field) != written.end();
    }
};

struct Pages {
    Page overview;
    Page window;
    Page performance;

    std::array<Page*, 3> All() { return {&overview, &window, &performance}; }
};

// 三个生成类型共用同一份字段映射。模板和开发者页不参与读写或通知
template <class Values, class Visit>
void VisitSwitches(Pages& pages, Values& values, Visit visit) {
    visit(pages.window, window::RememberPosition, values.rememberPosition);
    visit(pages.window, window::BackgroundMode, values.backgroundMode);
    visit(pages.window, window::RestoreVisibility, values.restoreVisibility);
    visit(pages.window, window::MinimizeToTray, values.minimizeToTray);
    visit(pages.window, window::CloseToTray, values.closeToTray);
    visit(pages.window, window::TaskbarButtons, values.taskbarButtons);
    visit(pages.window, window::TaskbarProgress, values.taskbarProgress);
    visit(pages.window, window::RelayCtrl, values.relayCtrl);
    visit(pages.window, window::RelayAlt, values.relayAlt);
    visit(pages.window, window::RelayWin, values.relayWin);
    visit(pages.window, window::RelayFKeys, values.relayFKeys);
    visit(pages.window, window::RelayMedia, values.relayMedia);
    visit(pages.window, window::RelayBare, values.relayBare);
    visit(pages.performance, performance::Preheat, values.preheat);
    visit(pages.performance, performance::DeepSuspend, values.deepSuspend);
}

template <class Values, class Include>
void ReadValues(Pages& pages, Values& values, Include include) {
    if (include(pages.overview, overview::Backdrop)) {
        values.backdrop = prefs_wire::BackdropName(pages.overview.saved.GetInt(overview::Backdrop));
    }
    if (include(pages.overview, overview::Language)) {
        values.language = prefs_wire::LanguageName(pages.overview.saved.GetInt(overview::Language));
    }
    VisitSwitches(pages, values, [&](const Page& page, size_t field, auto& value) {
        if (include(page, field)) value = page.saved.GetBool(field);
    });
    if (include(pages.performance, performance::ZoomPercent)) {
        values.zoomPercent = pages.performance.saved.GetInt(performance::ZoomPercent);
    }
}

inline std::vector<std::string> RestartRequired(Pages& pages) {
    std::vector<std::string> keys;
    for (const Page* page : pages.All()) {
        for (size_t i = 0; i < page->fields.size(); ++i) {
            const auto& field = page->fields[i];
            if (field.affectsRestart && page->saved.at(i) != page->startup.at(i)) keys.push_back(field.key);
        }
    }
    return keys;
}

inline pf::GetResult Get(Pages& pages) {
    pf::GetResult result;
    ReadValues(pages, result.values, [](const Page&, size_t) { return true; });
    result.restartRequired = RestartRequired(pages);
    return result;
}

template <class Notify>
pf::SetResult Publish(Pages& pages, Notify notify) {
    pf::SetResult result;
    result.restartRequired = RestartRequired(pages);
    pf::ChangedPayload event;
    ReadValues(pages, event.changes, [&](const Page& page, size_t field) {
        if (!page.Has(field)) return false;
        result.changed.push_back(page.fields.at(field).key);
        return true;
    });
    if (!result.changed.empty()) {
        event.restartRequired = result.restartRequired;
        notify(event);
    }
    return result;
}

// 只校验传入的值。总览页的活动模板即使已失效，也不妨碍保存其他设置
inline std::optional<api::Failure> ApplyParams(Pages& draft, const pf::SetParams& params) {
    if (params.backdrop) {
        const auto index = prefs_wire::BackdropIndex(*params.backdrop);
        if (!index) return api::Fail("Unknown backdrop", ApiErrorCode::INVALID_PARAMS);
        draft.overview.saved.SetInt(overview::Backdrop, *index);
    }
    if (params.language) {
        const auto index = prefs_wire::LanguageIndex(*params.language);
        if (!index) return api::Fail("Unknown language", ApiErrorCode::INVALID_PARAMS);
        draft.overview.saved.SetInt(overview::Language, *index);
    }
    if (params.zoomPercent) {
        const auto percent = *params.zoomPercent;
        if (!std::in_range<int>(percent) || !prefs_zoom::IsValidPercent(static_cast<int>(percent))) {
            return api::Fail("zoomPercent must be from 50 to 200 in steps of 25", ApiErrorCode::INVALID_PARAMS);
        }
        draft.performance.saved.SetInt(performance::ZoomPercent, static_cast<int>(percent));
    }
    VisitSwitches(draft, params, [](Page& page, size_t field, const std::optional<bool>& value) {
        if (value) page.saved.SetBool(field, *value);
    });
    return std::nullopt;
}

template <class Write, class Refresh, class Notify>
api::Result<pf::SetResult> Set(Pages& pages, const pf::SetParams& params, Write write, Refresh refresh, Notify notify) {
    auto draft = pages;
    if (auto failure = ApplyParams(draft, params)) return std::move(*failure);

    // WriteField 逐项读回核对。写入中断后仍要刷新已保存的项，各页合并通知一次
    const auto targets = draft.All();
    const auto current = pages.All();
    for (Page* page : current) page->written.clear();
    std::string failed;
    for (size_t i = 0; i < current.size(); ++i) {
        Page& page = *current[i];
        const auto& target = targets[i]->saved;
        for (size_t field : prefs_draft::Diff(page.saved, target)) {
            if (!write(page.section, field, target)) {
                failed = page.fields.at(field).key;
                break;
            }
            page.written.push_back(field);
            page.saved.at(field) = target.at(field);
        }
        if (!failed.empty()) break;
    }
    for (const Page* page : current) {
        if (!page->written.empty()) refresh(page->section, page->written);
    }
    auto result = Publish(pages, notify);
    if (!failed.empty()) {
        return api::Fail("Failed to save preference: " + failed, ApiErrorCode::OPERATION_FAILED,
                         {{"details", {{"key", failed}, {"written", result.changed}}}});
    }
    return result;
}

}  // namespace prefs_access
