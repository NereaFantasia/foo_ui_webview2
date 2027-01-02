#pragma once
#include "pch.h"
#include "window/WindowActivationPolicy.h"
#include "core/WebViewPanel.h"
#include "window/WindowChromeApplier.h"
#include "window/WindowChromeState.h"
#include "window/WindowShellBase.h"
#include <functional>

// ============================================
// 弹出窗口类 - 多窗口系统
// 继承 WebViewPanel 获得完整的 WebView2 + BridgeCore + 全部 API 能力
// ============================================
class PopupWindow : public WebViewPanel, public WindowShellBase {
public:
    struct DragRegion {
        int x, y, width, height;
    };

    struct PopupBehavior {
        bool showInTaskbar = false;
        bool showInAltTab = false;
        bool keepVisibleOnShowDesktop = false;
        bool allowMinimize = false;
        std::string owner = "none"; // "none" | "main"
        bool noActivate = false;
    };

    struct PopupBackdropPolicy {
        std::string activeEffect = "inherit";   // inherit | none | mica | acrylic
        std::string inactiveEffect = "inherit"; // inherit | none | mica | acrylic
        bool darkMode = true;
        bool reapplyOnActivate = false;
    };

    struct CreateParams {
        std::string url;           // 相对路由，如 "/mini-player"
        int width = 400;
        int height = 300;
        int x = CW_USEDEFAULT;     // 屏幕坐标，CW_USEDEFAULT 居中
        int y = CW_USEDEFAULT;
        std::string title = "";
        bool resizable = true;
        bool alwaysOnTop = false;
        bool showInTaskbar = false; // true = 独立任务栏按钮
        int minWidth = 200;
        int minHeight = 150;
        int maxWidth = 0;          // 0 = 无限制
        int maxHeight = 0;
        bool frame = true;         // false = 无标题栏（自定义标题栏由前端实现）
        bool transparent = false;  // true = WebView 背景透明（DWM 效果穿透）
        bool clickThrough = false; // true = 鼠标穿透窗口（桌面歌词等场景）
        bool beforeClose = false;  // true = 关闭时走异步 beforeClose 流程，false = 立即关闭
        bool trustAbsoluteUrl = false; // url 是 http(s) 绝对地址且打开它的页面已信任该来源时为 true，弹窗页面才能调用桥

        // 子窗口（window/ChildWindowRequest.h）：WebView 交给打开者的 window.open，内容由打开者写入。
        // url 是完整的请求地址，原样放进 window:popupOpened，打开者据此认出窗口
        bool childContent = false;
        bool childModal = false;                  // 显示期间禁用归属窗口
        HWND childOpener = nullptr;               // 打开者页面的 HWND
        std::wstring childVirtualHostDirectory;   // 打开者的模板目录，空串不建虚拟主机映射

        // 扩展策略（向后兼容）
        bool hasShowInTaskbar = false;
        bool hasProfile = false;
        bool hasBehavior = false;
        bool hasBackdropPolicy = false;
        std::string profile = "";      // "standard" | "miniPlayer" | "desktopLyrics"
        json behavior = json::object();
        json backdropPolicy = json::object();
    };
    
    PopupWindow();
    ~PopupWindow();
    
    // 创建弹出窗口
    // @param params 创建参数
    // @param windowId 窗口 ID（由 WindowManager 分配）
    // @param ownerHwnd 父窗口句柄（MainWindow 的 HWND）
    HWND Create(const CreateParams& params, const std::string& windowId, HWND ownerHwnd);
    
    // 销毁窗口（跳过 beforeClose，直接销毁）
    void Destroy();
    
    // 获取创建参数
    const CreateParams& GetCreateParams() const { return createParams_; }

    // 子窗口：在 Create 之前交入 NewWindowRequested 的参数与 deferral。WebView 就绪后交给
    // window.open；窗口先销毁或 WebView 创建失败时拦下请求并完成 deferral
    void SetPendingNewWindow(wil::com_ptr<ICoreWebView2NewWindowRequestedEventArgs> args,
                             wil::com_ptr<ICoreWebView2Deferral> deferral) {
        pendingNewWindowArgs_ = std::move(args);
        pendingNewWindowDeferral_ = std::move(deferral);
    }

    // 关闭 opener 页面打开的全部子窗口（投递 WM_CLOSE）。按窗口属性查找，不碰 WindowManager 的锁：
    // 它在 WindowManager::Shutdown 持锁销毁窗口的途中也会被调用
    static void CloseChildWindowsOf(HWND opener);

    // 窗口矩形（屏幕坐标，物理像素）不在任何显示器上时，把 x、y 挪进离它最近的显示器的工作区
    static void KeepOnScreen(int& x, int& y, int width, int height);

    // 获取策略信息
    json GetPopupBehaviorInfo() const;
    // 填 window.getPopupBehavior / setPopupBehavior 的回包或 window:behaviorChanged 的载荷里的
    // 预设、覆盖项与生效行为。三者由同一份声明生成、字段相同，共用这一处，方法与事件才不会对同一个
    // popup 说出两样话。windowId 由调用方填。
    template <class Out>
    void FillPopupBehavior(Out& out) const {
        out.profile = profile_;
        out.behavior.clear();
        if (behaviorOverrides_.is_object()) {
            for (auto it = behaviorOverrides_.begin(); it != behaviorOverrides_.end(); ++it) {
                out.behavior[it.key()] = it.value();
            }
        }
        out.resolvedBehavior.showInTaskbar = resolvedBehavior_.showInTaskbar;
        out.resolvedBehavior.showInAltTab = resolvedBehavior_.showInAltTab;
        out.resolvedBehavior.keepVisibleOnShowDesktop = resolvedBehavior_.keepVisibleOnShowDesktop;
        out.resolvedBehavior.allowMinimize = resolvedBehavior_.allowMinimize;
        out.resolvedBehavior.owner = resolvedBehavior_.owner;
        out.resolvedBehavior.noActivate = resolvedBehavior_.noActivate;
    }
    // GetBackdropPolicyInfo() — declared in WindowShellBase override section below
    json GetResolvedBehavior() const;
    json GetResolvedBackdropPolicy() const;
    const std::string& GetProfile() const { return profile_; }

    // ========== 菜单覆盖面支持（self-drawn-menu，显式接口）==========
    // 抑制 window:popupOpened / window:popupClosed 生命周期广播（菜单覆盖面专用，
    // 避免污染用户窗口事件流；普通 popup 默认 false，零影响）。
    void SetSuppressLifecycleBroadcast(bool v) { suppressLifecycleBroadcast_ = v; }
    // 设置 dismiss 回调（菜单覆盖面专用）：失焦(WM_ACTIVATE/WM_ACTIVATEAPP)或 Esc 时触发请求关闭。
    // 默认空 -> 普通 popup 行为不变（显式接口，不依赖 profile 字符串隐式分支）。
    // other = 失活消息报告的对端窗口（WM_ACTIVATE 的 lParam）；WM_ACTIVATEAPP（跨进程失活，
    // lParam 是线程 id）与 Esc 无对端，传 nullptr。host 判定"内部交接 vs 真实失焦"必须用
    // other：失活消息的同步处理期间，同进程激活转移尚未完成，GetForegroundWindow() 仍返回
    // 失活窗口自己，不可作判据（实锤见 2026-08-13 dismiss 链取证：外点击宿主时
    // fg=菜单窗自身而 other=主窗，三次全被误判成内部腾挪，菜单常驻）。
    void SetMenuDismissCallback(std::function<void(const std::string&, HWND)> cb) { menuDismissCallback_ = std::move(cb); }
    // Windows 11 DWM 圆角偏好取值（DWMWCP_*），供逐窗口覆盖的调用方使用，
    // 避免在 host 侧散落裸数字。
    static constexpr DWORD kCornerRound = 2;       // DWMWCP_ROUND
    static constexpr DWORD kCornerRoundSmall = 3;  // DWMWCP_ROUNDSMALL
    // 逐窗口覆盖 DWM 圆角偏好（默认无覆盖 = 维持 frameless→ROUND / 有帧→DEFAULT 现状）。
    // 覆盖值立即生效（角偏好变更无需帧重组），并被后续 ApplyFramelessState 消费，
    // 因为该函数有 framelessDwmApplied_ 短路守卫，不能指望它被重跑。
    // WS_POPUP 模式窗口无 DWM 帧，覆盖对其无意义，直接跳过。
    void SetCornerPreferenceOverride(DWORD dwmwcp);

    // Apply a client-area input/clipping region from physical-pixel rectangles.
    // This generic popup capability does not define system-backdrop visual
    // correctness; callers requiring isolated DWM material use tight HWNDs.
    bool SetContentRegionRects(const std::vector<RECT>& rects);
    bool ClearContentRegion();
    bool UpdateCompatibilityBackdropEffect(const std::optional<std::string>& effect,
                                           const std::optional<bool>& darkMode,
                                           bool clearBlur, bool forceRefresh = true);
    bool UpdateCompatibilityBlur(bool enabled, bool forceRefresh = true);
    bool UpdateCompatibilityDarkMode(bool enabled, bool forceRefresh = true);
    bool UpdateCompatibilityTransparentBackground(bool transparent, bool forceRefresh = true);

    // 运行时更新策略
    bool UpdatePopupBehavior(const std::string& profile, bool hasProfile,
                             const json& behaviorPatch, bool hasBehaviorPatch,
                             std::string& error);
    bool UpdateBackdropPolicy(const json& backdropPolicyPatch, std::string& error);
    
    // ========== beforeClose 异步关闭机制 ==========
    
    // 前端取消关闭
    void CancelClose();
    
    // 前端确认关闭
    void ConfirmClose();
    
    // 是否正在等待关闭确认
    bool IsPendingClose() const { return pendingClose_; }
    
    // ========== 运行时标题栏控制 ==========
    
    // 动态切换无标题栏模式
    // @param frameless true=移除标题栏, false=恢复标题栏
    void SetFrameless(bool frameless);
    
    // 获取当前是否无标题栏
    bool IsFrameless() const override { return !createParams_.frame; }

    // ========== 鼠标穿透控制 ==========
    
    // 设置鼠标穿透状态（运行时动态切换）
    void SetClickThrough(bool enabled);
    
    // 获取当前鼠标穿透状态
    bool IsClickThrough() const { return clickThrough_; }

    // ========== 鼠标穿透交互热区 ==========

    // 设置 click-through 交互热区（物理像素坐标，由 API 层转换）
    void SetClickThroughExcludeRegions(const std::vector<RECT>& regions);
    // 清空 click-through 交互热区
    void ClearClickThroughExcludeRegions();
    // 判断物理像素坐标是否位于任一交互热区内
    bool IsPointInExcludeRegion(POINT ptPhysical) const;
    // 获取当前交互热区数量
    size_t GetExcludeRegionCount() const { return clickThroughExcludeRegions_.size(); }

    // ========== WindowShellBase 实现 ==========
    std::string GetShellWindowId() const override;
    WindowKind GetWindowKind() const override;
    HWND GetShellHwnd() const override;
    WindowShellCapabilities GetCapabilities() const override;
    WindowShellSnapshot GetShellSnapshot() const override;
    json GetBackdropPolicyInfo() const override;
    bool PatchBackdropPolicy(const json& policyPatch, std::string& error) override;
    void PatchFrameless(bool frameless) override;
    void RefreshChrome() override;
    bool PatchCompatibilityBackdrop(const std::optional<std::string>& effect,
                                    const std::optional<bool>& darkMode,
                                    bool clearBlur, bool forceRefresh = true) override;
    bool PatchCompatibilityBlur(bool enabled, bool forceRefresh = true) override;
    bool PatchCompatibilityDarkMode(bool enabled, bool forceRefresh = true) override;
    bool PatchCompatibilityTransparency(bool transparent, bool forceRefresh = true) override;
    bool IsFullscreen() const override;
    void NotifyFullscreenChanged(bool isFullscreen) override;
    void SetFullscreenFlag(bool isFullscreen) override;
    bool IsActive() const override;

    // ========== 尺寸约束（单位：DIP，运行时可变） ==========
    //
    // 这些值曾只存在于 createParams_（创建期不可变），运行时无法修改。
    // 现提升为独立的可变字段，createParams_ 只作为初始值来源。
    void SetMinSizeDip(int widthDip, int heightDip) override;
    void GetMinSizeDip(int& widthDip, int& heightDip) const override {
        widthDip = minWidthDip_;
        heightDip = minHeightDip_;
    }
    void SetMaxSizeDip(int widthDip, int heightDip) override;
    void GetMaxSizeDip(int& widthDip, int& heightDip) const override {
        widthDip = maxWidthDip_;
        heightDip = maxHeightDip_;
    }
    bool SetResizableShell(bool resizable) override;
    bool IsResizableShell() const override { return resizable_; }

    // 依当前 min/max 约束校正窗口尺寸。
    // 约束变化后已存在的窗口尺寸不会被系统自动纠正，需主动 revalidate。
    void RevalidateSizeAgainstConstraints();

    // ========== 标题栏/拖拽区域 ==========
    static constexpr int DEFAULT_TITLEBAR_HEIGHT = 32;
    int GetTitlebarHeight() const { return titlebarHeight_; }
    void SetTitlebarHeight(int height);
    void SetDragRegions(const std::vector<DragRegion>& regions);
    void ClearDragRegions();
    void SetNoDragRegions(const std::vector<DragRegion>& regions);
    void ClearNoDragRegions();

protected:
    // Pooled surfaces may delegate visibility to their host instead of navigation completion.
    virtual bool OwnsStartupVisibility() const { return true; }
    bool HostsOpenerContent() const override { return createParams_.childContent; }
    void OnWebViewInitFailed() override;
    void OnWebViewReady() override;
    void OnNavigationCompleted(bool success) override;
    void OnTopLevelDocumentReplaced() override;
    void OnWindowReadySignal(const std::string& source) override;
    bool LoadFallbackFrontendPage() override;

private:
    CreateParams createParams_;
    HWND ownerHwnd_ = nullptr;
    bool isMaximized_ = false;  // 用于 WM_NCCALCSIZE 最大化边距调整
    bool isMinimized_ = false;
    bool isActive_ = true;
    bool restoreFromMinimizePending_ = false;
    int titlebarHeight_ = DEFAULT_TITLEBAR_HEIGHT;

    // 尺寸约束与可调整性的运行时状态（单位：DIP）。
    // 初值在 Create() 中从 createParams_ 复制；此后二者可能分歧，
    // 消费端（WM_GETMINMAXINFO / 样式计算）一律读这些字段，勿读 createParams_。
    int minWidthDip_ = 200;
    int minHeightDip_ = 150;
    int maxWidthDip_ = 0;   // 0 = 无限制
    int maxHeightDip_ = 0;
    bool resizable_ = true;

    // 最小化期间收到的约束变更被推迟到恢复后执行。
    // 对 iconic 窗口调 SetWindowPos 会改写还原态几何，故不能就地校正。
    bool pendingConstraintRevalidate_ = false;

    // 交互改尺寸时只保留过密通知中的最后一个，避免 WebView 边界更新排队。
    bool interactiveSizingActive_ = false;
    bool hasPendingInteractiveResize_ = false;
    RECT pendingInteractiveResizeBounds_ {};
    LONGLONG lastInteractiveResizeQpc_ = 0;
    static constexpr UINT_PTR RESIZE_COALESCE_TIMER_ID = 4;
    static constexpr DWORD RESIZE_COALESCE_TRAILING_MS = 10;
    static constexpr double RESIZE_COALESCE_MIN_INTERVAL_MS = 8.0;

    std::vector<DragRegion> dragRegions_;
    std::vector<DragRegion> noDragRegions_;
    mutable std::mutex regionsMutex_;

    std::optional<DWORD> cornerPreferenceOverride_;  // 逐窗口圆角覆盖（空=按帧模式取默认值）
    bool framelessDwmApplied_ = false;  // ApplyFramelessState 短路守卫（与 MainWindow 对齐）
    bool lastFrameMarginExtended_ = false; // frame:true 时是否已应用 1px DWM 帧扩展
    bool usePopupStyle_ = false;           // frame=false + transparent + no-effect → WS_POPUP 模式
    bool clickThrough_ = false;            // 鼠标穿透运行时状态（请求态）
    bool overlayIntent_ = false;           // 曾进入 clickThrough 模式（overlay 意图，永不激活）
    HWND lastForegroundBeforeClick_ = nullptr;  // WM_MOUSEACTIVATE 时保存的前台窗口（用于还原）
    window_activation::Interaction activationInteraction_;
    window_activation::Undo pendingActivationUndo_;
    HWND pendingActivationRestore_ = nullptr;
    window_activation::Reference activationRestoreReference_;
    window_activation::Reference pendingActivationRestoreReference_;
    UINT_PTR pendingActivationUndoId_ = 0;
    void RecordActivationInteraction();
    void ScheduleActivationUndo(HWND target);
    // 自定义拖拽循环（仅 overlay popup 启用：noActivate / overlayIntent）
    // 普通 popup 走 SendMessage(WM_NCLBUTTONDOWN HTCAPTION) → DefWindowProc → SC_MOVE，
    // 但 SC_MOVE modal loop 内部会调 SetForegroundWindow(self) 强制激活，
    // 即使 WS_EX_NOACTIVATE 也会被程序调用绕过；popup 因 WS_EX_NOACTIVATE 又被踢出后，
    // 系统选择同进程下一个可激活窗口 = main，导致主 fb2k 窗口被前置覆盖外部应用。
    // overlay popup 改用 SetCapture + WM_MOUSEMOVE + SetWindowPos NOACTIVATE 自定义拖拽，
    // 完全绕过 DefWindowProc 的 SC_MOVE 路径，根除激活链。
    bool isOverlayDragging_ = false;
    POINT overlayDragStartCursor_ {};   // 拖拽起点光标屏幕坐标
    POINT overlayDragStartWindow_ {};   // 拖拽起点窗口左上角屏幕坐标
    int overlayResizeHit_ = HTNOWHERE;
    POINT overlayResizeStartCursor_ {};
    RECT overlayResizeStartBounds_ {};
    static constexpr UINT_PTR OVERLAY_RESIZE_TIMER_ID = 5;
    static constexpr DWORD OVERLAY_RESIZE_POLL_MS = 10;
    bool BeginOverlayResize(WPARAM hit);
    bool HandleOverlayResize(UINT message);
    void UpdateOverlayResize();
    void EndOverlayResize();
    bool clickThroughEffective_ = false;     // 当前原生样式是否处于穿透（生效态）
    // WebView2 子 HWND 子类化（拦截 Chromium 内部的 WM_MOUSEACTIVATE）
    // 当点击 WebView2 内可交互元素时，WM_MOUSEACTIVATE 发到的是 Chromium 子 HWND
    // （Chrome_WidgetWin_*），而非 popup 顶层窗口。popup 顶层已有的 MA_NOACTIVATE
    // 拦截器无法收到这条消息，Chromium 默认返回 MA_ACTIVATE 导致激活链绕过 NOACTIVATE。
    // 子类化子 HWND 后，在该层也拦截 WM_MOUSEACTIVATE → MA_NOACTIVATE，根除激活链。
    // 注意：Visual Hosting 模式下 WebView2 不创建子 HWND，子类化拦截不适用，
    // 改用 MoveFocusRequested 拦截。
    HWND webViewChildHwnd_ = nullptr;       // WebView2 内部最外层子 HWND
    UINT_PTR webViewSubclassId_ = 0;        // SetWindowSubclass 的 uIdSubclass
    static LRESULT CALLBACK WebViewSubclassProc(HWND hwnd, UINT msg,
        WPARAM wParam, LPARAM lParam, UINT_PTR uIdSubclass, DWORD_PTR dwRefData);
    void InstallWebViewSubclass();           // 在 OnWebViewReady 中调用（仅标准 Controller 模式）
    void RemoveWebViewSubclass();            // 在 OnDestroy 中调用

    // WebView2 MoveFocusRequested 拦截（阻止 Chromium 内部焦点移交）
    // Visual Hosting 模式下，Chromium 处理 WM_LBUTTONDOWN 时会触发焦点转移请求，
    // 导致 SetForegroundWindow → 主窗口被激活。拦截 MoveFocusRequested 并标记 Handled，
    // 阻止 WebView2 的默认焦点移交行为。
    EventRegistrationToken moveFocusRequestedToken_ = {};
    void InstallMoveFocusGuard();            // 在 OnWebViewReady 中调用
    void RemoveMoveFocusGuard();             // 在 OnDestroy 中调用

    std::vector<RECT> clickThroughExcludeRegions_;  // 交互热区（物理像素，已按 DPI 缩放）
    bool wasHovering_ = false;               // hover 去重标志（仅在状态变化时发射事件）
    static constexpr UINT_PTR HOVER_TIMER_ID = 3;
    static constexpr DWORD HOVER_POLL_MS = 16;  // ~60fps（原 80ms，缩短以减少非热区可交互窗口期）

    // 策略状态
    bool hasProfile_ = false;
    std::string profile_ = "legacy";
    // 菜单覆盖面支持成员（self-drawn-menu）
    bool suppressLifecycleBroadcast_ = false;
    std::function<void(const std::string&, HWND)> menuDismissCallback_;
    json behaviorOverrides_ = json::object();
    json backdropPolicyOverrides_ = json::object();
    WindowChromeCompatibilityOverrides chromeCompatibilityOverrides_;
    ResolvedWindowChromeState resolvedChromeState_;
    PopupBehavior resolvedBehavior_;
    PopupBackdropPolicy resolvedBackdropPolicy_;
    std::string lastBackdropMode_;
    std::string lastBackdropEffect_;
    bool chromeBackdropBroadcastReady_ = false;
    
    // 子窗口状态
    wil::com_ptr<ICoreWebView2NewWindowRequestedEventArgs> pendingNewWindowArgs_;
    wil::com_ptr<ICoreWebView2Deferral> pendingNewWindowDeferral_;
    bool childHandedOff_ = false;
    bool modalOwnerAcquired_ = false;
    void HandOffChildWebView();
    void AbandonPendingNewWindow();
    void ReleaseModalOwner();

    // beforeClose 状态
    bool pendingClose_ = false;
    static constexpr UINT_PTR CLOSE_TIMER_ID = 1;
    static constexpr DWORD CLOSE_TIMEOUT_MS = 3000;
    
    // 启动 reveal 状态机
    bool startupRevealPending_ = true;
    bool startupNavigationCompleted_ = false;
    bool startupReadySignaled_ = false;
    bool startupRevealCommitted_ = false;
    bool startupRevealSettling_ = false;
    bool needsAuthoritativeChromeReapply_ = false;
    static constexpr UINT_PTR STARTUP_REVEAL_TIMER_ID = 2;
    static constexpr DWORD STARTUP_REVEAL_TIMEOUT_MS = 1500;
    static constexpr UINT WM_DEFERRED_CHROME_REAPPLY = WM_APP + 0x53;
    static constexpr UINT WM_DEFERRED_SURFACE_CONVERGE = WM_APP + 0x54;
    
    // 窗口类
    static constexpr wchar_t CLASS_NAME[] = L"foo_ui_webview2_PopupWindow";
    static bool classRegistered_;
    static bool RegisterWindowClass();
    
    // 窗口过程
    static LRESULT CALLBACK WindowProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam);
    LRESULT HandleMessage(UINT msg, WPARAM wParam, LPARAM lParam);
    LRESULT OnNcHitTest(LPARAM lParam);
    // 客户区坐标处按下左键是否拖动窗口：CSS app-region、setDragRegions 或默认标题栏高度内
    bool IsDragPoint(POINT pt);
    bool HandleDragAreaMouse(UINT msg, WPARAM wParam, LPARAM lParam);
    
    // 消息处理
    void OnCreate();
    void OnClose();
    void OnDestroy();
    void OnSize(int width, int height);
    bool CoalesceInteractiveResize(const RECT& clientRect);
    void FlushPendingInteractiveResize();
    void OnActivate(WPARAM wParam);
    
    // 构建导航 URL；viaDevServer 为 false 时相对地址落到本地模板的虚拟主机下
    std::wstring BuildNavigationUrl(bool viaDevServer) const;

    // 按来源提交弹窗页面的导航，成功提交时记下页面来源
    bool NavigateToPage(bool viaDevServer);

    // 策略处理
    void InitializePolicyState();
    WindowChromeBaseState BuildChromeBaseState() const;
    WindowChromeStandardState BuildChromeStandardState() const;
    WindowChromeDerivedState BuildChromeDerivedState() const;
    WindowChromeApplyHooks BuildChromeApplyHooks();
    bool ApplyResolvedChrome(bool forceRefresh);
    void ApplyFramelessState(bool frameless);
    void ResolvePolicies();
    void ApplyResolvedBehaviorToStyles(DWORD& style, DWORD& exStyle) const;
    void ApplyResolvedBehaviorRuntime();
    bool ApplyBackdropForActivation(bool active, bool forceRefresh);
    void ApplyBackdropEffect(const std::string& effect, bool forceRefresh);
    bool CanBroadcastBackdropStateChanged() const;
    void BroadcastBehaviorChanged() const;
    void BroadcastBackdropStateChanged(bool active, const std::string& mode,
                                       const std::string& effect) const;
    void TraceWindowPhase(const char* phase,
                          const char* active = nullptr,
                          const char* forceRefresh = nullptr,
                          const char* effect = nullptr,
                          const char* previousEffect = nullptr,
                          const char* extra = nullptr) const;
    // ActivationEvidence 诊断日志：与 MainWindow.cpp 中 [ActivationEvidence] 同口径，
    // 用于追踪 WebView2 mousedown → SetForegroundWindow → 主窗口被前置的焦点链。
    // 仅对 noActivate / overlayIntent / clickThrough 类 popup 输出，避免日志噪声。
    void EmitActivationEvidence(const char* phase, const std::string& extra = std::string()) const;
    const char* GetTraceEffect(bool active) const;
    json BuildResolvedBehaviorJson() const;
    json BuildResolvedBackdropPolicyJson() const;
    static std::string NormalizeProfile(const std::string& profile);
    static std::string NormalizeEffect(const std::string& effect, bool allowSystem, const std::string& fallback);
    bool IsPointInDragRegion(int clientX, int clientY) const;
    bool IsPointInNoDragRegion(int clientX, int clientY) const;
    void UpdateClickThroughEffective();  // 根据光标位置刷新有效穿透样式
    void TryCommitStartupReveal();
    void ArmStartupFallbackTimer();
    void RefreshStartupRevealSurface();
    bool ReapplyNativeChromeAfterStartupReveal();
    bool EnsureAuthoritativeNativeChrome(const char* reason);
    bool EnsureSurfaceConvergedAfterNativeFrame(const char* reason);
    void LogSurfaceDiagnostics(const char* phase) const;
    void MaybeCommitStartupRevealAfterChromeReady(const char* reason);
    bool IsStartupRevealChromeReady() const;
};
