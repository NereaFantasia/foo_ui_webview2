// WebviewApi.cpp - webview.* API, plus the onboarding page's private onboarding.__install and __installDefault
//
// Shapes are declared in src/api/schema/webview.ts; the parameter and result
// structs come from the generated WebviewSchema.h.

#include "pch.h"
#include "api/WebviewApi.h"
#include "api/BridgeCore.h"
#include "api/CallerContext.h"
#include "api/ErrorEnvelope.h"
#include "api/TypedApi.h"
#include "api/generated/WebviewSchema.h"
#include "core/HttpFetchRules.h"
#include "core/WebViewContext.h"
#include "core/WebViewPanel.h"
#include "prefs/PreferencesPage.h"
#include "ui/BackgroundService.h"
#include "ui/UserInterface.h"
#include "window/MainWindow.h"
#include "window/OnboardingDropSink.h"
#include "window/PopupWindow.h"
#include "window/WindowManager.h"

namespace {

namespace wv = api::webview;
using Origin = WebViewPanel::FrontendOrigin;
using frontend_directory_policy::Source;

std::string ToUtf8(const std::wstring& text) {
    return pfc::stringcvt::string_utf8_from_wide(text.c_str()).get_ptr();
}

// 调用方自己的实例。DUI/CUI 面板以自己的 HWND 带面板指针登记在 WebViewContext；
// 主窗口、后台窗口与弹出窗口登记时不带面板指针，按顶级窗口逐个比对。
WebViewPanel* FindCallerInstance(const CallerContext& caller) {
    if (!caller.callerHwnd || !IsWindow(caller.callerHwnd)) return nullptr;
    if (WebViewPanel* panel = WebViewContext::GetInstance().GetPanelByHwnd(caller.callerHwnd)) return panel;

    const HWND topLevel = ::GetAncestor(caller.callerHwnd, GA_ROOT);
    if (auto* ui = WebViewUI::GetInstance()) {
        if (MainWindow* main = ui->GetMainWindow(); main && main->GetHwnd() == topLevel) return main;
    }
    if (MainWindow* background = background_service::GetBackgroundWindow();
        background && background->GetHwnd() == topLevel) {
        return background;
    }
    auto& manager = WindowManager::GetInstance();
    for (const std::string& id : manager.GetAllWindowIds()) {
        if (PopupWindow* popup = manager.GetPopup(id); popup && popup->GetHwnd() == topLevel) return popup;
    }
    return nullptr;
}

const char* DirectorySourceName(Source source) {
    switch (source) {
    case Source::PanelTemplate: return "panelTemplate";
    case Source::ActiveTemplate: return "activeTemplate";
    case Source::Bundled: return "componentDirectory";
    case Source::DefaultTemplate: return "defaultTemplate";
    default: return nullptr;
    }
}

api::Result<wv::GetSourceResult> WebviewGetSource(const wv::GetSourceParams&, const CallerContext& caller) {
    const WebViewPanel* instance = FindCallerInstance(caller);
    if (!instance) return api::Fail("Caller WebView not found", ApiErrorCode::NOT_FOUND);

    const Origin& origin = instance->GetFrontendOrigin();
    wv::GetSourceResult result;
    switch (origin.kind) {
    case Origin::Kind::DevServer:
        result.source = "devServer";
        result.url = ToUtf8(origin.url);
        break;
    case Origin::Kind::Url:
        result.source = "url";
        result.url = ToUtf8(origin.url);
        break;
    case Origin::Kind::Directory: {
        const char* name = DirectorySourceName(origin.directorySource);
        if (!name) return api::Fail("No page has been loaded into this WebView", ApiErrorCode::NOT_FOUND);
        result.source = name;
        result.directory = ToUtf8(origin.directory);
        if (!origin.templateName.empty()) result.templateName = origin.templateName;
        break;
    }
    case Origin::Kind::BuiltInPage:
        result.source = "builtInPage";
        break;
    default:
        return api::Fail("No page has been loaded into this WebView", ApiErrorCode::NOT_FOUND);
    }

    result.activeTemplateName = ToUtf8(webview_prefs::GetActiveTemplateName());
    try {
        result.templatesDirectory = ToUtf8(webview_prefs::GetWebResourcesBaseDir());
    } catch (const std::exception&) {
        // 建 webview-ui 目录失败时 filesystem 会抛异常；来源本身已经确定，照常报告
        result.templatesDirectory.clear();
    }
    return result;
}

api::Result<wv::GetTemplatesResult> WebviewGetTemplates(const wv::GetTemplatesParams&) {
    wv::GetTemplatesResult result;
    for (std::string& name : webview_prefs::GetTemplateList()) {
        if (webview_prefs::TemplateIsUsable(name)) result.templates.push_back(std::move(name));
    }
    result.activeTemplateName = ToUtf8(webview_prefs::GetActiveTemplateName());
    return result;
}

api::Result<void> WebviewSetTemplate(const wv::SetTemplateParams& p) {
    if (!webview_prefs::SwitchActiveTemplate(p.name)) {
        return api::Fail("No template folder with this name holds a non-empty index.html", ApiErrorCode::NOT_FOUND);
    }
    return api::Ok();
}

// 调用方是正在显示内置引导页的主窗口或后台窗口时返回该窗口，否则返回 nullptr。
// 引导页的私有方法只受理这两种窗口
MainWindow* OnboardingCaller(const json& params) {
    const WebViewPanel* caller = FindCallerInstance(CallerContext::FromParams(params));
    MainWindow* window = nullptr;
    if (auto* ui = WebViewUI::GetInstance(); ui && caller && ui->GetMainWindow() == caller) window = ui->GetMainWindow();
    if (MainWindow* background = background_service::GetBackgroundWindow(); background && background == caller) {
        window = background;
    }
    return window && window->GetOnboardingSink().Active() ? window : nullptr;
}

json OnboardingRejected() {
    return ApiEnvelope::MakeError("Only the built-in onboarding page can install themes", ApiErrorCode::NOT_SUPPORTED);
}

// onboarding.__install {path}：引导页把系统对话框选中的路径交给安装流水线。
// 受理后立即返回，结果经 onboarding:__state 通知
json OnboardingInstall(const json& params) {
    const auto path = params.find("path");
    if (path == params.end() || !path->is_string() || path->get_ref<const std::string&>().empty()) {
        return ApiEnvelope::MakeError("path must be a non-empty string", ApiErrorCode::INVALID_PARAMS);
    }
    MainWindow* window = OnboardingCaller(params);
    if (!window) return OnboardingRejected();
    const std::string& utf8 = path->get_ref<const std::string&>();
    window->GetOnboardingSink().Take({pfc::stringcvt::string_wide_from_utf8(utf8.c_str()).get_ptr()});
    return {{"success", true}};
}

// onboarding.__installDefault：下载、核对并安装与本插件兼容的最新默认主题。
// 受理后立即返回，结果经 onboarding:__state 通知
json OnboardingInstallDefault(const json& params) {
    MainWindow* window = OnboardingCaller(params);
    if (!window) return OnboardingRejected();
    window->GetOnboardingSink().TakeDefaultTheme();
    return {{"success", true}};
}

}  // namespace

std::optional<std::string> ResolveCallerScope(const CallerContext& caller) {
    const WebViewPanel* instance = FindCallerInstance(caller);
    if (!instance || caller.origin.empty()) return std::nullopt;
    const Origin& origin = instance->GetFrontendOrigin();
    switch (origin.kind) {
    case Origin::Kind::Directory:
        if (origin.templateName.empty() ||
            caller.origin != http_fetch::Origin("https://" + ToUtf8(WebViewPanel::GetVirtualHostName()))) {
            return std::nullopt;
        }
        return "template:" + origin.templateName;
    case Origin::Kind::DevServer:
    case Origin::Kind::Url:
        if (caller.origin != http_fetch::Origin(ToUtf8(origin.url))) return std::nullopt;
        return caller.origin;
    default:
        return std::nullopt;
    }
}

void RegisterWebviewApi() {
    api::RegisterApi("webview.getSource", WebviewGetSource);
    api::RegisterApi("webview.getTemplates", WebviewGetTemplates);
    api::RegisterApi("webview.setTemplate", WebviewSetTemplate);

    BridgeCore::GetInstance().RegisterUndeclaredApi("onboarding.__install", OnboardingInstall);
    BridgeCore::GetInstance().RegisterUndeclaredApi("onboarding.__installDefault", OnboardingInstallDefault);
}
