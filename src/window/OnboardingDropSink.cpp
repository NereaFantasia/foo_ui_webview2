#include "pch.h"
#include "window/OnboardingDropSink.h"

#include "api/BridgeCore.h"
#include "core/DefaultThemeSource.h"
#include "core/HttpFetch.h"
#include "core/TemplateInstaller.h"
#include "prefs/PreferencesPage.h"
#include "prefs/PreferencesTemplateName.h"
#include "utils/GuidUtils.h"
#include "version.h"
#include "window/MainWindow.h"

#include <filesystem>
#include <fstream>
#include <thread>

using template_install::CodeOf;
using template_install::InstallError;

namespace {

namespace fs = std::filesystem;

http_fetch::MemoryResponse FetchHttps(const std::string& url, std::uint64_t maxBytes) {
    http_fetch::Request request;
    request.url = url;
    // CNB 的附件地址会重定向到对象存储，所以跟随任何主机的重定向，只拒绝从 HTTPS 降到 HTTP。
    // 内容是否可信由签名与哈希决定
    request.allowHttpsToHttp = false;
    request.autoLogonToIntranet = false;
    request.connectTimeout = std::chrono::seconds(30);
    request.idleTimeout = std::chrono::seconds(30);
    request.maxBytes = maxBytes;
    return http_fetch::FetchToMemory(request);
}

// 安装包的临时目录，析构时连同其中的文件一起删除
struct TempDir {
    fs::path path;
    ~TempDir() {
        std::error_code ec;
        if (!path.empty()) fs::remove_all(path, ec);
    }
};

}  // namespace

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
        EmitState("failed", {{"code", CodeOf(InstallError::MultipleItems)}});
        return;
    }
    // 不在这里访问拖入的路径：来源可能是失效的网络共享，会卡住 OLE 回调。
    // 模板根目录要在主线程解析，GetWebResourcesBaseDir 建目录失败时抛异常
    std::wstring baseDir;
    try {
        baseDir = webview_prefs::GetWebResourcesBaseDir();
    } catch (...) {
        EmitState("failed", {{"code", CodeOf(InstallError::IoFailed)}});
        return;
    }

    busy_ = true;
    EmitState("installing");
    try {
        std::thread([weak = weak_from_this(), source = fs::path(std::move(paths.front())),
                     base = fs::path(std::move(baseDir))] {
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
        EmitState("failed", {{"code", CodeOf(InstallError::IoFailed)}});
    }
}

void OnboardingDropSink::TakeDefaultTheme() {
    if (busy_) return;
    fromDefault_ = true;
    std::wstring baseDir;
    try {
        baseDir = webview_prefs::GetWebResourcesBaseDir();
    } catch (...) {
        EmitState("failed", {{"code", CodeOf(InstallError::IoFailed)}});
        fromDefault_ = false;
        return;
    }

    busy_ = true;
    EmitState("downloading");
    try {
        std::thread([weak = weak_from_this(), base = std::move(baseDir)] {
            std::pair<std::string, std::string> result;
            try {
                result = DownloadDefaultTheme(weak, base);
            } catch (...) {
                result = {CodeOf(InstallError::IoFailed), {}};
            }
            try {
                fb2k::inMainThread([weak, result = std::move(result)] {
                    try {
                        if (const auto self = weak.lock()) self->Finish(result.first, result.second);
                    } catch (...) {
                    }
                });
            } catch (...) {
            }
        }).detach();
    } catch (...) {
        busy_ = false;
        EmitState("failed", {{"code", CodeOf(InstallError::IoFailed)}});
        fromDefault_ = false;
    }
}

std::pair<std::string, std::string> OnboardingDropSink::DownloadDefaultTheme(
    const std::weak_ptr<OnboardingDropSink>& weak, const std::wstring& baseDir) {
    default_theme::FetchDeps deps;
    deps.fetch = FetchHttps;
    deps.pluginVersion = PLUGIN_VERSION_STR;
    deps.onVersion = [&weak](const std::string& version) { PostState(weak, "downloading", {{"version", version}}); };
    default_theme::FetchResult fetched = default_theme::FetchDefaultTheme(deps);
    if (fetched.error) {
        console::printf("[WebView2 UI] Default theme download failed (%s): %s", default_theme::CodeOf(*fetched.error),
                        fetched.detail.c_str());
        return {default_theme::CodeOf(*fetched.error), {}};
    }

    TempDir temp;
    GUID guid{};
    std::error_code ec;
    if (FAILED(CoCreateGuid(&guid))) return {CodeOf(InstallError::IoFailed), {}};
    std::string id = GuidUtils::GuidToString(guid);
    id = id.substr(1, id.size() - 2);  // 去掉两侧的花括号
    temp.path = fs::temp_directory_path(ec) / fs::path("foo_ui_webview2-onboarding-" + id);
    if (ec || !fs::create_directory(temp.path, ec)) {
        temp.path.clear();
        console::printf("[WebView2 UI] Default theme download: cannot create the temporary folder");
        return {CodeOf(InstallError::IoFailed), {}};
    }
    // 文件名决定模板目录名，与手动安装同一个 zip 时相同。版本号只含数字与点
    const fs::path file = temp.path / fs::path(default_theme::PackageFileName(fetched.version));
    {
        std::ofstream out(file, std::ios::binary | std::ios::trunc);
        out.write(fetched.package.data(), static_cast<std::streamsize>(fetched.package.size()));
        out.close();
        if (!out) {
            console::printf("[WebView2 UI] Default theme download: cannot write the package to the temporary folder");
            return {CodeOf(InstallError::IoFailed), {}};
        }
    }

    PostState(weak, "installing");
    const auto installed = template_install::Install(file, fs::path(baseDir));
    if (installed.error) return {CodeOf(*installed.error), {}};
    return {{}, installed.name};
}

void OnboardingDropSink::PostState(const std::weak_ptr<OnboardingDropSink>& weak, const char* state,
                                   nlohmann::json fields) {
    try {
        fb2k::inMainThread([weak, state, fields = std::move(fields)] {
            try {
                if (const auto self = weak.lock()) self->EmitState(state, fields);
            } catch (...) {
            }
        });
    } catch (...) {
    }
}

void OnboardingDropSink::EmitState(const char* state, nlohmann::json fields) const {
    BridgeCore* bridge = window_.GetBridge();
    if (!bridge) return;
    fields["state"] = state;
    if (fromDefault_) fields["source"] = "default";
    bridge->EmitEvent("onboarding:__state", fields);
}

void OnboardingDropSink::Finish(std::string errorCode, const std::string& name) {
    busy_ = false;
    if (errorCode.empty()) {
        // 写入失败时目录留在磁盘上，页面提示到首选项里选用
        webview_prefs::SetActiveTemplateName(name);
        if (!prefs_template::EqualsIgnoreCase(webview_prefs::GetStoredTemplateName(), name)) {
            errorCode = CodeOf(InstallError::ActivateFailed);
        }
    }
    if (!errorCode.empty()) {
        EmitState("failed", {{"code", errorCode}});
        fromDefault_ = false;
        return;
    }
    EmitState("done", {{"name", name}});
    fromDefault_ = false;
    webview_prefs::ReloadFrontendsAfterTemplateInstall();
}
