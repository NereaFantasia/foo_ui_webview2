#include "pch.h"
#include "window/OnboardingDropSink.h"

#include "api/BridgeCore.h"
#include "core/TemplateInstaller.h"
#include "prefs/PreferencesPage.h"
#include "window/MainWindow.h"

#include <filesystem>
#include <thread>

using template_install::CodeOf;
using template_install::InstallError;

bool OnboardingDropSink::Active() const {
    return window_.GetFrontendOrigin().kind == WebViewPanel::FrontendOrigin::Kind::BuiltInPage;
}

// 拖放接管后页面收不到 DOM 拖放事件，悬停态只能由宿主通知。
// 安装进行中时不发，以免覆盖 installing 状态
void OnboardingDropSink::OnEnter() {
    if (!busy_) EmitState("hover");
}

void OnboardingDropSink::OnLeave() {
    if (!busy_) EmitState("idle");
}

void OnboardingDropSink::Take(std::vector<std::wstring> paths) {
    if (busy_) return;
    if (paths.size() != 1) {
        EmitState("failed", "code", CodeOf(InstallError::MultipleItems));
        return;
    }
    // 不在这里访问拖入的路径：来源可能是失效的网络共享，会卡住 OLE 回调。
    // 模板根目录要在主线程解析，GetWebResourcesBaseDir 建目录失败时抛异常
    std::wstring baseDir;
    try {
        baseDir = webview_prefs::GetWebResourcesBaseDir();
    } catch (...) {
        EmitState("failed", "code", CodeOf(InstallError::IoFailed));
        return;
    }

    busy_ = true;
    EmitState("installing");
    try {
        std::thread([weak = weak_from_this(), source = std::filesystem::path(std::move(paths.front())),
                     base = std::filesystem::path(std::move(baseDir))] {
            std::string code;
            std::string name;
            try {
                const auto result = template_install::Install(source, base);
                if (result.error) {
                    code = CodeOf(*result.error);
                } else {
                    name = result.name;
                }
            } catch (...) {
                code = CodeOf(InstallError::IoFailed);
            }
            try {
                fb2k::inMainThread([weak, code = std::move(code), name = std::move(name)] {
                    try {
                        if (const auto self = weak.lock()) self->Finish(code, name);
                    } catch (...) {
                    }
                });
            } catch (...) {
            }
        }).detach();
    } catch (...) {
        busy_ = false;
        EmitState("failed", "code", CodeOf(InstallError::IoFailed));
    }
}

void OnboardingDropSink::EmitState(const char* state, const char* key, const std::string& value) const {
    BridgeCore* bridge = window_.GetBridge();
    if (!bridge) return;
    nlohmann::json payload{{"state", state}};
    if (key) payload[key] = value;
    bridge->EmitEvent("onboarding:__state", payload);
}

void OnboardingDropSink::Finish(const std::string& errorCode, const std::string& name) {
    busy_ = false;
    if (!errorCode.empty()) {
        EmitState("failed", "code", errorCode);
        return;
    }
    // 写入失败时目录留在磁盘上，页面提示到首选项里选用
    webview_prefs::SetActiveTemplateName(name);
    if (webview_prefs::GetActiveTemplateName() != pfc::stringcvt::string_wide_from_utf8(name.c_str()).get_ptr()) {
        EmitState("failed", "code", CodeOf(InstallError::ActivateFailed));
        return;
    }
    EmitState("done", "name", name);
    webview_prefs::ReloadFrontendsAfterTemplateInstall();
}
