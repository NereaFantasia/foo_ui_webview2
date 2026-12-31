#pragma once

// ============================================
// Security Configuration Access Functions
// ============================================
// 这些函数在 settings/AdvancedConfig.cpp 中定义，用于访问安全配置

namespace security_config {
    // DevTools 开关。IsDevToolsEnabled 在 Debug 构建恒为真；GetDevToolsSetting 是存储值，供偏好页显示与写回比对。
    // Developer 子页 Apply 时写入；新建 controller 时读取，改动后重启生效。首次读取时从旧 Advanced 键迁移。
    bool IsDevToolsEnabled();
    bool GetDevToolsSetting();
    void SetDevToolsEnabled(bool enabled);
    
    // CDP 远程调试开关 (MCP/AI Agent)。Developer 子页 Apply 时写入；环境创建时读取，改动后重启生效。
    // 首次读取时从旧 Advanced 键迁移。
    bool IsCdpRemoteEnabled();
    void SetCdpRemoteEnabled(bool enabled);

    // CDP 自动化 keep-alive：生效时托盘/最小化/锁屏不得将页面挂起
    // (visibilityState 保持 visible)。生效条件 = 本进程实际开启了 CDP 端口
    // (环境创建期快照) && keep-alive 子开关。
    bool IsAutomationKeepAliveActive();

    // 由 WebViewEnvironment 在注入 --remote-debugging-port 的同一分支调用,
    // 一次性置位本进程 CDP 端口快照。配置值运行期可改但端口需重启,
    // keep-alive 判定必须绑定真实端口状态而非配置实时值。
    void NoteCdpPortOpenedThisProcess();

    // 主窗口隐藏（最小化/托盘/锁屏）时是否用 TrySuspend 冻结 renderer，默认关闭。
    // 开启时页面脚本停到窗口恢复；关闭时页面隐藏但继续运行，只把
    // MemoryUsageTargetLevel 设为 Low。每次隐藏或恢复时读取，Performance 子页 Apply 时写入
    bool IsDeepSuspendEnabled();
    void SetDeepSuspendEnabled(bool enabled);
    
    // 是否把组件自身的例行消息写入控制台，默认开启。关闭后只写入报告问题的行；每行实时读取。
    bool AreRoutineMessagesEnabled();

    // 本地网络访问开关
    bool IsLocalNetworkAccessAllowed();
    
    // 允许 HTTP 明文连接
    bool IsInsecureHttpAllowed();

    // 允许自签 / 无效 TLS 证书 (fb.http.* 用,每请求还需 opt-in)
    bool IsInsecureTlsAllowed();

    // 上面三个开关对应的高级设置条目。它们决定页面能否跳过安全检查，只能由用户在首选项中修改，
    // config.setAdvancedConfigValue 写入时以 PERMISSION_DENIED 失败
    bool IsPageWriteProtectedAdvancedEntry(const GUID& guid);
    
    // 后台模式开关。启动时由后台服务读取，改动后需重启；Window 子页 Apply 时写入。
    bool IsBackgroundModeEnabled();
    void SetBackgroundModeEnabled(bool enabled);
    
    // HMR 开发服务器开关与 URL。Developer 子页 Apply 时写入；每次加载前端与来源校验时读取，
    // 改动在下一次加载页面时生效，不需要重启。首次读写时从旧 Advanced 键迁移。
    // GetDevServerUrl 返回静态缓冲的指针，到下一次调用前有效。
    bool UseDevServer();
    const char* GetDevServerUrl();
    void SetDevServerUrl(const char* url);
    void SetUseDevServer(bool use);
}
