#pragma once
#include "pch.h"
#include "utils/Encoding.h"
#include <nlohmann/json.hpp>
#include <atomic>
#include <chrono>
#include <functional>
#include <memory>
#include <unordered_map>
#include <vector>
#include <mutex>

using json = nlohmann::json;

class WebViewHost;
class BridgeCore;

namespace api::detail {
struct Registrar;
}

// API handler function type
using ApiHandler = std::function<json(const json& params)>;

// ============================================
// 路径安全层级 — 统一权限架构
// ============================================
enum class SecurityLevel {
    None,       // 无路径参数 / 不需要路径校验
    Read,       // ValidatePath (文件系统只读)
    Write,      // ValidateWritePath (严格写白名单: profile/temp)
    MediaRead,  // ValidateMediaAccess (读 + 媒体库/播放列表上下文信任)
    MediaWrite, // ValidateMediaWriteAccess (写受信媒体上下文; 无非系统盘放行)
    FileWrite,  // ValidateFileWriteAccess (通用文件写: 写白名单、用户目录、监视目录、非系统盘)
    FileRemove  // ValidateFileRemoveAccess (删除或移走: FileWrite, 用户文件夹本身及包含它的文件夹除外)
};

// 路径参数校验规格
struct PathSecuritySpec {
    std::string paramKey;          // JSON params 中的 key (e.g. "path", "saveTo")
    SecurityLevel level;           // 校验层级
    bool isArray = false;          // 参数是否为数组 (e.g. "paths": [...])
    std::string nestedKey;         // 嵌套 key (e.g. items[].path → nestedKey = "path")
    bool skipInvalid = false;      // 数组模式: 跳过无效路径而非 fail-fast (逐条校验用)
    // 嵌套模式: 元素也可以直接是路径字符串（handles[] 收 "path" 或 { path, subsong }）；
    // 既不是字符串、也不带字符串 nestedKey 的元素不带路径，不校验，交给 handler 计入无效项
    bool stringElements = false;
    std::string validationReason;  // 形状或路径校验失败时，方法约定的 details.reason
};

// 路径校验结果
struct ValidationResult {
    bool success = true;
    std::string errorMsg;
    std::vector<size_t> skippedIndices;  // skipInvalid 模式: 被跳过的数组下标（升序），wrapper 据此从参数里去掉
    bool shapeError = false;       // true 表示参数形状/类型失败而非路径安全拒绝，wrapper 据此选错误码
};

// 校验单个路径参数（按 spec 规格提取参数、展开变量、调用对应 PathSecurity 层级）
// 实现在 BridgeCore.cpp 中
ValidationResult ValidatePathParam(const json& params,
                                   const PathSecuritySpec& spec,
                                   const std::string& methodName);

// ============================================
// 延迟响应管线 — DeferredResponder
// ============================================
//
// 常规 handler 在主线程内返回 json，HandleMessage 就地回包。大结果集查询要把重活
// 挪到 CPU worker，回包时机因此晚于 handler 返回：deferred handler 不返回结果，而是
// 收下一个可拷贝的轻句柄，在任意线程、任意时刻回包一次。
//
// 不变量 —— 每请求恰好一次响应：
//   · 漏响应 = 页面侧落到 30s 超时兜底（webview/BridgeBootstrapScript.inl 的 Request timeout），表现为
//     假死并掩盖真因；worker 段的未捕获异常会被线程池静默吞掉，故 handler 的 worker
//     段必须自带顶层 try/catch。
//   · 重复响应 = 第二包带同一 id 回到已 resolve 的 Promise，静默丢失。
// 三条通道共用一道 CAS 闸门，判定点恒在主线程（投递取 inMainThread2，选型与两分支
// 语义见 PostGated 实现处注释），故多个 worker 线程同时回包也只有一个能穿过。
class DeferredResponder {
public:
    // 直写通道：resultJsonUtf8 必须是调用方已序列化好的合法 JSON 值文本
    // （约定同 BridgeCore::SendResponseRaw）。
    void SendRaw(std::string resultJsonUtf8) const;

    // DOM 通道：语义与同步 handler 的返回值等价，move 进信封。
    void SendJson(json result) const;

    // 框架级错误信封（type/id/error/code）。API 自身的业务失败**不**走这里——那应当
    // 用 SendJson 返回 {success:false,...} 正常响应体，与同步路径形状一致；本通道只
    // 用于框架兜底（handler 未捕获异常等）。
    // @param errorCode 必须是静态存储期字符串（ApiErrorCode:: 常量或字面量）：句柄跨
    //                  线程只带指针，临时 std::string 的 c_str() 会在投递途中失效。
    void SendError(std::string message, const char* errorCode = "",
                   std::string method = "") const;

    // 在主线程为长时间读取启用等待通知。完成和取消都必须回包，页面才会停止等待
    void KeepPageWaiting() const;

private:
    friend class BridgeCore;

    struct State {
        BridgeCore* bridge = nullptr;   // 分发本请求的 bridge（生命周期见 .cpp 注释）
        std::string id;                 // 空串 = 通知型调用，三条通道一律静默丢弃
        WebViewHost* target = nullptr;  // nullptr = 走 bridge 默认 webView_
        std::function<bool()> isCurrentDocument;
        std::atomic<bool> responded{false};
        // 慢调用日志用：主线程分发时填写，闸门放行时据此算出页面等到回包的总耗时。
        std::string method;
        std::string pathArgument;
        std::chrono::steady_clock::time_point dispatchedAt{};
        UINT_PTR pendingTimer = 0;  // 仅在主线程读写
    };

    DeferredResponder(BridgeCore* bridge, std::string id, WebViewHost* target);

    // 三条通道共用的投递骨架：主线程执行点上过 PassGate，通过才执行 dispatch。
    void PostGated(std::function<void(const State&)> dispatch) const;

    // 主线程先复查原文档，再依次执行通知型丢弃、恰好一次闸门和 target 存活守卫；
    // 返回 false 表示丢弃本次回包。
    static bool PassGate(State& state);

    std::shared_ptr<State> state_;
    // 进入业务 handler 前设定，之后不再改动，随句柄副本传到回包线程。
    std::size_t skippedPaths_ = 0;
};

// Deferred API handler：不返回结果，通过 responder 回包（可跨线程、可延迟）
using DeferredApiHandler = std::function<void(const json& params, DeferredResponder responder)>;

// 把一段工作交给某条后台队列执行。注册 deferred 方法时给了它，路径校验就连同 handler 一起离开主线程。
using BackgroundRunner = void (*)(std::function<void()> work);

// ============================================
// Bridge Core - C++ <-> JavaScript communication
// Supports both singleton (backward compatible) and per-instance mode
// ============================================
class BridgeCore {
public:
    // Singleton access (for backward compatibility with standalone window)
    // For new panel instances, create BridgeCore directly and register with WebViewContext
    static BridgeCore& GetInstance();
    
    // Public constructor for per-instance usage (DUI/CUI panels)
    BridgeCore() = default;
    
    // Non-copyable
    BridgeCore(const BridgeCore&) = delete;
    BridgeCore& operator=(const BridgeCore&) = delete;
    
    // Set WebView for sending messages
    void SetWebView(WebViewHost* webView);
    
    // 注册没有声明的方法：菜单浮层页的 menu.__*、test.echo / test.ping，以及插件在运行时起名的方法。
    // 声明过的方法只能经 api::RegisterApi / api::RegisterApiDeferred（TypedApi.h）注册，它们是下面
    // 私有 RegisterApi 的唯一调用方；scripts/api-schema/registrations.mjs 核对这里的字面量名字都在
    // UNDECLARED_RAW 里。
    void RegisterUndeclaredApi(const std::string& method, ApiHandler handler);

    // Unregister API handler
    void UnregisterApi(const std::string& method);
    
    // Check if API is registered
    bool HasApi(const std::string& method) const;
    
    // Get all registered API names
    std::vector<std::string> GetRegisteredApiNames() const;
    
    // Get security specs for a registered API (audit/debug visibility)
    std::vector<PathSecuritySpec> GetSecuritySpecs(const std::string& method) const;
    
    // Handle message from JavaScript
    // @param message JSON message from WebView
    // @param responseTarget (optional) WebView to send response to; if nullptr, uses webView_
    // @param callerHwnd (optional) HWND of the calling window, injected as _callerHwnd into params
    // @param source (optional) URL of the document that sent the message; its origin is injected as
    //        _callerOrigin, replacing any value the page put there
    void HandleMessage(const std::wstring& message);
    void HandleMessage(const std::wstring& message, WebViewHost* responseTarget);
    void HandleMessage(const std::wstring& message, WebViewHost* responseTarget, HWND callerHwnd);
    void HandleMessage(const std::wstring& message, WebViewHost* responseTarget, HWND callerHwnd,
                       const std::wstring& source);
    
    // Send event to JavaScript
    void EmitEvent(const std::string& event, const json& data);
    
    // Send response to JavaScript
    // @param result 按值接收：大结果集响应体在此让出所有权（见 SendResponse 实现），
    //               const json& 形态下 response["result"] = result 会再深拷贝整棵树
    // @param target (optional) WebView to send response to; if nullptr, uses webView_
    void SendResponse(const std::string& id, json result, WebViewHost* target = nullptr);

    // 直写响应通道：result 段已是调用方序列化好的 UTF-8 JSON 串，不再经 DOM 往返。
    // 信封字段集与 id 归一化与 SendResponse 完全一致（共用 NormalizeResponseId）。
    // @param resultJsonUtf8 必须是合法 JSON 值文本（对象/数组/标量皆可）——整串交给
    //                       PostWebMessageAsJson，坏 JSON 在 WebView2 层就投递失败
    void SendResponseRaw(const std::string& id, const std::string& resultJsonUtf8,
                         WebViewHost* target = nullptr);

    void SendError(const std::string& id, int numericCode, const std::string& message,
                   WebViewHost* target = nullptr, const char* errorCode = "",
                   const std::string& method = "");

private:
    friend struct api::detail::Registrar;

    void RegisterApi(const std::string& method, ApiHandler handler);

    // 带路径安全规格的注册（装饰器模式）
    void RegisterApi(const std::string& method, ApiHandler handler,
                     std::vector<PathSecuritySpec> specs);

    // 注册延迟响应 API：handler 收 responder 而非返回 json，回包时机由 handler 决定。
    // 与 RegisterApi 分表存放（互不覆盖），但在 HasApi / GetRegisteredApiNames /
    // UnregisterApi 三个查询面与同步注册等价可见 —— 见实现处注释。
    // runOn 为空时路径校验在主线程进行；给了就在 runOn 的队列上校验并调用 handler。
    void RegisterApiDeferred(const std::string& method, DeferredApiHandler handler,
                             std::vector<PathSecuritySpec> specs, BackgroundRunner runOn = nullptr);

    WebViewHost* webView_ = nullptr;
    std::unordered_map<std::string, ApiHandler, std::hash<std::string>, std::equal_to<>> handlers_;
    std::unordered_map<std::string, DeferredApiHandler, std::hash<std::string>, std::equal_to<>> deferredHandlers_;
    std::unordered_map<std::string, std::vector<PathSecuritySpec>, std::hash<std::string>, std::equal_to<>> securitySpecs_;
    mutable std::mutex mutex_;

    // 主线程分发段 —— HandleMessage 投递的 lambda 只做一行转调，段体在此具名。
    // 两条路径参数与回包时机不同，分成两个方法而非一个带判别标记的方法：
    // 同步段自己回包（含 id 为空则不回包），deferred 段把回包交给 responder。
    // pathArgument 是第一个路径参数的值，只写进慢调用日志。
    void DispatchApiCall(const std::string& id, const std::string& method,
                         const ApiHandler& handler, const json& params,
                         const std::string& pathArgument, WebViewHost* responseTarget);
    static void DispatchDeferredApiCall(const std::string& method,
                                        const DeferredApiHandler& handler,
                                        const json& params,
                                        const std::string& pathArgument,
                                        const DeferredResponder& responder);

    // 模态对话框、菜单与主动请求等待的延迟调用共用计时器，页面收到通知后重置 30 秒超时
    friend class DeferredResponder;
    struct PendingCall {
        std::string id;
        WebViewHost* target = nullptr;
        std::function<bool()> isCurrentDocument;
    };
    std::unordered_map<UINT_PTR, PendingCall> pendingCalls_;
    static UINT_PTR StartPendingNotices(PendingCall call);
    static void StopPendingNotices(UINT_PTR timer);
    static void CALLBACK OnPendingTimer(HWND hwnd, UINT message, UINT_PTR timerId, DWORD time);
    void SendPending(const std::string& id, WebViewHost* target);

    // id 归一化（number/string 二态）——响应通道共用单点，见实现处注释
    static json NormalizeResponseId(const std::string& id);

    void SendToWeb(const json& message);
    void SendRawToWeb(const std::string& messageUtf8);
};
