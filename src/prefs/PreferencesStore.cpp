#include "pch.h"
#include "prefs/PreferencesStore.h"

#include "prefs/PreferencesFields.h"
#include "prefs/PreferencesPage.h"
#include "prefs/PreferencesTemplateName.h"
#include "settings/SecurityConfig.h"
#include "utils/I18n.h"
#include "webview/HostShortcutRelay.h"
#include "window/TaskbarIntegration.h"
#include "window/TrayIcon.h"

#include <algorithm>
#include <utility>

namespace prefs_store {
namespace {

namespace config = webview_prefs;
namespace overview = prefs_fields::overview;
namespace window = prefs_fields::window;
namespace performance = prefs_fields::performance;
namespace developer = prefs_fields::developer;
using prefs_draft::Snapshot;

// Alt 和 Win 的显示顺序与掩码中的位序不同
unsigned RelayBit(size_t field) {
    switch (field) {
    case window::RelayCtrl: return host_shortcut_relay::kCtrl;
    case window::RelayAlt: return host_shortcut_relay::kAlt;
    case window::RelayWin: return host_shortcut_relay::kWin;
    case window::RelayFKeys: return host_shortcut_relay::kFKeys;
    case window::RelayMedia: return host_shortcut_relay::kMedia;
    case window::RelayBare: return host_shortcut_relay::kBare;
    default: return 0;
    }
}

// 启动时只读取影响重启的设置，避免提前触发开发服务器配置的首次迁移
Snapshot ReadRestartFields(Section section) {
    Snapshot s = prefs_draft::Defaults(Fields(section));
    switch (section) {
    case Section::Overview:
        s.SetInt(overview::Language, prefs_draft::SanitizeEnum(static_cast<int>(i18n::GetLanguageOverride()),
            overview::kLanguageCount, overview::kDefaultLanguage));
        break;
    case Section::Window:
        s.SetBool(window::BackgroundMode, security_config::IsBackgroundModeEnabled());
        s.SetBool(window::TaskbarButtons, config::GetTaskbarButtonsEnabled());
        break;
    case Section::Performance:
        s.SetBool(performance::Preheat, config::GetPreheatEnabled());
        break;
    case Section::Developer:
        // Debug 构建始终启用开发者工具，重启判定仍要比较用户保存的开关
        s.SetBool(developer::DevTools, config::GetDevToolsEnabled());
        s.SetBool(developer::CdpRemote, security_config::IsCdpRemoteEnabled());
        s.SetInt(developer::CdpPort, config::GetCdpPort());
        break;
    }
    return s;
}

const auto& StartupSnapshots() {
    static const auto snapshots = [] {
        std::array<Snapshot, kSections.size()> all;
        for (Section section : kSections) {
            all.at(static_cast<size_t>(section)) = ReadRestartFields(section);
        }
        return all;
    }();
    return snapshots;
}

// 此时宿主已读完配置。initquit::on_init 晚于主窗口创建，页面可能已经开始修改偏好
FB2K_ON_INIT_STAGE([] { StartupSnapshots(); }, init_stages::before_ui_init);

bool WriteOverview(size_t field, const Snapshot& value) {
    switch (field) {
    case overview::Template: {
        // 非法名称会被静默拒绝，读回时不能把空存储值替换成默认模板名
        const auto& name = value.GetString(field);
        config::SetActiveTemplateName(name);
        return prefs_template::EqualsIgnoreCase(config::GetStoredTemplateName(), name);
    }
    case overview::Backdrop: {
        const int effect = value.GetInt(field);
        config::SetBackdropEffect(static_cast<config::BackdropEffect>(effect));
        return static_cast<int>(config::GetBackdropEffect()) == effect;
    }
    case overview::Language: {
        const int language = value.GetInt(field);
        i18n::SetLanguageOverride(static_cast<i18n::LanguageOverride>(language));
        return static_cast<int>(i18n::GetLanguageOverride()) == language;
    }
    default: return false;
    }
}

bool WriteWindow(size_t field, const Snapshot& value) {
    const bool enabled = value.GetBool(field);
    switch (field) {
    case window::RememberPosition:
        config::SetRememberWindowPosition(enabled);
        return config::GetRememberWindowPosition() == enabled;
    case window::BackgroundMode:
        security_config::SetBackgroundModeEnabled(enabled);
        return security_config::IsBackgroundModeEnabled() == enabled;
    case window::RestoreVisibility:
        config::SetStartWithFoobar(enabled);
        return config::GetStartWithFoobar() == enabled;
    case window::MinimizeToTray:
        config::SetMinimizeToTrayPreference(enabled);
        return config::GetMinimizeToTrayPreference() == enabled;
    case window::CloseToTray:
        config::SetCloseToTrayPreference(enabled);
        return config::GetCloseToTrayPreference() == enabled;
    case window::TaskbarButtons:
        config::SetTaskbarButtonsEnabled(enabled);
        return config::GetTaskbarButtonsEnabled() == enabled;
    case window::TaskbarProgress:
        config::SetTaskbarProgressEnabled(enabled);
        return config::GetTaskbarProgressEnabled() == enabled;
    default:
        // 同一次保存可能改动多个快捷键类别，每次只合并当前位
        const unsigned bit = RelayBit(field);
        if (bit == 0) return false;
        const unsigned current = config::GetShortcutRelayCategories();
        config::SetShortcutRelayCategories(enabled ? (current | bit) : (current & ~bit));
        return ((config::GetShortcutRelayCategories() & bit) != 0) == enabled;
    }
}

bool WritePerformance(size_t field, const Snapshot& value) {
    switch (field) {
    case performance::Preheat:
        config::SetPreheatEnabled(value.GetBool(field));
        return config::GetPreheatEnabled() == value.GetBool(field);
    case performance::DeepSuspend:
        security_config::SetDeepSuspendEnabled(value.GetBool(field));
        return security_config::IsDeepSuspendEnabled() == value.GetBool(field);
    case performance::ZoomPercent:
        config::SetDefaultZoomPercent(value.GetInt(field));
        return config::GetDefaultZoomPercent() == value.GetInt(field);
    default: return false;
    }
}

bool WriteDeveloper(size_t field, const Snapshot& value) {
    switch (field) {
    case developer::DevTools:
        security_config::SetDevToolsEnabled(value.GetBool(field));
        return config::GetDevToolsEnabled() == value.GetBool(field);
    case developer::UseDevServer:
        security_config::SetUseDevServer(value.GetBool(field));
        return config::UseDevServer() == value.GetBool(field);
    case developer::DevServerUrl: {
        const auto& url = value.GetString(field);
        security_config::SetDevServerUrl(url.c_str());
        const char* stored = security_config::GetDevServerUrl();
        return stored && url == stored;
    }
    case developer::CdpRemote:
        security_config::SetCdpRemoteEnabled(value.GetBool(field));
        return security_config::IsCdpRemoteEnabled() == value.GetBool(field);
    case developer::CdpPort:
        config::SetCdpPort(value.GetInt(field));
        return config::GetCdpPort() == value.GetInt(field);
    default: return false;
    }
}

}  // namespace

const prefs_draft::FieldTable& Fields(Section section) {
    static const std::array tables{
        overview::Table(&config::TemplateIsUsable), window::Table(), performance::Table(), developer::Table()};
    return tables.at(static_cast<size_t>(section));
}

Snapshot Read(Section section) {
    Snapshot s = ReadRestartFields(section);
    switch (section) {
    case Section::Overview: {
        auto name = config::GetStoredTemplateName();
        if (!name.empty()) s.SetString(overview::Template, std::move(name));
        s.SetInt(overview::Backdrop, prefs_draft::SanitizeEnum(static_cast<int>(config::GetBackdropEffect()),
            overview::kBackdropCount, overview::kDefaultBackdrop));
        break;
    }
    case Section::Window: {
        s.SetBool(window::RememberPosition, config::GetRememberWindowPosition());
        s.SetBool(window::RestoreVisibility, config::GetStartWithFoobar());
        s.SetBool(window::MinimizeToTray, config::GetMinimizeToTrayPreference());
        s.SetBool(window::CloseToTray, config::GetCloseToTrayPreference());
        s.SetBool(window::TaskbarProgress, config::GetTaskbarProgressEnabled());
        const unsigned relay = config::GetShortcutRelayCategories();
        for (size_t field : {window::RelayCtrl, window::RelayAlt, window::RelayWin, window::RelayFKeys,
                             window::RelayMedia, window::RelayBare}) {
            s.SetBool(field, (relay & RelayBit(field)) != 0);
        }
        break;
    }
    case Section::Performance:
        s.SetBool(performance::DeepSuspend, security_config::IsDeepSuspendEnabled());
        s.SetInt(performance::ZoomPercent, config::GetDefaultZoomPercent());
        break;
    case Section::Developer:
        s.SetBool(developer::UseDevServer, config::UseDevServer());
        s.SetString(developer::DevServerUrl, config::GetDevServerUrl());
        break;
    }
    return s;
}

const Snapshot& Startup(Section section) {
    return StartupSnapshots().at(static_cast<size_t>(section));
}

bool WriteField(Section section, size_t field, const Snapshot& value) {
    try {
        switch (section) {
        case Section::Overview: return WriteOverview(field, value);
        case Section::Window: return WriteWindow(field, value);
        case Section::Performance: return WritePerformance(field, value);
        case Section::Developer: return WriteDeveloper(field, value);
        }
    } catch (...) {
        // 配置写入或读回失败时，调用方按实际保存的值更新基线
    }
    return false;
}

void AfterWrite(Section section, std::span<const size_t> written) {
    const auto has = [written](size_t field) {
        return std::find(written.begin(), written.end(), field) != written.end();
    };
    switch (section) {
    case Section::Overview:
        if (has(overview::Template)) config::ReloadFrontendsForTemplateChange();
        if (has(overview::Backdrop)) config::RefreshChromeForBackdropChange();
        break;
    case Section::Window:
        if (has(window::MinimizeToTray)) {
            TrayIcon::GetInstance().SetMinimizeToTray(config::GetMinimizeToTrayPreference());
        }
        if (has(window::CloseToTray)) {
            TrayIcon::GetInstance().SetCloseToTray(config::GetCloseToTrayPreference());
        }
        if (has(window::TaskbarProgress)) TaskbarIntegration::GetInstance().RefreshProgressFromPlayback();
        break;
    case Section::Performance:
        if (has(performance::ZoomPercent)) config::ApplyDefaultZoomToFollowingHosts();
        break;
    case Section::Developer:
        if (has(developer::UseDevServer) || has(developer::DevServerUrl)) {
            config::ReloadFrontendsForDevServerChange();
        }
        break;
    }
}

}  // namespace prefs_store
