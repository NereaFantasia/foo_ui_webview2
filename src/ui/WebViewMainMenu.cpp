// ============================================
// WebViewMainMenu.cpp - View 菜单下的「WebView2 UI」分组：显示/隐藏窗口、切换模板、安装主题、切换界面模块、解锁播放列表
// ============================================

#include "pch.h"
#include "api/PlaylistLock.h"
#include "ui/BackgroundService.h"
#include "ui/MessageDialog.h"
#include "ui/UiModuleSwitch.h"
#include "ui/UserInterface.h"
#include "window/MainWindow.h"
#include "prefs/PreferencesPage.h"
#include "prefs/PreferencesTemplateName.h"
#include "prefs/ThemeInstallPrompt.h"
#include "core/WebViewContext.h"
#include "utils/GuidUtils.h"
#include "utils/I18n.h"
#include <commctrl.h>

// ============================================
// Main menu command to toggle background window
// ============================================
static const GUID guid_mainmenu_group_webview =
    { 0xc8d9e0f1, 0x2a3b, 0x4c5d, { 0x6e, 0x7f, 0x80, 0x91, 0xa2, 0xb3, 0xc4, 0xd5 } };

static const GUID guid_cmd_toggle_window =
    { 0xc8d9e0f2, 0x2a3b, 0x4c5d, { 0x6e, 0x7f, 0x80, 0x91, 0xa2, 0xb3, 0xc4, 0xd6 } };

static const GUID guid_cmd_templates =
    { 0x0f0f9298, 0x4d61, 0x4ac7, { 0x9f, 0xec, 0x46, 0xa7, 0x2f, 0xb2, 0xac, 0x2e } };

static const GUID guid_cmd_install_theme =
    { 0x24ea102e, 0x600e, 0x46a3, { 0x90, 0x21, 0x20, 0x99, 0x53, 0x56, 0x98, 0xec } };

static const GUID guid_cmd_ui_modules =
    { 0xb9253d08, 0xa914, 0x4ed5, { 0x91, 0x84, 0x9a, 0xd5, 0x7d, 0xc8, 0x19, 0xa4 } };

static const GUID guid_cmd_unlock_playlists =
    { 0x5c453033, 0x3218, 0x4587, { 0xa4, 0x8d, 0x1a, 0x92, 0x87, 0x25, 0x90, 0x54 } };

static mainmenu_group_popup_factory g_mainmenu_group(
    guid_mainmenu_group_webview,
    mainmenu_groups::view,
    mainmenu_commands::sort_priority_dontcare,
    "WebView2 UI"
);

namespace {

enum CommandIndex : t_uint32 { kToggleWindow, kTemplates, kInstallTheme, kUiModules, kUnlockPlaylists, kCommandCount };

// 动态子菜单里的单选项
class ChoiceNode : public mainmenu_node_command {
public:
    ChoiceNode(std::string label, const GUID& guid, bool selected)
        : label_(std::move(label)), guid_(guid), selected_(selected) {}

    void get_display(pfc::string_base& text, t_uint32& flags) override {
        text = label_.c_str();
        flags = selected_ ? mainmenu_commands::flag_radiochecked : 0;
    }
    GUID get_guid() override { return guid_; }

protected:
    std::string label_;
    GUID guid_;
    bool selected_;
};

// 没有可选项时整组灰显
class ChoiceGroup : public mainmenu_node_group {
public:
    ChoiceGroup(std::string label, std::vector<mainmenu_node::ptr> children)
        : label_(std::move(label)), children_(std::move(children)) {}

    void get_display(pfc::string_base& text, t_uint32& flags) override {
        text = label_.c_str();
        flags = children_.empty() ? mainmenu_commands::flag_disabled : 0;
    }
    t_size get_children_count() override { return children_.size(); }
    mainmenu_node::ptr get_child(t_size index) override { return children_.at(index); }

private:
    std::string label_;
    std::vector<mainmenu_node::ptr> children_;
};

// 子命令 GUID 由模板名导出，同一模板的快捷键绑定跨重启保持有效
GUID TemplateCommandGuid(const std::string& name) {
    const std::string key = "foo_ui_webview2.template:" + name;
    return hasher_md5::get()->process_single_string(key.c_str()).asGUID();
}

class TemplateChoice : public ChoiceNode {
public:
    using ChoiceNode::ChoiceNode;
    void execute(service_ptr_t<service_base>) override { webview_prefs::SwitchActiveTemplate(label_); }
};

mainmenu_node::ptr BuildTemplateMenu() {
    const std::string active =
        pfc::stringcvt::string_utf8_from_wide(webview_prefs::GetActiveTemplateName().c_str()).get_ptr();
    std::vector<mainmenu_node::ptr> items;
    for (const std::string& name : webview_prefs::GetTemplateList()) {
        if (!webview_prefs::TemplateIsUsable(name)) continue;
        items.emplace_back(fb2k::service_new<TemplateChoice>(name, TemplateCommandGuid(name), prefs_template::EqualsIgnoreCase(name, active)));
    }
    return fb2k::service_new<ChoiceGroup>(TRU("Template", "模板"), std::move(items));
}

// 启用新主题会换掉正在使用的界面，由用户决定是否立即切换
void InstallTheme() {
    webview_prefs::PromptInstallTheme(
        core_api::get_main_window(), template_install::SourceKind::Zip, [](const std::string& name) {
            std::wstring question = TR("The theme is installed. Use \"", "主题已安装。是否立即启用“");
            question += pfc::stringcvt::string_wide_from_utf8(name.c_str()).get_ptr();
            question += TR("\" now?", "”？");
            message_dialog::Options confirmation;
            confirmation.owner = core_api::get_main_window();
            confirmation.instruction = question;
            confirmation.content = TR("Themes can run programs and read or write local files. Use themes only from "
                                      "sources you trust.",
                                      "主题可以运行程序、读写本机文件，请只启用来源可信的主题。");
            confirmation.buttons = {{IDYES, TR("Use Now", "立即启用")}, {IDCANCEL, TR("Later", "稍后")}};
            confirmation.defaultButton = IDYES;
            if (message_dialog::Show(confirmation) == IDYES) webview_prefs::SwitchActiveTemplate(name);
        });
}

// 切换会重启 foobar2000，先请用户确认
void ConfirmAndSwitchModule(const GUID& guid, const std::string& name) {
    std::wstring question = TR("Switch to \"", "切换到“");
    question += pfc::stringcvt::string_wide_from_utf8(name.c_str()).get_ptr();
    question += TR("\"?", "”？");
    message_dialog::Options confirmation;
    confirmation.owner = core_api::get_main_window();
    confirmation.instruction = question;
    confirmation.content = TR("foobar2000 restarts to load the new user interface module.",
                              "foobar2000 会重启以加载新的界面模块。");
    confirmation.buttons = {{IDYES, TR("Restart", "重启")}, {IDCANCEL, TR("Cancel", "取消")}};
    confirmation.defaultButton = IDYES;
    if (message_dialog::Show(confirmation) != IDYES) {
        return;
    }
    if (ui_module::SwitchModule(guid) == ui_module::SwitchResult::RestartFailed) {
        message_dialog::Notify(core_api::get_main_window(),
                               TR("foobar2000 did not restart. The new user interface module loads the next time "
                                  "foobar2000 starts.",
                                  "foobar2000 没有重启。下次启动 foobar2000 时加载新的界面模块。"),
                               message_dialog::Icon::Warning);
    }
}

class ModuleChoice : public ChoiceNode {
public:
    using ChoiceNode::ChoiceNode;
    void execute(service_ptr_t<service_base>) override {
        if (!selected_) ConfirmAndSwitchModule(guid_, label_);
    }
};

// 读不到核心的界面模块设置时没有可选项，整组灰显
mainmenu_node::ptr BuildModuleMenu() {
    std::vector<mainmenu_node::ptr> items;
    if (const auto selected = ui_module::SelectedModule()) {
        for (const auto& module : ui_module::ListModules()) {
            items.emplace_back(fb2k::service_new<ModuleChoice>(module.name, module.guid, module.guid == *selected));
        }
    }
    return fb2k::service_new<ChoiceGroup>(TRU("User interface module", "界面模块"), std::move(items));
}

class UnlockChoice : public ChoiceNode {
public:
    UnlockChoice(std::string label, const GUID& guid, const GUID& playlist)
        : ChoiceNode(std::move(label), guid, false), playlist_(playlist) {}
    void execute(service_ptr_t<service_base>) override {
        const size_t index = playlist_manager_v5::get()->find_playlist_by_guid(playlist_);
        if (index != pfc::infinite_size) page_lock::Unlock(index);
    }

private:
    GUID playlist_;
};

// 列出带页面锁的播放列表，没有时整组灰显
mainmenu_node::ptr BuildUnlockMenu() {
    auto manager = playlist_manager_v5::get();
    std::vector<mainmenu_node::ptr> items;
    for (size_t i = 0; i < manager->get_playlist_count(); ++i) {
        if (!page_lock::Owns(i)) continue;
        pfc::string8 name;
        manager->playlist_get_name(i, name);
        const GUID playlist = manager->playlist_get_guid(i);
        const std::string key = "foo_ui_webview2.unlock:" + GuidUtils::GuidToString(playlist);
        const GUID guid = hasher_md5::get()->process_single_string(key.c_str()).asGUID();
        items.emplace_back(fb2k::service_new<UnlockChoice>(name.c_str(), guid, playlist));
    }
    return fb2k::service_new<ChoiceGroup>(TRU("Unlock Playlist", "解锁播放列表"), std::move(items));
}

}  // namespace

class MainMenuCommands : public mainmenu_commands_v2 {
public:
    t_uint32 get_command_count() override {
        return kCommandCount;
    }

    GUID get_command(t_uint32 index) override {
        switch (index) {
            case kToggleWindow: return guid_cmd_toggle_window;
            case kTemplates: return guid_cmd_templates;
            case kInstallTheme: return guid_cmd_install_theme;
            case kUiModules: return guid_cmd_ui_modules;
            case kUnlockPlaylists: return guid_cmd_unlock_playlists;
            default: return pfc::guid_null;
        }
    }

    void get_name(t_uint32 index, pfc::string_base& out) override {
        switch (index) {
            case kToggleWindow: out = TRU("Show/Hide Window", "显示/隐藏窗口"); break;
            case kTemplates: out = TRU("Template", "模板"); break;
            case kInstallTheme: out = TRU("Install Theme...", "安装主题..."); break;
            case kUiModules: out = TRU("User interface module", "界面模块"); break;
            case kUnlockPlaylists: out = TRU("Unlock Playlist", "解锁播放列表"); break;
            default: break;
        }
    }

    bool get_description(t_uint32 index, pfc::string_base& out) override {
        switch (index) {
            case kToggleWindow:
                out = TRU("Toggle visibility of WebView2 UI window", "切换 WebView2 UI 窗口的可见性");
                return true;
            case kTemplates:
                out = TRU("Switches the global template", "切换全局模板");
                return true;
            case kInstallTheme:
                out = TRU("Installs a theme from a .zip file", "从 .zip 文件安装主题");
                return true;
            case kUiModules:
                out = TRU("Switches the user interface module and restarts foobar2000",
                          "切换界面模块并重启 foobar2000");
                return true;
            case kUnlockPlaylists:
                out = TRU("Removes the lock a page placed on a playlist", "解除页面给播放列表加的锁");
                return true;
            default:
                return false;
        }
    }

    GUID get_parent() override {
        return guid_mainmenu_group_webview;
    }

    bool is_command_dynamic(t_uint32 index) override {
        return index == kTemplates || index == kUiModules || index == kUnlockPlaylists;
    }

    mainmenu_node::ptr dynamic_instantiate(t_uint32 index) override {
        switch (index) {
            case kTemplates: return BuildTemplateMenu();
            case kUiModules: return BuildModuleMenu();
            default: return BuildUnlockMenu();
        }
    }

    void execute(t_uint32 index, service_ptr_t<service_base> callback) override {
        switch (index) {
            case kToggleWindow:
                // Check if WebView2 UI is active as main interface
                if (WebViewUI::GetInstance()) {
                    WebViewUI::GetInstance()->activate();
                } else if (background_service::HasBackgroundWindow()) {
                    background_service::ToggleWindow();
                } else if (WebViewContext::GetInstance().GetInstanceCount() > 0) {
                    // 面板模式 - 没有独立窗口可切换
                    if (background_service::IsBackgroundModeEnabled()) {
                        // 后台模式已启用但窗口尚未创建，重新初始化
                        background_service::Initialize();
                        if (background_service::HasBackgroundWindow()) {
                            background_service::ShowWindow();
                        } else {
                            // 初始化失败，打开偏好设置页
                            ui_control::get()->show_preferences(webview_prefs::GetPreferencesPageGuid());
                        }
                    } else {
                        // 后台模式未启用，直接打开偏好设置页
                        ui_control::get()->show_preferences(webview_prefs::GetPreferencesPageGuid());
                    }
                } else {
                    // 无窗口也无面板，打开偏好设置页
                    ui_control::get()->show_preferences(webview_prefs::GetPreferencesPageGuid());
                }
                break;
            case kInstallTheme:
                InstallTheme();
                break;
            default: break;
        }
    }

    bool get_display(t_uint32 index, pfc::string_base& text, t_uint32& flags) override {
        flags = 0;

        if (index == kToggleWindow) {
            if (WebViewUI::GetInstance()) {
                // 独立 UI 模式
                text = TRU("Show/Hide Window", "显示/隐藏窗口");
                if (WebViewUI::GetInstance()->is_visible()) flags |= flag_checked;
            } else if (background_service::HasBackgroundWindow()) {
                // 后台窗口模式
                text = TRU("Show/Hide Window", "显示/隐藏窗口");
                HWND hwnd = background_service::GetBackgroundWindow()->GetHwnd();
                if (hwnd && IsWindowVisible(hwnd)) flags |= flag_checked;
            } else {
                // 面板模式或无实例 - 显示为偏好设置入口
                text = TRU("Preferences...", "偏好设置...");
            }
        } else {
            get_name(index, text);
        }

        return true;
    }
};

static mainmenu_commands_factory_t<MainMenuCommands> g_mainmenu_commands_factory;
