/**
 * WebViewPanel - WebView 面板基类实现
 */
#include "pch.h"
#include "core/WebViewPanel.h"
#include "core/WebViewContext.h"
#include "settings/SecurityConfig.h"
#include "prefs/PreferencesPage.h"
#include "webview/WebViewHost.h"
#include "webview/dnd/DndRegistrar.h"
#include "api/BridgeCore.h"
#include "api/EventEmit.h"
#include "api/HttpApi.h"
#include "api/KeyboardApi.h"
#include "api/PortHub.h"
#include "api/generated/PanelSchema.h"
#include "api/generated/UiSchema.h"
#include "api/generated/WebviewSchema.h"
#include "window/ChildWindowRequest.h"
#include "window/PopupWindow.h"
#include "window/WindowChromeTrace.h"
#include "window/WindowManager.h"
#include "core/PanelCrashDiagnostics.h"
#include "core/FrontendDirectoryResolver.h"
#include "domain/PathSecurity.h"
#include "utils/I18n.h"

#include "selection/SelectionWatcher.h"
#include "selection/SelectionHolder.h"

// ============================================
// WebViewPanel 实现
// ============================================

std::wstring WebViewPanel::GetVirtualHostName() {
    return L"foo-ui-webview2.local";
}

WebViewPanel::WebViewPanel() 
    : selectionHolder_(std::make_unique<SelectionHolder>())
{
}

WebViewPanel::~WebViewPanel() {
    DestroyWebView();
}

bool WebViewPanel::InitializeWebView(HWND hwnd, WebViewPanelMode mode) {
    if (!hwnd || !IsWindow(hwnd)) {
        LOG("WebViewPanel::InitializeWebView - Invalid HWND");
        return false;
    }
    
    hwnd_ = hwnd;
    mode_ = mode;
    
    LOG("WebViewPanel::InitializeWebView - Mode: ", 
        mode == WebViewPanelMode::Standalone ? "Standalone" :
        mode == WebViewPanelMode::DuiPanel ? "DUI" : "CUI");
    
    bridge_ = std::make_unique<BridgeCore>();
    
    webView_ = std::make_unique<WebViewHost>();

    // Declared before the callbacks below so each of them can capture the pair
    // and discard itself when the panel is gone or a newer WebView superseded it.
    const uint64_t myGeneration = ++webViewGeneration_;
    std::weak_ptr<PanelAlive> weakAlive = alive_;

    webView_->SetFocusChangedCallback([this](bool gotFocus) {
        if (gotFocus) {
            OnSetFocus();
        } else {
            OnKillFocus();
        }
    });

    // 导航完成回调（启动可见性收敛用）
    webView_->SetNavigationCompletedCallback([this, myGeneration, weakAlive](bool success) {
        if (weakAlive.expired()) return;
        if (myGeneration != webViewGeneration_) return;
        HandleNavigationCompleted(success);
    });

    // 页面开始顶层导航时，旧页面打开的端口、注册的全局热键与保留键随它关闭，发起的 http.fetch
    // 随之取消，对话框授予的路径权限随之撤销。回调在新文档存在之前、UI 线程上运行，新页面的消息
    // 同样在 UI 线程上分发且只能晚于它，所以新页面重新打开的端口、热键、请求与授权不会被清掉。
    webView_->SetNavigationStartingCallback([this, myGeneration, weakAlive]() {
        if (weakAlive.expired()) return;
        if (myGeneration != webViewGeneration_) return;
        PortHub::Instance().CleanupPagePorts(hwnd_);
        CleanupPageKeyboard(hwnd_);
        CancelHttpFetchesForPage(hwnd_);
        PathSecurity::Instance().RevokeGrants(hwnd_);
        // 子窗口的内容属于旧文档，随它一起关闭
        PopupWindow::CloseChildWindowsOf(hwnd_);
    });

    webView_->SetDocumentReplacedCallback([this, myGeneration, weakAlive]() {
        if (weakAlive.expired()) return;
        if (myGeneration != webViewGeneration_) return;
        OnTopLevelDocumentReplaced();
    });

    webView_->SetContentOnly(HostsOpenerContent());
    webView_->SetNewWindowRequestedHandler(
        [this, myGeneration, weakAlive](ICoreWebView2NewWindowRequestedEventArgs* args) {
            if (weakAlive.expired()) return;
            if (myGeneration != webViewGeneration_) return;
            HandleChildWindowRequest(args);
        });

    // 进程崩溃回调（Visual Hosting 模式下进程崩溃只剩空窗口的诊断/恢复入口）
    webView_->SetProcessFailedCallback(
        [this](COREWEBVIEW2_PROCESS_FAILED_KIND kind, bool recovered) {
            OnWebViewProcessFailed(kind, recovered);
        });

    bool useVisualHosting = (mode_ == WebViewPanelMode::Standalone);

    HRESULT hr = webView_->Initialize(hwnd_, [this, myGeneration, weakAlive](bool success) {
        // Discard callbacks from a destroyed panel or a superseded generation.
        if (weakAlive.expired()) return;
        if (myGeneration != webViewGeneration_) return;

        if (success) {
            CompleteWebViewInit(myGeneration);
        } else {
            LOG("ERROR: WebView2 initialization failed");
            // 先让子类清理初始化/重建状态，再触发导航失败信号允许窗口显示。
            OnWebViewInitFailed();
            OnNavigationCompleted(false);
        }
    }, useVisualHosting);
    
    if (FAILED(hr)) {
        LOG("ERROR: Failed to start WebView2 initialization, HRESULT: ", 
            pfc::format_hex((uint32_t)hr));
        return false;
    }
    
    return true;
}

void WebViewPanel::CompleteWebViewInit(uint64_t generation) {
    webViewReady_ = true;

    if (!windowId_.empty()) {
        WebViewContext::GetInstance().RegisterInstance(hwnd_, webView_.get(), bridge_.get(), windowId_);
    } else {
        WebViewContext::GetInstance().RegisterInstance(hwnd_, webView_.get(), bridge_.get());
    }

    OnWebViewReady();

    // 子窗口没有桥，不注册拖放
    if (HostsOpenerContent()) return;

    // Registered after OnWebViewReady rather than inside it: PopupWindow
    // overrides that virtual without calling the base, so a virtual hook would
    // silently skip the main Visual Hosting host.
    if (!dndRegistrar_) {
        dndRegistrar_ = std::make_unique<fb2k_dnd::DndRegistrar>();
    }
    dndRegistrar_->Register(
        hwnd_, webView_.get(), generation,
        [this](const char* event, const nlohmann::json& data) {
            if (bridge_) bridge_->EmitEvent(event, data);
        });
    if (auto* dropTarget = dndRegistrar_->Bridge()) dropTarget->SetNativeFileSink(nativeFileSink_);
}

void WebViewPanel::DestroyWebView() {
    // First: OLE must stop delivering drops before the interfaces the delegate
    // forwards to are released.
    if (dndRegistrar_) {
        dndRegistrar_->Unregister(webViewGeneration_);
        dndRegistrar_.reset();
    }
    ++webViewGeneration_;   // invalidate any in-flight creation callback

    SelectionWatcher::GetInstance().UnregisterPanel(this);

    if (webView_) {
        // 在销毁窗口前先断开宿主回调，避免启动隐藏阶段的延迟消息回灌到已关闭窗口。
        webView_->SetMessageHandler({});
        webView_->SetNavigationCompletedCallback({});
        webView_->SetNavigationStartingCallback({});
        webView_->SetDocumentReplacedCallback({});
        webView_->SetFocusChangedCallback({});
        webView_->SetProcessFailedCallback({});
        webView_->SetNewWindowRequestedHandler({});
        webView_->SetWindowCloseRequestedCallback({});
    }
    PopupWindow::CloseChildWindowsOf(hwnd_);
    // 窗口句柄会被系统复用，授权不能留给以后拿到同一句柄的窗口
    PathSecurity::Instance().RevokeGrants(hwnd_);
    
    if (hwnd_ && webViewReady_) {
        WebViewContext::GetInstance().UnregisterInstance(hwnd_);
        // 页面随 WebView 一起消失，它打开的端口也关闭；先注销再清理，
        // port:disconnected 不再投给这个正在销毁的页面。它注册的全局热键与保留键一并注销，
        // 发起的 http.fetch 一并取消。
        PortHub::Instance().CleanupPagePorts(hwnd_);
        CleanupPageKeyboard(hwnd_);
        CancelHttpFetchesForPage(hwnd_);
    }
    
    webView_.reset();
    bridge_.reset();
    webViewReady_ = false;
    webViewProcessDead_ = false;
    hasFocus_ = false;
    hwnd_ = nullptr;
}

bool WebViewPanel::IsWebViewOperable() const {
    return webView_ && webView_->IsReady() && !webViewProcessDead_;
}

COLORREF WebViewPanel::QueryHostBackground() {
    return WebViewHost::kDefaultOpaqueBackground;
}

bool WebViewPanel::QueryHostColours(api::common::HostColourScheme&) {
    return false;
}

void WebViewPanel::EmitHostColoursChanged() {
    if (!IsWebViewReady() || !bridge_) return;
    api::common::HostColourScheme scheme;
    if (QueryHostColours(scheme)) {
        api::emit::Emit<api::ui::events::ColoursChanged>(*bridge_, scheme);
    }
}

std::string WebViewPanel::FormatHostColour(COLORREF colour) {
    char hex[8];
    sprintf_s(hex, "#%02X%02X%02X", GetRValue(colour), GetGValue(colour), GetBValue(colour));
    return hex;
}

void WebViewPanel::EraseHostBackground(HWND hwnd, HDC hdc) {
    RECT client;
    GetClientRect(hwnd, &client);
    const COLORREF hostColour = QueryHostBackground();
    const auto fill = [hostColour](HDC target, const RECT& rect) {
        SetDCBrushColor(target, hostColour);
        FillRect(target, &rect, static_cast<HBRUSH>(GetStockObject(DC_BRUSH)));
    };

    const bool transparent = webView_ && webView_->IsBackgroundTransparent();
    const HWND parent = GetParent(hwnd);
    RECT parentClient{};
    if (!transparent || !parent || !GetClientRect(parent, &parentClient) || IsRectEmpty(&parentClient)) {
        fill(hdc, client);
        return;
    }

    // 父窗口在离屏位图上按自己的客户区坐标绘制背景，再从位图复制本窗口所在的区域。
    // 有的容器绘制时忽略 DC 的视口偏移，所以不把偏移过的 DC 直接交给父窗口。
    // 父窗口返回非 0 时也可能没有绘制，因此忽略返回值，并先用宿主色填满位图
    // ponytail: parent repaints its whole client on every erase; clip to this panel's rect if large layouts resize slowly
    const SIZE size{parentClient.right, parentClient.bottom};
    if (!parentBackdrop_ || parentBackdropSize_.cx != size.cx || parentBackdropSize_.cy != size.cy) {
        parentBackdrop_.reset(CreateCompatibleBitmap(hdc, size.cx, size.cy));
        parentBackdropSize_ = parentBackdrop_ ? size : SIZE{};
    }
    wil::unique_hdc backdrop(CreateCompatibleDC(hdc));
    if (!parentBackdrop_ || !backdrop) {
        fill(hdc, client);
        return;
    }
    const auto selected = wil::SelectObject(backdrop.get(), parentBackdrop_.get());
    fill(backdrop.get(), parentClient);
    SendMessageW(parent, WM_ERASEBKGND, reinterpret_cast<WPARAM>(backdrop.get()), 0);

    POINT origin{0, 0};
    MapWindowPoints(hwnd, parent, &origin, 1);
    BitBlt(hdc, 0, 0, client.right, client.bottom, backdrop.get(), origin.x, origin.y, SRCCOPY);
}

void WebViewPanel::ApplyPanelBackground(bool transparent) {
    if (!IsPanelMode() || !IsWebViewOperable()) return;
    // 先记下底色再切换透明度：切到不透明时一次到位，不会先闪一下旧颜色。
    webView_->SetOpaqueBackgroundColor(QueryHostBackground());
    webView_->SetBackgroundTransparent(transparent);
}

void WebViewPanel::RefreshHostBackground() {
    if (!IsPanelMode() || !IsWebViewOperable()) return;
    webView_->SetOpaqueBackgroundColor(QueryHostBackground());
}

void WebViewPanel::ResizeWebView() {
    if (!IsWebViewOperable() || !hwnd_) {
        return;
    }
    
    RECT clientRect;
    GetClientRect(hwnd_, &clientRect);
    webView_->Resize(clientRect);
}

// 宿主提交的每次导航都取代尚未结束的开发服务器导航：被取代的那次以失败结束时不该触发回退。
// NavigateToString 取消旧导航时，旧导航的完成事件先于新导航的开始事件到达，按导航 ID 判断不出来，
// 所以在这里直接清掉。经开发服务器的导航由调用方在提交之后重新置位。
bool WebViewPanel::Navigate(const std::wstring& url) {
    if (!IsWebViewOperable()) {
        return false;
    }
    devServerNavPending_ = false;
    return SUCCEEDED(webView_->Navigate(url));
}

bool WebViewPanel::NavigateToString(const std::wstring& html) {
    if (!IsWebViewOperable()) {
        return false;
    }
    devServerNavPending_ = false;
    return SUCCEEDED(webView_->NavigateToString(html));
}

void WebViewPanel::Reload() {
    if (IsWebViewOperable()) {
        devServerNavPending_ = false;
        webView_->Reload();
    }
}

// ============================================
// 虚函数默认实现
// ============================================

namespace {

// 请求来自顶层文档。iframe 里的脚本即使与页面同源也不能开子窗口；运行时无法报告来源框架时同样拒绝
bool IsMainFrameRequest(ICoreWebView2NewWindowRequestedEventArgs* args) {
    wil::com_ptr<ICoreWebView2NewWindowRequestedEventArgs3> args3;
    wil::com_ptr<ICoreWebView2FrameInfo> frame;
    wil::com_ptr<ICoreWebView2FrameInfo2> frame2;
    COREWEBVIEW2_FRAME_KIND kind = COREWEBVIEW2_FRAME_KIND_UNKNOWN;
    return SUCCEEDED(args->QueryInterface(IID_PPV_ARGS(&args3))) &&
           SUCCEEDED(args3->get_OriginalSourceFrameInfo(&frame)) && frame &&
           SUCCEEDED(frame->QueryInterface(IID_PPV_ARGS(&frame2))) &&
           SUCCEEDED(frame2->get_FrameKind(&kind)) && kind == COREWEBVIEW2_FRAME_KIND_MAIN_FRAME;
}

}  // namespace

void WebViewPanel::HandleChildWindowRequest(ICoreWebView2NewWindowRequestedEventArgs* args) {
    wil::unique_cotaskmem_string uri;
    if (!args || FAILED(args->get_Uri(&uri)) || !uri) return;
    const std::string uriUtf8 = pfc::stringcvt::string_utf8_from_wide(uri.get()).get_ptr();
    if (!child_window::HasMarker(uriUtf8)) return;

    auto request = child_window::ParseRequest(uriUtf8);
    if (!request || !webView_ || !webView_->IsCurrentDocumentTrusted() || !IsMainFrameRequest(args)) {
        LOG("Child window request rejected: ", request ? "untrusted document or not the main frame" : "malformed");
        args->put_Handled(TRUE);
        return;
    }

    WindowManager::ChildWindowOpen open;
    open.opener = hwnd_;
    open.url = uriUtf8;
    open.request = std::move(*request);
    if (frontendOrigin_.kind == FrontendOrigin::Kind::Directory) {
        open.virtualHostDirectory = frontendOrigin_.directory;
    }
    WindowManager::GetInstance().OpenChildWindow(open, args);
}

void WebViewPanel::OnWebViewReady() {
    LOG("WebViewPanel::OnWebViewReady");
    
    ResizeWebView();

    // SetupWebView 对所有宿主一律设成透明；面板在这里换成配置里保存的值。
    ApplyPanelBackground(panelConfig_.transparentBackground);

    bridge_->SetWebView(webView_.get());

    RegisterAllApis();

    InitializeCallbacks();

    webView_->SetMessageHandler([this](const std::wstring& json, const std::wstring& source) {
        HandleWebMessage(json, source);
    });

    // 全局或面板任一开启 DevTools 即可用。
    if (panelConfig_.enableDevTools && !security_config::IsDevToolsEnabled()) {
        if (auto* wv = webView_->GetWebView()) {
            wil::com_ptr<ICoreWebView2Settings> settings;
            if (SUCCEEDED(wv->get_Settings(&settings)) && settings) {
                settings->put_AreDevToolsEnabled(TRUE);
                LOG("WebViewPanel: Panel-level DevTools ENABLED");
            }
        }
    }

    LoadFrontendPage();
    
    SelectionWatcher::GetInstance().RegisterPanel(this);
    
    LOG("WebViewPanel::OnWebViewReady completed");
}

void WebViewPanel::HandleWebMessage(const std::wstring& json, const std::wstring& source) {
    // 拦截内部 windowReady / startupProbe 消息，不交给 BridgeCore
    if (json.find(L"\"windowReady\"") != std::wstring::npos ||
        json.find(L"\"visualReady\"") != std::wstring::npos ||
        json.find(L"\"startupProbe\"") != std::wstring::npos) {
        try {
            std::string utf8(pfc::stringcvt::string_utf8_from_wide(json.c_str()).get_ptr());
            auto msg = nlohmann::json::parse(utf8);
            if (msg.value("type", "") == "windowReady") {
                const std::string source = msg.value("source", "");
                LOG("WebViewPanel: windowReady signal received, source=",
                    source, " readyState=", msg.value("readyState", ""));
                OnWindowReadySignal(source);
                return;
            }
            if (msg.value("type", "") == "visualReady") {
                const std::string source = msg.value("source", "");
                LOG("WebViewPanel: visualReady signal received, source=",
                    source, " readyState=", msg.value("readyState", ""));
                OnVisualReadySignal(source);
                return;
            }
            if (msg.value("type", "") == "startupProbe") {
                std::ostringstream stream;
                stream << "[StartupProbeDom]"
                       << " t=" << WindowChromeTrace::RelativeMs() << "ms"
                       << " windowId=" << (GetWindowId().empty() ? "-" : GetWindowId().c_str())
                       << " hwnd=0x" << pfc::format_hex((size_t)hwnd_)
                       << " phase=" << msg.value("phase", "")
                       << " readyState=" << msg.value("readyState", "")
                       << " visibilityState=" << msg.value("visibilityState", "")
                       << " perfNow=" << msg.value("perfNow", -1.0)
                       << " fp=" << msg.value("firstPaint", -1.0)
                       << " fcp=" << msg.value("firstContentfulPaint", -1.0)
                       << " htmlBg=" << msg.value("htmlBackground", "")
                       << " htmlOpacity=" << msg.value("htmlOpacity", "")
                       << " bodyBg=" << msg.value("bodyBackground", "")
                       << " bodyOpacity=" << msg.value("bodyOpacity", "")
                       << " centerTag=" << msg.value("centerTag", "")
                       << " centerId=" << msg.value("centerId", "")
                       << " centerClass=" << msg.value("centerClass", "")
                       << " centerBg=" << msg.value("centerBackground", "")
                       << " centerOpacity=" << msg.value("centerOpacity", "")
                       << " viewport=" << msg.value("innerWidth", 0) << "x" << msg.value("innerHeight", 0)
                       << " href=" << msg.value("href", "");
                WindowChromeTrace::EmitAuxiliaryLine(stream.str());
                return;
            }
        } catch (...) {
            // JSON 解析失败，继续交给 BridgeCore
        }
    }
    // API 都注册在单例 BridgeCore 上；响应回到本实例的 WebViewHost。
    BridgeCore::GetInstance().HandleMessage(json, webView_.get(), hwnd_, source);
}

void WebViewPanel::OnSetFocus() {
    hasFocus_ = true;
    if (WindowChromeTrace::AuxiliaryTraceEnabled()) LOG("WebViewPanel::OnSetFocus");
    
    // grabFocus 检查：禁用时不获取 selection，也不触发事件
    if (!panelConfig_.grabFocus) {
        return;
    }
    
    if (selectionHolder_) {
        selectionHolder_->Acquire();
    }
    
    if (IsWebViewReady() && bridge_) {
        api::emit::Emit<api::panel::events::Focus>(*bridge_, {});
    }
}

void WebViewPanel::OnKillFocus() {
    hasFocus_ = false;
    if (WindowChromeTrace::AuxiliaryTraceEnabled()) LOG("WebViewPanel::OnKillFocus");
    
    // grabFocus 检查：禁用时不释放 selection，也不触发事件
    if (!panelConfig_.grabFocus) {
        return;
    }
    
    if (selectionHolder_) {
        selectionHolder_->Release();
    }
    
    if (IsWebViewReady() && bridge_) {
        api::emit::Emit<api::panel::events::Blur>(*bridge_, {});
    }
}

void WebViewPanel::OnNavigationCompleted(bool /*success*/) {
}

void WebViewPanel::OnWebViewProcessFailed(COREWEBVIEW2_PROCESS_FAILED_KIND failedKind, bool recovered) {
    // A crash the host could not self-heal leaves every COM pointer non-null
    // but permanently unusable (ERROR_INVALID_STATE on each call). Mark the
    // panel so IsWebViewReady() starts rejecting, and drop the WebViewContext
    // registration so broadcasts stop targeting a dead instance. Subclasses
    // may still rebuild afterwards; RebuildWebView* clears the flag on success.
    //
    // `!recovered` stands for webview_crash_policy::Disposition::markPanelDead; the policy
    // keeps the two mutually exclusive (WebViewCrashPolicyTest.RecoveredAndMarkDeadAreMutuallyExclusive).
    if (!recovered) {
        webViewProcessDead_ = true;
        if (hwnd_) {
            WebViewContext::GetInstance().UnregisterInstance(hwnd_);
            // 页面已不可用，它打开的端口、注册的热键与发起的 http.fetch 不再有人接收。
            PortHub::Instance().CleanupPagePorts(hwnd_);
            CleanupPageKeyboard(hwnd_);
            CancelHttpFetchesForPage(hwnd_);
        }
    }

    // A failed broadcast must not block crash handling; WriteCrashLog() has already written
    // the diagnostics to profile://webview_crash.log.
    try {
        api::webview::ProcessFailedPayload payload;
        payload.kind = panel_crash::FailedKindToString(failedKind);
        payload.kindRaw = static_cast<int>(failedKind);
        payload.recovered = recovered;
        payload.recoveryAction = panel_crash::RecoveryActionFor(failedKind);
        api::emit::Broadcast<api::webview::events::ProcessFailed>(payload);
    } catch (...) {}
}

void WebViewPanel::OnWebViewInitFailed() {
}

void WebViewPanel::OnWindowReadySignal(const std::string& source) {
    (void)source;
}

void WebViewPanel::OnVisualReadySignal(const std::string& source) {
    (void)source;
}

frontend_directory_policy::Resolution WebViewPanel::ResolveFrontendDirectory() const {
    auto resolution = frontend_directory::Resolve(panelConfig_.templateName);
    if (!panelConfig_.templateName.empty() &&
        resolution.source != frontend_directory_policy::Source::PanelTemplate) {
        LOG("WebViewPanel::ResolveFrontendDirectory - Panel template '", panelConfig_.templateName.c_str(),
            "' has no index.html, falling back");
    }
    return resolution;
}

WebViewPanel::FrontendOrigin WebViewPanel::LocalFrontendOrigin(
    const frontend_directory_policy::Resolution& resolution) const {
    FrontendOrigin origin;
    origin.kind = FrontendOrigin::Kind::Directory;
    origin.directorySource = resolution.source;
    origin.directory = resolution.directory;
    origin.templateName = frontend_directory::TemplateNameOf(resolution.source, panelConfig_.templateName);
    return origin;
}

std::wstring WebViewPanel::GetTestPageHtml() const {
    std::wstring html = LR"(<!DOCTYPE html>
<html lang=")";
    html += TR("en", "zh");
    html += LR"(">
<head>
    <meta charset="UTF-8">
    <title>WebView Panel</title>
    <style>
        body {
            font-family: 'Segoe UI', sans-serif;
            display: flex;
            align-items: center;
            justify-content: center;
            height: 100vh;
            margin: 0;
            background: transparent;
            color: #fff;
        }
        .container {
            text-align: center;
            padding: 20px;
        }
        h1 { font-size: 24px; margin-bottom: 10px; }
        p { font-size: 14px; opacity: 0.7; }
    </style>
</head>
<body>
    <div class="container">
        <h1>WebView Panel</h1>
        <p>)";
    html += TR("Frontend not found. Please install a template.", "未找到前端页面。请安装模板。");
    html += LR"(</p>
    </div>
</body>
</html>)";
    return html;
}

// ============================================
// 辅助方法实现
// ============================================

void WebViewPanel::ReloadFrontend() {
    if (!webViewReady_ || !IsWebViewOperable()) {
        LOG("WebViewPanel::ReloadFrontend - WebView not ready, skipping");
        return;
    }
    
    LOG("WebViewPanel::ReloadFrontend - Reloading with template: ", 
        panelConfig_.templateName.empty() ? "(global)" : panelConfig_.templateName.c_str());
    
    // 重新执行前端加载流程，按当前配置重新解析前端目录
    webView_->ClearBrowserCacheThen([this] { LoadFrontendPage(); });
}

void WebViewPanel::ApplyConfig(const PanelConfig& oldCfg, const PanelConfig& newCfg) {
    if (!webViewReady_ || !IsWebViewOperable()) {
        LOG("WebViewPanel::ApplyConfig - WebView not ready, skipping");
        return;
    }
    
    bool needNavigate = false;
    
    if (oldCfg.edgeStyle != newCfg.edgeStyle) {
        LOG("WebViewPanel::ApplyConfig - Edge style changed: ", (int)oldCfg.edgeStyle, " -> ", (int)newCfg.edgeStyle);
        DWORD exStyle = GetWindowLongW(hwnd_, GWL_EXSTYLE);
        exStyle &= ~(WS_EX_CLIENTEDGE | WS_EX_STATICEDGE);
        if (newCfg.edgeStyle == 1) exStyle |= WS_EX_CLIENTEDGE;   // Sunken
        if (newCfg.edgeStyle == 2) exStyle |= WS_EX_STATICEDGE;   // Grey
        SetWindowLongW(hwnd_, GWL_EXSTYLE, exStyle);
        SetWindowPos(hwnd_, nullptr, 0, 0, 0, 0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED);
    }
    
    if (oldCfg.transparentBackground != newCfg.transparentBackground) {
        LOG("WebViewPanel::ApplyConfig - Transparent background changed: ", 
            oldCfg.transparentBackground ? "true" : "false", " -> ", 
            newCfg.transparentBackground ? "true" : "false");
        ApplyPanelBackground(newCfg.transparentBackground);
        // 透明度决定 EraseHostBackground 的绘制方式，切换后重新擦除背景
        InvalidateRect(hwnd_, nullptr, TRUE);
    }
    
    // grabFocus 在运行时读取，无需额外操作。
    if (oldCfg.grabFocus != newCfg.grabFocus) {
        LOG("WebViewPanel::ApplyConfig - Grab focus changed: ", 
            oldCfg.grabFocus ? "true" : "false", " -> ", 
            newCfg.grabFocus ? "true" : "false");
    }
    
    if (oldCfg.enableDragDrop != newCfg.enableDragDrop) {
        LOG("WebViewPanel::ApplyConfig - Drag drop changed: ", 
            oldCfg.enableDragDrop ? "true" : "false", " -> ", 
            newCfg.enableDragDrop ? "true" : "false");
        // 拖放开关变更目前仅记录日志；注入/移除全局 drop 拦截脚本尚未实现。
    }
    
    if (oldCfg.enableDevTools != newCfg.enableDevTools) {
        LOG("WebViewPanel::ApplyConfig - DevTools changed: ", 
            oldCfg.enableDevTools ? "true" : "false", " -> ", 
            newCfg.enableDevTools ? "true" : "false");
        if (auto* host = GetWebView()) {
            if (auto* wv = host->GetWebView()) {
                wil::com_ptr<ICoreWebView2Settings> settings;
                if (SUCCEEDED(wv->get_Settings(&settings)) && settings) {
                    settings->put_AreDevToolsEnabled(
                        newCfg.enableDevTools || security_config::IsDevToolsEnabled());
                }
            }
        }
    }
    
    if (oldCfg.templateName != newCfg.templateName ||
        oldCfg.urlOverride != newCfg.urlOverride ||
        oldCfg.approvedUrlOrigin != newCfg.approvedUrlOrigin) {
        LOG("WebViewPanel::ApplyConfig - Template/URL/approval changed, will reload");
        needNavigate = true;
    }
    
    if (needNavigate) {
        ReloadFrontend();
    }
    
    if (bridge_) {
        api::panel::ConfigChangedPayload config;
        FillPanelConfig(newCfg, config);
        api::emit::Emit<api::panel::events::ConfigChanged>(*bridge_, config);
    }
    
    LOG("WebViewPanel::ApplyConfig completed");
}

void WebViewPanel::LoadFrontendPage() {
    LOG("Loading frontend page...");

    devServerNavPending_ = false;
    if (webView_) {
        webView_->ResetTrustedOrigins();
    }

    if (security_config::UseDevServer()) {
        const char* devServerUrl = security_config::GetDevServerUrl();
        if (devServerUrl && devServerUrl[0]) {
            std::wstring wDevUrl = pfc::stringcvt::string_wide_from_utf8(devServerUrl).get_ptr();
            LOG("Navigating to dev server: ", devServerUrl);
            // 宿主自己导航过去的来源才可信；登记在导航之前，页面第一条消息就能通过。
            if (webView_) {
                webView_->AddTrustedOrigin(wDevUrl);
            }

            if (Navigate(wDevUrl)) {
                // 连不上时 HandleNavigationCompleted 回退到本地页面，那次提交会改写这份记录
                frontendOrigin_ = FrontendOrigin{};
                frontendOrigin_.kind = FrontendOrigin::Kind::DevServer;
                frontendOrigin_.url = wDevUrl;
                if (mode_ == WebViewPanelMode::Standalone && webView_) {
                    webView_->OpenDevTools();
                }
                // 成败要等 NavigationCompleted; 回调据此标记回退到本地资源.
                devServerNavPending_ = true;
                LOG("Frontend page load initiated (dev server)");
                return;
            }
        }
    }

    if (!LoadFallbackFrontendPage()) {
        LOG("ERROR: no frontend page could be submitted for navigation");
        HandleNavigationCompleted(false);
    }
}

void WebViewPanel::HandleNavigationCompleted(bool success) {
    // 开发服务器导航失败在此回退。回退成功后本函数会被再触发一次，由那一次
    // 决定启动可见性；回退连提交都失败才继续往下宣告导航结束。
    // 被后来的导航取消不算连不上：页面自己跳转或换成内联页面时不能回退把它冲掉，
    // 取消它的那次导航会自己报完成。
    if (!success && devServerNavPending_) {
        devServerNavPending_ = false;
        if (webView_ && webView_->LastNavigationSuperseded()) {
            return;
        }
        LOG("Dev server navigation failed; falling back to local frontend");
        if (LoadFallbackFrontendPage()) {
            return;
        }
    }
    devServerNavPending_ = false;

    // Re-evaluate the path gate here rather than inside the virtual
    // OnNavigationCompleted: MainWindow and PopupWindow both override it,
    // so a virtual hook would skip them. The gate cannot be decided once at
    // registration time, because registration happens before the first
    // navigation and the document origin is not known yet.
    if (success && dndRegistrar_) {
        dndRegistrar_->ApplyOriginGate(webView_.get());
    }

    OnNavigationCompleted(success);
}

bool WebViewPanel::LoadFallbackFrontendPage() {
    if (!panelConfig_.urlOverride.empty()) {
        // URL 覆盖检查（优先级高于模板）
        std::wstring wUrl = pfc::stringcvt::string_wide_from_utf8(
            panelConfig_.urlOverride.c_str()).get_ptr();
        LOG("Navigating to URL override: ", panelConfig_.urlOverride.c_str());
        // 本机地址直接可信；其他来源须在面板配置里允许，否则页面照常显示，调用被拒。
        if (const std::wstring trusted = panelConfig_.TrustedUrlOrigin(); webView_ && !trusted.empty()) {
            webView_->AddTrustedOrigin(trusted);
        }
        if (Navigate(wUrl)) {
            frontendOrigin_ = FrontendOrigin{};
            frontendOrigin_.kind = FrontendOrigin::Kind::Url;
            frontendOrigin_.url = wUrl;
            LOG("Frontend page load initiated (URL override)");
            return true;
        }
    }

    if (NavigateToLocalFrontend()) {
        LOG("Frontend page load initiated (local resources)");
        return true;
    }

    LOG("Loading embedded test page");
    if (!NavigateToString(GetTestPageHtml())) return false;
    frontendOrigin_ = FrontendOrigin{};
    frontendOrigin_.kind = FrontendOrigin::Kind::BuiltInPage;
    return true;
}

bool WebViewPanel::NavigateToLocalFrontend() {
    const auto resolution = ResolveFrontendDirectory();
    if (resolution.source == frontend_directory_policy::Source::None ||
        !SetupVirtualHostMapping(resolution.directory)) {
        return false;
    }
    const std::wstring url = std::wstring(L"https://") + GetVirtualHostName() + L"/index.html";
    if (!Navigate(url)) return false;
    frontendOrigin_ = LocalFrontendOrigin(resolution);
    return true;
}

bool WebViewPanel::SetupVirtualHostMapping(const std::wstring& resourcesDir) {
    if (!webView_ || resourcesDir.empty()) {
        return false;
    }
    
    std::wstring indexPath = resourcesDir + L"\\index.html";
    DWORD attrs = GetFileAttributesW(indexPath.c_str());
    
    if (attrs == INVALID_FILE_ATTRIBUTES || (attrs & FILE_ATTRIBUTE_DIRECTORY)) {
        return false;
    }
    
    HRESULT hr = webView_->SetVirtualHostMapping(GetVirtualHostName(), resourcesDir);
    return SUCCEEDED(hr);
}

