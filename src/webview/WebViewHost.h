#pragma once
#include "pch.h"

#include "webview/ArtworkRequestInstrumentation.h"
#include "webview/ArtworkRequestLifecycle.h"
#include "webview/ArtworkWorkerQueue.h"
#include <dcomp.h>
#include <atomic>
#include <functional>
#include <map>
#include <optional>

struct MediaRouteState;

// ============================================
// WebView2 宿主类
// 负责 WebView2 的创建和管理
// 使用 Visual Hosting 模式实现 DWM 透明效果和边缘调整
// ============================================
class WebViewHost {
public:
    using InitCallback = std::function<void(bool success)>;
    // source 是发出消息的文档地址，已通过来源检查
    using MessageHandler = std::function<void(const std::wstring& json, const std::wstring& source)>;
    using ScriptCallback = std::function<void(const std::wstring& result)>;
    using PageHealthCallback = std::function<void(bool healthy)>;

    WebViewHost() = default;
    ~WebViewHost();

    // 禁止复制
    WebViewHost(const WebViewHost&) = delete;
    WebViewHost& operator=(const WebViewHost&) = delete;

    // ============================================
    // 初始化
    // ============================================
    
    // 初始化 WebView2 (异步)
    // useVisualHosting=true: Visual Hosting 模式 (独立窗口, DWM 透明)
    // useVisualHosting=false: 标准 Controller 模式 (面板, 参与 Win32 z-order)
    HRESULT Initialize(HWND parentHwnd, InitCallback callback, bool useVisualHosting = true);
    
    // 是否初始化完成
    bool IsReady() const { return webview_ != nullptr; }

    // 最近一次 Initialize 失败在哪一步、HRESULT 是多少；stage 为 nullptr 表示没有失败。
    // stage 取 "runtime"、"environment"、"controller-composition"、"controller-standard"。
    struct InitFailure {
        const char* stage = nullptr;
        HRESULT hr = S_OK;
    };
    const InitFailure& LastInitFailure() const { return lastInitFailure_; }

    // 定性初始化失败要用的环境信息：组件与 fb2k 版本、系统 build、Runtime 版本、
    // 数据目录、DPI 感知、兼容层、是否提权。每项写成 key=value，以 separator 分隔。
    // hwnd 用来读窗口的 DPI 感知，可以为空。只在主线程调用。
    static std::string DescribeInitContext(HWND hwnd, char separator);

    // ============================================
    // 导航
    // ============================================
    
    // 导航到 URL
    HRESULT Navigate(const std::wstring& url);
    
    // 导航到 HTML 字符串
    HRESULT NavigateToString(const std::wstring& html);

    // ============================================
    // JavaScript 交互
    // ============================================
    
    // 执行 JavaScript
    HRESULT ExecuteScript(const std::wstring& script, ScriptCallback callback = nullptr);
    
    // 发送消息到 JavaScript (JSON 格式)。当前文档不可信时不发、返回 S_FALSE：页面
    // 导航到外部网站后，事件和迟到的应答都不能送到那里。
    HRESULT PostMessage(const std::wstring& json);

    // 发送事件消息。投递可靠且无条件：事件语义只有生产者知道，宿主不得按
    // 事件名字符串推断可丢弃性——事件名空间是开放的（port.emit 等允许调用方
    // 传入任意名字），字符串分类必然误判。可再生流由生产侧自行按
    // IsPageHidden() 跳过投递（见 AudioApi 频谱与 playback:timeHighRes）。
    // eventName 仅用于诊断，不参与投递决策。
    HRESULT PostEventMessage(const std::string& eventName, const std::wstring& json);

    // 页面是否处于 hidden（SetVisible(false) 生效中）。
    // put_IsVisible 是使页面 visibilityState=hidden 的执行动作，
    // 最小化/托盘/锁屏三条隐藏路径必经，故此记账即门控权威。
    bool IsPageHidden() const {
        return suspendState_->pageHidden.load(std::memory_order_acquire);
    }

    // 深度挂起已生效时为 true，恢复时清除。任何线程都能读，比宿主活得久
    std::shared_ptr<const std::atomic<bool>> SuspendedFlag() const {
        return {suspendState_, &suspendState_->suspended};
    }
    
    // 设置消息处理器
    void SetMessageHandler(MessageHandler handler);

    // Set focus change callback (for panel:focus/blur events)
    using FocusChangedCallback = std::function<void(bool gotFocus)>;
    void SetFocusChangedCallback(FocusChangedCallback callback);

    // 将键盘焦点移入 WebView 内容（Visual Hosting 模式必需）
    // Visual Hosting (CompositionController) 模式下 WebView2 没有子 HWND，
    // 宿主窗口收到 WM_SETFOCUS 时必须主动调用此方法把焦点交给 Chromium，
    // 否则 Alt+Tab 切回窗口后键盘输入不会进入页面。
    // reason 默认 PROGRAMMATIC；Tab 链遍历可传 NEXT/PREVIOUS。
    // 返回 true 表示成功调用底层 MoveFocus。
    bool MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON reason =
                       COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);

    // Navigation completed callback (启动可见性收敛)
    using NavigationCompletedCallback = std::function<void(bool success)>;
    void SetNavigationCompletedCallback(NavigationCompletedCallback callback);
    // 刚结束的导航是被另一次导航取消的（页面自己跳转、换成内联页面），不是加载失败；
    // 只在导航完成回调里读才有意义。
    bool LastNavigationSuperseded() const { return lastNavigationSuperseded_; }

    // 顶层导航开始（重载或跳到别的地址）时调用，在新文档存在之前、UI 线程上。
    // 同文档导航（锚点、history.pushState）与 iframe 导航不触发。
    using NavigationStartingCallback = std::function<void()>;
    void SetNavigationStartingCallback(NavigationStartingCallback callback);

    // 新文档取代当前顶层页面（含重载）时在 UI 线程调用，此时新文档的脚本尚未运行。
    // 中途取消的导航（如应答 204）保留当前页面，不触发；同文档导航与 iframe 导航也不触发
    using DocumentReplacedCallback = std::function<void()>;
    void SetDocumentReplacedCallback(DocumentReplacedCallback callback);

    // WebView2 进程崩溃回调（Visual Hosting 模式下进程崩溃只剩空窗口的诊断/恢复入口）
    // recovered=true 表示 WebViewHost 已自行尝试恢复（如渲染进程崩溃后 Reload）；
    // recovered=false 表示宿主进程级失效，需要上层重建窗口/WebView。
    // failedKind 透传 COREWEBVIEW2_PROCESS_FAILED_KIND，供上层决策。
    using ProcessFailedCallback =
        std::function<void(COREWEBVIEW2_PROCESS_FAILED_KIND failedKind, bool recovered)>;
    void SetProcessFailedCallback(ProcessFailedCallback callback);

    // 页面请求新窗口时交给它，由它设 Handled 或 NewWindow；两者都不设时走 WebView2 的默认处理。
    // file: 地址在它之前就拦下了
    using NewWindowRequestedHandler = std::function<void(ICoreWebView2NewWindowRequestedEventArgs* args)>;
    void SetNewWindowRequestedHandler(NewWindowRequestedHandler handler) { newWindowRequestedHandler_ = std::move(handler); }

    // 页面调用 window.close() 时调用。只有脚本打开的窗口会收到这个请求
    using WindowCloseRequestedCallback = std::function<void()>;
    void SetWindowCloseRequestedCallback(WindowCloseRequestedCallback callback) {
        windowCloseRequestedCallback_ = std::move(callback);
    }

    // 子窗口的 WebView 只显示打开者写入的内容：不注入桥与 SDK 脚本，F5 不重载（会清空内容），
    // 按键不转交 foobar2000 快捷键。必须在 Initialize 之前设置
    void SetContentOnly(bool contentOnly) { contentOnly_ = contentOnly; }

    // ============================================
    // 窗口控制
    // ============================================
    
    // 调整大小
    void Resize(int width, int height);
    void Resize(const RECT& bounds);
    
    // 显示/隐藏。返回底层 Controller 是否确认目标 IsVisible 状态。
    // visible=true 时按 WebView2 官方恢复顺序先 Resume() 再
    // put_IsVisible(TRUE)，避免会话解锁期间的低频恢复竞态。
    bool SetVisible(bool visible);
    
    // Bounds-based 可见性控制（DUI 模式专用）
    // 不使用 put_IsVisible()，改用 put_Bounds({0,0,0,0}) 隐藏
    void SetBoundsVisible(bool visible);

    // 内存占用目标等级（最小化时主动 trim Chromium 可回收内存）
    // low=true  -> COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
    // low=false -> COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
    // 不要求 IsVisible=false、不暂停脚本，与 Visual Hosting 架构兼容；
    // 运行时不支持 ICoreWebView2_19 时安全 no-op。
    void SetMemoryUsageLow(bool low);

    // 深度挂起：ICoreWebView2_3::TrySuspend，等效 Edge sleeping
    // tab——冻结渲染进程定时器/动画，允许 OS 直接复用 renderer 内存。
    // 前置条件（API 约束）：必须先 SetVisible(false)，可见页面调用会失败
    // （ERROR_INVALID_STATE）。互斥铁律（官方）：TrySuspend 内部自动置
    // MemoryUsageTargetLevel=Low、Resume/put_IsVisible(TRUE) 自动回 Normal，
    // 走深挂起的路径不得再手动 SetMemoryUsageLow。
    // 失败是降级不是错误：接口不可用、调用失败或完成回调 false（sleeping tabs
    // 排除条件，如 DevTools 打开）时回退 SetMemoryUsageLow(true) 并记日志。
    // 代数防竞态：请求携带自增代数，SetVisible(true) 亦使代数前进；
    // 完成回调发现代数过期即放弃写状态，若此刻页面应可见而运行时仍挂起则立即
    // Resume() 兜底（防"最小化→秒恢复"时回调晚于 put_IsVisible(TRUE)）。
    void TrySuspendDeep();

    // keep=true 时让已挂起或挂起在途的页面恢复运行，页面仍保持 hidden；之后迟到的挂起完成
    // 回调也会把它恢复。keep=false 只撤销这一约束，是否再挂起由调用方决定。
    void KeepRunningWhileHidden(bool keep);

    // 页面当前是否处于挂起态（ICoreWebView2_3::get_IsSuspended 实时查询；
    // 接口不可用或 WebView 未就绪时返回 false）。
    bool IsSuspended() const;
    
    // 开发者工具
    void OpenDevTools();
    
    // 清空浏览器缓存后重新加载，磁盘上改过的脚本、样式与图片因此生效。返回时尚未开始加载
    void Reload();

    // 清空浏览器缓存，结束后在主线程调用 done；清空失败时照常调用，宿主已析构时不调用。
    // 所有模板共用一个虚拟主机地址，应答又没有 Cache-Control，换目录或文件更新后直接导航，
    // 同路径的脚本、样式与图片会取自缓存。缓存由使用同一用户数据目录的所有 WebView 共用
    void ClearBrowserCacheThen(const std::function<void()>& done);

    // 异步确认当前 document 和脚本运行时仍可执行。
    // Controller 存在且 IsVisible=true 并不代表 renderer/page 仍然健康。
    HRESULT ProbePageHealth(const PageHealthCallback& callback);

    // 低频宿主生命周期诊断，追加写入 profile://webview_lifecycle.log。
    // 每条记录立即 flush，文件达到上限后轮转为 .log.1，适用于锁屏后
    // DevTools/page target 均不可用的现场取证。
    void LogLifecycle(const char* event, const std::string& detail = {}) const;
    static void WriteLifecycleLog(const std::string& line);
    // 往 profile 目录下的 fileName 追加一行，行首加 UTC 时间戳，规则同上（立即 flush、
    // 达到上限轮转为 .1）。供其他默认关闭的取证日志复用。
    static void WriteProfileLog(const wchar_t* fileName, const std::string& line);

    // ============================================
    // 获取接口
    // ============================================
    
    ICoreWebView2* GetWebView() const { return webview_.get(); }
    ICoreWebView2Controller* GetController() const { return controller_.get(); }
    ICoreWebView2Environment* GetEnvironment() const { return environment_.get(); }

    // ============================================
    // 异步结果投递前的文档校验（docs/audio-pcm/SPEC.md D5）
    // 请求时记下文档戳，结果回到主线程时再比一次：页面导航、WebView 重建或
    // host 换了一个，都说明发起请求的文档已经不在了。
    // ============================================

    struct DocumentStamp {
        // WebViewHost 构造时从进程级计数器领的序号：host 销毁重建后换号，不会撞上旧值。
        std::uint64_t hostSerial = 0;
        std::uint64_t navigationGeneration = 0;
        std::uint64_t hostGeneration = 0;
    };
    DocumentStamp CaptureDocument() const;
    // 序号与两个代数都没变，且生命周期未关闭。
    bool IsCurrentDocument(const DocumentStamp& stamp) const;
    // 当前文档的来源仍可信；与消息入口共用判定，但不打「Blocked message」日志。
    bool IsCurrentDocumentTrusted();
    // 与 Bridge 消息入口共用判定；参数为页面 URL 或已规范化的 origin，规则见 origin_policy::IsTrustedPage。
    bool IsTrustedOrigin(const std::wstring& url);
    // 设置里开发服务器的 origin；没开或地址取不出 origin 时为空。
    static std::wstring CurrentDevServerOrigin();
    std::string GetMediaOrigin();
    bool CanServeMedia() const { return mediaRequestedRegistered_; }

    // 设置虚拟主机映射（解决 file:// CORS 问题）
    HRESULT SetVirtualHostMapping(const std::wstring& hostName, const std::wstring& folderPath);
    
    // 清除虚拟主机映射（URL 覆盖时需要）
    HRESULT ClearVirtualHostMapping(const std::wstring& hostName);

    // ============================================
    // DWM 透明效果支持
    // ============================================
    
    // 设置 WebView 背景透明度（用于 DWM 效果穿透）
    HRESULT SetBackgroundTransparent(bool transparent);
    bool IsBackgroundTransparent() const { return isBackgroundTransparent_; }

    // 不透明背景所用的颜色的缺省值（#1e1e1e）。
    static constexpr COLORREF kDefaultOpaqueBackground = RGB(30, 30, 30);

    // 改不透明背景所用的颜色。当前已是不透明时立即生效，否则只记下，下次转为不透明时使用。
    HRESULT SetOpaqueBackgroundColor(COLORREF color);

    // 刷新 WebView 渲染（DWM 效果变更后调用）
    void RefreshForDwmEffect();

    // ============================================
    // 缩放控制 (DPI 适配)
    // ============================================
    
    // 设置缩放比例 (1.0 = 100%, 1.5 = 150%, etc.)
    HRESULT SetZoomFactor(double zoomFactor);
    
    // 获取当前缩放比例
    double GetZoomFactor() const;
    
    // 根据 DPI 自动调整缩放
    HRESULT SetZoomForDpi(int dpi);

    // 把 RasterizationScale 设为「窗口 DPI / 96 × Windows 文本大小」，并关掉 WebView2 自己的
    // 检测，与 WinUI 的 WebView2 控件一致：WebView2 的检测只跟踪显示器 DPI，不跟踪运行中的
    // 文本大小变化。controller 创建后、每次 Resize 与文本大小变化时调用；值没变时不写。
    void SyncRasterizationScale();

    // 页面 CSS 像素换成客户区物理像素的系数，即页面的 devicePixelRatio：RasterizationScale
    // 乘缩放倍数。controller 不可用时按窗口 DPI 乘缩放倍数。
    double GetPageScale() const;

    // 主题经 window.setZoom / resetZoom / setZoomForDpi 改过缩放后，偏好设置里的默认缩放不再动这个 WebView；
    // 覆盖只在本进程内有效，不写回偏好。
    void MarkZoomOverriddenByTheme() { zoomOverriddenByTheme_ = true; }
    bool IsZoomOverriddenByTheme() const { return zoomOverriddenByTheme_; }

    // ============================================
    // Visual Hosting 模式 - 鼠标输入转发
    // ============================================
    
    // 处理鼠标消息，返回 true 表示已处理，false 表示应交给 DefWindowProc
    bool HandleMouseMessage(UINT message, WPARAM wParam, LPARAM lParam);

    // 把宿主窗口以非客户区消息收到的鼠标输入转给页面，clientPt 为宿主客户区坐标。
    // 用于宿主答了 HTMAXBUTTON 的页面自绘按钮：页面照常收到 hover、按下与点击。
    // 修饰键与按键状态取自当前键盘状态，因为非客户区消息的 wParam 是命中码。
    // beginCapture 像客户区按下那样抓住鼠标，松开时的 WM_LBUTTONUP 经
    // HandleMouseMessage 转给页面并释放捕获。
    bool SendNonClientMouseInput(COREWEBVIEW2_MOUSE_EVENT_KIND kind, POINT clientPt,
                                 bool beginCapture);
    // 光标从客户区移到宿主自己转发的非客户区部件上时调用：丢掉客户区的离开跟踪，
    // 不向页面发 LEAVE，下一次客户区 WM_MOUSEMOVE 重新挂上跟踪。
    void ResetClientMouseTracking() { isTrackingMouse_ = false; }
    bool IsCapturingMouse() const { return isCapturingMouse_; }

    // ============================================
    // Visual Hosting 模式 - 触摸输入转发
    // ============================================

    // 处理手指的 WM_POINTER* 消息，让页面收到触摸而不是鼠标输入。返回 true 表示已处理，
    // 此时不能再交给 DefWindowProc，否则系统会另外合成鼠标消息。鼠标与笔返回 false。
    // 一次触摸从落下到抬起只走一条路径。落点在窗口边缘，或 hostOwns 对落点（客户区坐标）返回 true 时，
    // 整次触摸都由系统合成鼠标消息，窗口拖动等宿主逻辑照常处理
    bool HandleTouchMessage(UINT message, WPARAM wParam, const std::function<bool(POINT)>& hostOwns);

    // 页面最近一次收到的按下是否来自触摸。手指按下时没有鼠标键可供系统的拖动循环跟随，
    // 移动窗口与调整大小要改用 BeginTouchDrag
    bool LastPressWasTouch() const { return lastTouchPress_.has_value(); }

    // 让最近按下的手指拖动宿主顶级窗口，hit 为 HTCAPTION 时移动，为 HTLEFT 到 HTBOTTOMRIGHT 时调整大小。
    // 手指移动超过阈值后才开始，页面随即收到触摸取消；在此之前抬起，仍是页面上的一次点击。
    // 手指已经抬起时不起作用
    void BeginTouchDrag(int hit);

    // ============================================
    // Cursor 控制 (CompositionController 模式)
    //
    // 用法 (在 MainWindow / PopupWindow 的 WM_SETCURSOR 处理中):
    //     case WM_SETCURSOR:
    //         if (LOWORD(lParam) == HTCLIENT && webView_ &&
    //             webView_->ApplyCurrentCursor()) {
    //             return TRUE;
    //         }
    //         break;
    //
    // ApplyCurrentCursor 内部根据 cursorHidden_ 决定 SetCursor(nullptr) 还是
    // SetCursor(currentCursor_)。返回 true 表示已经处理光标,父窗口应直接
    // return TRUE; 返回 false 表示当前没有有效光标 (例如 WebView 未就绪),
    // 父窗口应回退到 DefWindowProc。
    // ============================================
    bool ApplyCurrentCursor();

    // 由 cursor.setHidden API 调用,显式控制客户区光标隐藏/显示。
    // 设为 true 后,所有 HTCLIENT 区域的 WM_SETCURSOR 都会被强制隐藏,
    // 不依赖 Chromium 的 CursorChanged 回调或 CSS cursor:none。
    //
    // 返回 true 表示状态实际发生了变化 (hidden 与之前不同),
    // 调用方可据此决定是否发射 cursor:hiddenChanged 事件。
    bool SetCursorHidden(bool hidden);
    bool IsCursorHidden() const { return cursorHidden_; }
    
    // 获取 CompositionController（用于 Visual Hosting）
    ICoreWebView2CompositionController* GetCompositionController() const { return compositionController_.get(); }

    // CompositionController3 exposes the drag-drop forwarding entry points used
    // by Visual Hosting. QI'd once and cached; null when the runtime predates it.
    ICoreWebView2CompositionController3* GetCompositionController3();

    // Origin of the document currently loaded, as scheme://host[:port].
    //
    // Read live from the WebView rather than from the configured start URL: a
    // window may have navigated elsewhere since creation. Empty when the WebView
    // is not ready or the source cannot be parsed, which callers must treat as
    // untrusted rather than as a match.
    std::wstring GetCurrentOriginNormalized();

    // ============================================
    // CSS app-region 查询 (用于 WM_NCHITTEST)
    // ============================================
    
    // 查询指定点的 CSS app-region 类型
    // 返回值: 0 = 无/客户区, 1 = drag区域, 2 = 不在WebView内
    int GetNonClientRegionAtPoint(POINT clientPt);

private:
    // controller 就绪时把偏好里的默认缩放（非 100% 时）应用到这个 WebView。
    void ApplyDefaultZoomPreference();

    HWND parentHwnd_ = nullptr;
    bool useVisualHosting_ = true;           // Visual Hosting 模式标记
    bool contentOnly_ = false;
    NewWindowRequestedHandler newWindowRequestedHandler_;
    WindowCloseRequestedCallback windowCloseRequestedCallback_;
    bool isBackgroundTransparent_ = false;   // 跟踪透明状态
    COLORREF opaqueBackground_ = kDefaultOpaqueBackground;  // 不透明状态下的背景色
    bool zoomOverriddenByTheme_ = false;     // 主题调过缩放 API，默认缩放偏好不再覆盖

    // WebView 输入焦点状态（用于决定是否让 fb2k 快捷键优先）
    std::atomic<bool> isWebInputFocused_{false};
    
    wil::com_ptr<ICoreWebView2Environment> environment_;
    wil::com_ptr<ICoreWebView2Controller> controller_;
    wil::com_ptr<ICoreWebView2> webview_;
    
    // ============================================
    // Visual Hosting 模式成员
    // ============================================
    wil::com_ptr<ICoreWebView2CompositionController> compositionController_;

    // Cached result of the CompositionController3 QI. The probed flag is set on
    // failure too, so an older runtime is not re-queried on every drag event.
    wil::com_ptr<ICoreWebView2CompositionController3> compositionController3_;
    bool compositionController3Probed_ = false;
    
    // DirectComposition 对象
    wil::com_ptr<IDCompositionDevice> dcompDevice_;
    wil::com_ptr<IDCompositionTarget> dcompTarget_;
    wil::com_ptr<IDCompositionVisual> dcompRootVisual_;
    wil::com_ptr<IDCompositionVisual> dcompWebViewVisual_;
    
    // 光标变化事件 token
    EventRegistrationToken cursorChangedToken_ = {};
    
    // 鼠标捕获状态
    bool isCapturingMouse_ = false;
    bool isTrackingMouse_ = false;

    // 窗口边缘留给宿主调整大小，不转发给页面
    bool IsOnWindowEdge(POINT clientPt) const;

    // 触摸状态
    struct TouchDrag {
        UINT32 pointerId = 0;
        int hit = 0;
        POINT startPointer = {};  // 屏幕坐标
        RECT startBounds = {};    // 开始拖动时的窗口矩形
        bool active = false;      // 已超过阈值，手指归宿主
    };
    bool SendTouch(UINT message, const POINTER_TOUCH_INFO& touch);
    // 替手指结束触摸：result 为 POINTER_FLAG_CANCELED 时页面收到取消，为 POINTER_FLAG_UP 时收到抬起
    void EndTouch(POINTER_TOUCH_INFO touch, POINTER_FLAGS result);
    void StartTouchDrag(const POINTER_TOUCH_INFO& touch);
    void MoveWindowByTouch(POINT pointer) const;
    std::map<UINT32, POINTER_TOUCH_INFO> touches_;  // 由页面处理的触摸，值为最近一次的输入
    std::optional<UINT32> lastTouchPress_;
    std::optional<TouchDrag> touchDrag_;

    // ============================================
    // Cursor 状态 (Visual Hosting 模式 - 客户区光标 source of truth)
    //
    // currentCursor_   — Chromium CursorChanged 最近一次提供的光标 handle,
    //                    供 MainWindow/PopupWindow 的 WM_SETCURSOR 拦截使用。
    // cursorHidden_    — 前端通过 cursor.setHidden(true) 显式设置的隐藏标志。
    //                    设为 true 时 WM_SETCURSOR 拦截器会 SetCursor(nullptr),
    //                    用于全屏播放器 idle 等场景 (CSS cursor:none 不可靠)。
    // ============================================
    HCURSOR currentCursor_ = nullptr;
    bool cursorHidden_ = false;
    
    struct SuspendState {
        std::atomic<bool> pageHidden{false};
        std::atomic<uint64_t> generation{0};
        std::atomic<bool> alive{true};
        std::atomic<bool> keepRunning{false};
        std::atomic<bool> suspended{false};
    };

    // pageHidden 由 SetVisible 维护，供生产侧可见性判定（IsPageHidden）使用。
    // 异步 TrySuspend 回调只捕获此共享状态和 COM 引用，不捕获 WebViewHost
    // 裸指针；析构先置 alive=false，使迟到回调安全退出。
    // 创建期的三个异步回调（环境就绪、两种 controller 创建完成）也靠它判断宿主
    // 是否还在：它们捕获了 this，进入回调先查 alive，宿主已析构就直接返回。
    std::shared_ptr<SuspendState> suspendState_ = std::make_shared<SuspendState>();

    MessageHandler messageHandler_;
    FocusChangedCallback focusChangedCallback_;
    NavigationCompletedCallback navigationCompletedCallback_;
    bool lastNavigationSuperseded_ = false;
    // 最近一次开始的导航已成功完成，当前文档里有引导脚本；导航开始时清除。F5 据此决定交不交给页面
    bool currentDocumentLoaded_ = false;
    InitFailure lastInitFailure_;

    // 记下失败并写一条带环境信息的 lifecycle 日志。
    void RecordInitFailure(const char* event, const char* stage, HRESULT hr);
    UINT64 latestNavigationId_ = 0;  // 最近一次 NavigationStarting 的导航 ID
    NavigationStartingCallback navigationStartingCallback_;
    DocumentReplacedCallback documentReplacedCallback_;
    ProcessFailedCallback processFailedCallback_;
    EventRegistrationToken gotFocusToken_ = {};
    EventRegistrationToken lostFocusToken_ = {};
    EventRegistrationToken processFailedToken_ = {};
    EventRegistrationToken acceleratorKeyPressedToken_ = {};
    EventRegistrationToken webMessageReceivedToken_ = {};
    // 虚拟主机 .js/.css 的 charset 修复（SetupCharsetFixForVirtualHost），与 artwork 协议的
    // WebResourceRequested 各用各的 token。
    EventRegistrationToken charsetResourceRequestedToken_ = {};

    // Artwork request lifecycle is independent from suspendState_. The three
    // WebView2 tokens are removed before controller close; navigation starting
    // is the only document-generation source.
    EventRegistrationToken artworkResourceRequestedToken_ = {};
    EventRegistrationToken artworkNavigationStartingToken_ = {};
    EventRegistrationToken navigationCompletedToken_ = {};
    artwork_request::ArtworkRequestLifecycle artworkLifecycle_;
    // DocumentStamp::hostSerial 的来源，构造时领取、之后不变。
    const std::uint64_t instanceSerial_ = NextInstanceSerial();
    static std::uint64_t NextInstanceSerial();
    artwork_instrumentation::ArtworkRequestInstrumentation artworkInstrumentation_;
    DWORD ownerThreadId_ = 0;
    void RemoveArtworkEventHandlers() noexcept;

    // Async worker, owned per WebViewHost instance.
    // Must be destroyed (DrainAll + join) before controller close.
    std::unique_ptr<artwork_worker::ArtworkWorkerQueue> artworkWorkerQueue_;
    // Shared alive-flag captured by async completion lambdas so they skip
    // WebViewHost member access after the host is destroyed.
    std::shared_ptr<std::atomic<bool>> artworkHostAlive_ =
        std::make_shared<std::atomic<bool>>(true);
    
    // 虚拟主机映射 (hostName -> folderPath) + charset 修复
    std::wstring virtualHostName_;
    std::wstring virtualHostFolderPath_;
    bool charsetFixRegistered_ = false;
    void SetupCharsetFixForVirtualHost();
    
    // 设置 WebView
    void SetupWebView();
    void SetupSettings();
    void RegisterMessageHandler();
    // 不可信页面发来的调用立即以 ORIGIN_DENIED 应答，免得页面干等超时；不带 id 的消息直接丢弃。
    void RejectUntrustedMessage(ICoreWebView2WebMessageReceivedEventArgs* args);
    void InjectBridgeScript();
    void InjectSdkBridgeScript();
    
    // Visual Hosting 初始化
    HRESULT InitializeDirectComposition();
    void SetupCursorHandling();
    void CleanupDirectComposition();

    // WebView2 进程崩溃处理（注册 add_ProcessFailed + 分级恢复 + 本地文件诊断日志）
    void SetupProcessFailedHandling();
    // 将崩溃诊断写入 profile 目录下的 webview_crash.log（不污染 fb2k console）
    static void WriteCrashLog(const std::string& line);
    
    // 安全: Origin 验证。IsOriginAllowed 给消息入口用，判不过时打日志；
    // IsSourceTrusted 只判定，origin 带回取到的来源（取不到时为空）。
    bool IsOriginAllowed(ICoreWebView2* webview);
    bool IsSourceTrusted(ICoreWebView2* webview, std::wstring& origin);

    // 登记一条宿主自己把这个 WebView 导航过去的来源：开发服务器、面板配置的 URL，
    // 以及打开者已信任的弹窗地址。页面自己跳到别处不经这里，所以不会获得信任。
    // 接受完整 URL 或 origin；取不出 http(s) origin 的输入被忽略。
public:
    void AddTrustedOrigin(const std::wstring& urlOrOrigin);
    // 宿主每次加载前端页面前清空登记，再登记这次要用的来源。改了面板网址、
    // 撤销允许或关掉开发服务器后，旧来源不会留到这个 WebView 销毁。
    void ResetTrustedOrigins();

private:
    std::vector<std::wstring> extraTrustedOrigins_;
    std::mutex extraTrustedOriginsMutex_;
    
    // fb2k:// 协议支持 - 高性能封面加载
    void SetupCustomProtocol();
    void SetupMediaProtocol();
    void ClearMediaRequests(bool removeHandler = false);
    void HandleMediaRequest(ICoreWebView2WebResourceRequestedEventArgs* args);
    std::shared_ptr<MediaRouteState> mediaRoute_;
    EventRegistrationToken mediaRequestedToken_{};
    bool mediaRequestedRegistered_ = false;
    
    // 使用预热环境创建 Controller
    void CreateControllerWithEnvironment(
        ICoreWebView2Environment* env,
        InitCallback callback,
        bool useCompositionController);
};
