#include "pch.h"
#include "core/WebViewContext.h"
#include "api/BridgeCore.h"
#include "api/ErrorEnvelope.h"
#include "api/SkippedPathFilter.h"
#include "api/PathValidationBatch.h"
#include "core/HttpFetchRules.h"
#include "utils/JsonWriter.h"
#include "domain/PathSecurity.h"
#include "utils/PathExpansion.h"
#include "webview/WebViewHost.h"
#include "window/WindowBehaviorTrace.h"
#include <chrono>
#include <utility>

// ============================================
// 性能追踪 - 慢调用与阻塞主线程的 API 调用
// ============================================
static constexpr int kInfoThresholdMs = 50;    // 50ms 以上记录
static constexpr int kWarnThresholdMs = 200;   // 200ms 以上警告
static constexpr int kBlockThresholdMs = 500;  // 500ms 以上视为阻塞

// 须明显短于页面侧 invoke 的 30 秒超时，见 BridgeBootstrapScript.inl
static constexpr UINT kPendingNoticeMs = 10000;

static int ElapsedMs(std::chrono::steady_clock::time_point since) {
    return static_cast<int>(std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now() - since).count());
}

// 行尾附上第一个路径参数：慢调用多半慢在那个路径所在的存储上（离线 NAS、断开的映射盘），
// 只有方法名时无从查起。
static std::string PathSuffix(const std::string& pathArgument) {
    return pathArgument.empty() ? std::string() : " path=" + pathArgument;
}

static void ReportApiDuration(const std::string& method, const std::string& pathArgument, int duration) {
    if (duration >= kWarnThresholdMs) {
        console::printf("[Perf] !!! SLOW API: %s took %d ms (threshold: %d ms)%s",
                        method.c_str(), duration, kWarnThresholdMs, PathSuffix(pathArgument).c_str());
    } else if (duration >= kInfoThresholdMs) {
        console::printf("[Perf] <<< END: %s took %d ms%s", method.c_str(), duration,
                        PathSuffix(pathArgument).c_str());
    }
}

// 计时主线程分发段。同步方法的这一段就是页面等待的全部时间；deferred 方法回包可能在后台，
// 总耗时由闸门放行时报（PassGate），这里只报主线程被占了多久（reportDuration = false）。
class ApiPerformanceTracker {
public:
    ApiPerformanceTracker(std::string method, std::string pathArgument, bool reportDuration)
        : method_(std::move(method)), pathArgument_(std::move(pathArgument)),
          reportDuration_(reportDuration), start_(std::chrono::steady_clock::now()) {
    }

    ~ApiPerformanceTracker() {
        const int duration = ElapsedMs(start_);
        if (reportDuration_) ReportApiDuration(method_, pathArgument_, duration);

        // 超过阻塞阈值时严重警告
        if (duration >= kBlockThresholdMs) {
            console::printf("[Perf] *** BLOCKING API: %s BLOCKED UI for %d ms! Consider async operation.%s",
                            method_.c_str(), duration, PathSuffix(pathArgument_).c_str());
        }
    }

private:
    std::string method_;
    std::string pathArgument_;
    bool reportDuration_;
    std::chrono::steady_clock::time_point start_;
};

// 第一条路径规格对应的参数值，数组取第一项；方法没有路径参数或页面没传时为空。
static std::string FirstPathArgument(const json& params, const std::vector<PathSecuritySpec>& specs) {
    for (const PathSecuritySpec& spec : specs) {
        const auto it = params.find(spec.paramKey);
        if (it == params.end()) continue;
        const json* value = &*it;
        if (spec.isArray) {
            if (!value->is_array() || value->empty()) continue;
            value = &value->front();
        }
        if (!spec.nestedKey.empty() && value->is_object()) {
            const auto nested = value->find(spec.nestedKey);
            if (nested == value->end()) continue;
            value = &*nested;
        }
        if (value->is_string()) return value->get<std::string>();
    }
    return {};
}

BridgeCore& BridgeCore::GetInstance() {
    static BridgeCore instance;
    return instance;
}

void BridgeCore::SetWebView(WebViewHost* webView) {
    std::lock_guard lock(mutex_);
    webView_ = webView;
}

void BridgeCore::RegisterApi(const std::string& method, ApiHandler handler) {
    std::lock_guard lock(mutex_);
    handlers_[method] = std::move(handler);
}

void BridgeCore::RegisterUndeclaredApi(const std::string& method, ApiHandler handler) {
    RegisterApi(method, std::move(handler));
}

// 先按声明的路径规格逐个校验，再调 handler。skipInvalid 跳过的条目从交给 handler 的参数里
// 去掉，被拒绝的路径因此到不了 handler；跳过的条数照旧写进成功响应的 skippedPaths。
static json PathValidationError(const api::PathValidationBatch::Failure& failure, const std::vector<PathSecuritySpec>& specs) {
    const auto code = failure.shapeError ? ApiErrorCode::INVALID_PARAMS : ApiErrorCode::PERMISSION_DENIED;
    if (!specs.empty() && !specs.front().validationReason.empty()) {
        return ApiEnvelope::MakeError(failure.message, code, {{"reason", specs.front().validationReason}});
    }
    return ApiEnvelope::MakeError(failure.message, code);
}

static json InvokeWithPathSecurity(const ApiHandler& handler, const std::vector<PathSecuritySpec>& specs,
                                   const std::string& methodName, const json& params) {
    auto checked = api::CheckPathSpecs(params, specs, [&methodName](const json& raw, const PathSecuritySpec& spec) {
        return ValidatePathParam(raw, spec, methodName);
    });
    if (checked.error) return PathValidationError(*checked.error, specs);
    json result = checked.skipped.empty() ? handler(params) : handler(api::WithoutSkippedEntries(params, checked.skipped));
    api::AddSkippedPathCount(result, checked.skippedCount);
    return result;
}

void BridgeCore::RegisterApi(const std::string& method, ApiHandler handler,
                             std::vector<PathSecuritySpec> specs) {
    auto wrapped = [innerHandler = std::move(handler),
                    innerSpecs = specs,
                    methodName = method](const json& params) -> json {
        return InvokeWithPathSecurity(innerHandler, innerSpecs, methodName, params);
    };

    std::lock_guard lock(mutex_);
    handlers_[method] = std::move(wrapped);
    securitySpecs_[method] = std::move(specs);
}

// deferred 注册表与同步表分开存放：RegisterApi 的行为、签名与 handlers_ 的形状全不
// 变动，分发侧只多一次查表。两表同名时同步表优先（见 HandleMessage 查表顺序），此处
// 只记警告不覆盖 —— 静默择一会让某个 API 实际走哪条路取决于注册顺序。
void BridgeCore::RegisterApiDeferred(const std::string& method, DeferredApiHandler handler,
                                     std::vector<PathSecuritySpec> specs, BackgroundRunner runOn) {
    DeferredApiHandler wrapped = [handler = std::move(handler), specs, methodName = method](const json& params, DeferredResponder responder) {
        auto checked = api::CheckPathSpecs(params, specs, [&methodName](const json& raw, const PathSecuritySpec& spec) {
            return ValidatePathParam(raw, spec, methodName);
        });
        if (checked.error) {
            responder.SendJson(PathValidationError(*checked.error, specs));
            return;
        }
        responder.skippedPaths_ = checked.skippedCount;
        if (checked.skipped.empty()) handler(params, responder);
        else handler(api::WithoutSkippedEntries(params, checked.skipped), responder);
    };
    // 路径校验自己也访问文件系统：映射盘与 UNC 要探测共享根，慢存储上 canonical 解析要等，
    // 主机离线时一次就是二十多秒。给了 runOn 的方法因此连校验一起放到后台；后台段的异常
    // 线程池不会替我们回包，这里兜成 INTERNAL_ERROR。
    if (runOn) {
        auto validated = std::make_shared<const DeferredApiHandler>(std::move(wrapped));
        wrapped = [validated, runOn, specs, methodName = method](const json& params, const DeferredResponder& responder) {
            if (!api::HasPathArguments(params, specs)) {
                (*validated)(params, responder);
                return;
            }
            runOn([validated, params, responder, methodName] {
                try {
                    (*validated)(params, responder);
                } catch (const std::exception& e) {
                    responder.SendError(e.what(), ApiErrorCode::INTERNAL_ERROR, methodName);
                } catch (...) {
                    responder.SendError("Unknown internal error", ApiErrorCode::INTERNAL_ERROR, methodName);
                }
            }, api::PathArgumentValues(params, specs));
        };
    }
    std::lock_guard lock(mutex_);
    if (handlers_.contains(method)) {
        console::printf("[Bridge] RegisterApiDeferred: '%s' is already a synchronous API; "
                        "dispatch keeps using the synchronous handler", method.c_str());
    }
    deferredHandlers_[method] = std::move(wrapped);
    securitySpecs_[method] = std::move(specs);
}

void BridgeCore::UnregisterApi(const std::string& method) {
    std::lock_guard lock(mutex_);
    handlers_.erase(method);
    deferredHandlers_.erase(method);
    securitySpecs_.erase(method);
}

// 注册面查询对 deferred 与同步注册一视同仁。deferred 若在此不可见，把一个方法迁到
// deferred 就等于：偏好页与 PluginRegistry 的 API 清单（都取自 GetRegisteredApiNames）
// 里凭空少一条，且插件能覆盖该内建 API（PluginRegistry 的冲突检查以 HasApi 为口径）。
bool BridgeCore::HasApi(const std::string& method) const {
    std::lock_guard lock(mutex_);
    return handlers_.contains(method) || deferredHandlers_.contains(method);
}

std::vector<std::string> BridgeCore::GetRegisteredApiNames() const {
    std::lock_guard lock(mutex_);
    std::vector<std::string> names;
    names.reserve(handlers_.size() + deferredHandlers_.size());
    for (const auto& [name, _] : handlers_) {
        names.push_back(name);
    }
    for (const auto& [name, _] : deferredHandlers_) {
        names.push_back(name);
    }
    return names;
}

std::vector<PathSecuritySpec> BridgeCore::GetSecuritySpecs(const std::string& method) const {
    std::lock_guard lock(mutex_);
    auto it = securitySpecs_.find(method);
    if (it != securitySpecs_.end()) {
        return it->second;
    }
    return {};
}

void BridgeCore::HandleMessage(const std::wstring& message) {
    // 调用带 target 的重载，使用默认 webView_
    HandleMessage(message, nullptr);
}

void BridgeCore::HandleMessage(const std::wstring& message, WebViewHost* responseTarget) {
    // 向后兼容：无 callerHwnd 参数时传 nullptr
    HandleMessage(message, responseTarget, nullptr);
}

void BridgeCore::HandleMessage(const std::wstring& message, WebViewHost* responseTarget, HWND callerHwnd) {
    HandleMessage(message, responseTarget, callerHwnd, {});
}

void BridgeCore::HandleMessage(const std::wstring& message, WebViewHost* responseTarget, HWND callerHwnd,
                               const std::wstring& source) {
    try {
        auto trimAscii = [](const std::string& in) -> std::string {
            size_t start = 0;
            while (start < in.size() && std::isspace(static_cast<unsigned char>(in[start]))) {
                ++start;
            }
            size_t end = in.size();
            while (end > start && std::isspace(static_cast<unsigned char>(in[end - 1]))) {
                --end;
            }
            return in.substr(start, end - start);
        };

        // Convert to UTF-8
        std::string utf8Message = WideToUtf8(message);
        
        // Parse JSON
        json msg = json::parse(utf8Message);
        
        // Extract fields - id can be number or string
        std::string id;
        if (msg.contains("id")) {
            if (msg["id"].is_number()) {
                id = std::to_string(msg["id"].get<int>());
            } else if (msg["id"].is_string()) {
                id = msg["id"].get<std::string>();
            }
        }
        
        // 形状不对的请求也要回错误包，否则页面收不到应答，只能等到 30 秒超时
        std::string method;
        if (const auto it = msg.find("method"); it != msg.end() && it->is_string()) {
            method = trimAscii(it->get<std::string>());
        }
        if (method.empty()) {
            if (!id.empty()) {
                SendError(id, -32600, "Invalid request: method is required", responseTarget,
                          ApiErrorCode::INVALID_REQUEST);
            }
            return;
        }
        json params = json::object();
        if (const auto it = msg.find("params"); it != msg.end() && !it->is_null()) {
            if (!it->is_object()) {
                if (!id.empty()) {
                    SendError(id, -32602, "Invalid params: params must be an object", responseTarget,
                              ApiErrorCode::INVALID_PARAMS, method);
                }
                return;
            }
            params = *it;
        }
        
        // 注入调用者上下文到 params
        if (callerHwnd) {
            params["_callerHwnd"] = reinterpret_cast<intptr_t>(callerHwnd);
        }
        // 页面来源决定作用域（CallerContext::origin），页面自带的同名键一律丢弃
        params.erase("_callerOrigin");
        if (std::string origin = http_fetch::Origin(WideToUtf8(source)); !origin.empty()) {
            params["_callerOrigin"] = std::move(origin);
        }
        
        // Find handler —— 同步表优先，未命中再查 deferred 表
        ApiHandler handler;
        DeferredApiHandler deferredHandler;
        bool methodFound = false;
        std::string pathArgument;
        {
            std::lock_guard lock(mutex_);
            if (auto specIt = securitySpecs_.find(method); specIt != securitySpecs_.end()) {
                pathArgument = FirstPathArgument(params, specIt->second);
            }
            auto it = handlers_.find(method);
            if (it != handlers_.end()) {
                handler = it->second;
                methodFound = true;
            } else if (auto deferredIt = deferredHandlers_.find(method);
                       deferredIt != deferredHandlers_.end()) {
                deferredHandler = deferredIt->second;
                methodFound = true;
            } else {
                console::printf("[Bridge] Method not found: %s", method.c_str());
            }
        }

        if (!methodFound) {
            // Send error on main thread to avoid threading issues
            fb2k::inMainThread([this, id, method, responseTarget]() {
                SendError(id, -32601, "Method not found: " + method, responseTarget,
                          ApiErrorCode::METHOD_NOT_FOUND, method);
            });
            return;
        }
        
        // 延迟响应 API：handler 不返回 json、也不在此回包，回包时机交给 responder。
        if (deferredHandler) {
            // responder 在此构造（而非投递的 lambda 内）：句柄自带 bridge/id/target，
            // lambda 因此无需捕获 this，并在排队前绑定发起调用的文档。
            DeferredResponder responder(this, id, responseTarget);
            fb2k::inMainThread([method, deferredHandler, params, pathArgument, responder]() {
                if (responder.state_->isCurrentDocument && !responder.state_->isCurrentDocument()) return;
                DispatchDeferredApiCall(method, deferredHandler, params, pathArgument, responder);
            });
            return;
        }

        // Execute on main thread (foobar2000 SDK requirement)
        fb2k::inMainThread([this, id, method, handler, params, pathArgument, responseTarget]() {
            DispatchApiCall(id, method, handler, params, pathArgument, responseTarget);
        });

    } catch (const json::exception& e) {
        // JSON parse error
        console::printf("Bridge: JSON parse error: %s", e.what());
    }
}

// 同步 API 的主线程分发段：执行 handler 并就地回包。
// ApiPerformanceTracker 覆盖整段（析构时出耗时日志），异常一律折成 INTERNAL_ERROR
// 错误信封；id 为空（通知型调用）时成败都不回包。
void BridgeCore::DispatchApiCall(const std::string& id, const std::string& method,
                                 const ApiHandler& handler, const json& params,
                                 const std::string& pathArgument, WebViewHost* responseTarget) {
    try {
        ApiPerformanceTracker tracker(method, pathArgument, true);
        const window_behavior_trace::InvokeScope traceScope(method, params);
        // 只有 handler 派发消息时计时器才会触发；不派发消息的卡死调用仍按页面的 30 秒超时
        const UINT_PTR pendingTimer = id.empty() ? 0 : StartPendingNotices({id, responseTarget, {}});
        const auto stopPending = wil::scope_exit([pendingTimer] { StopPendingNotices(pendingTimer); });
        json result = handler(params);
        if (!id.empty()) {
            // move：大结果集响应体（数万曲 tracks 数组）不再多一次深拷贝
            SendResponse(id, std::move(result), responseTarget);
        }
    } catch (const std::exception& e) {
        console::printf("[Bridge] Handler error: %s", e.what());
        if (!id.empty()) {
            SendError(id, -1, e.what(), responseTarget,
                      ApiErrorCode::INTERNAL_ERROR, method);
        }
    } catch (...) {
        console::printf("[Bridge] Handler error: unknown exception");
        if (!id.empty()) {
            SendError(id, -1, "Unknown internal error", responseTarget,
                      ApiErrorCode::INTERNAL_ERROR, method);
        }
    }
}

// 延迟响应 API 的主线程分发段：与同步段同构（同一个 tracker 覆盖范围、同一形状的
// INTERNAL_ERROR 兜底），差别是回包交给 responder —— 因此兜底必须经 responder 的
// 恰好一次闸门（handler 完全可能先回过包才抛，那一包要被挡掉），且 id 为空时由闸门
// 负责静默丢弃。worker 段的异常由 handler 自己兜（漏响应即页面侧超时假死）；到回包为止
// 的总耗时由闸门放行时报，tracker 只报主线程阻塞。
// 不访问任何实例成员，故为 static：投递的 lambda 无需捕获 this。
void BridgeCore::DispatchDeferredApiCall(const std::string& method,
                                         const DeferredApiHandler& handler,
                                         const json& params,
                                         const std::string& pathArgument,
                                         const DeferredResponder& responder) {
    DeferredResponder::State& state = *responder.state_;
    state.method = method;
    state.pathArgument = pathArgument;
    state.dispatchedAt = std::chrono::steady_clock::now();
    try {
        ApiPerformanceTracker tracker(method, pathArgument, false);
        const window_behavior_trace::InvokeScope traceScope(method, params);
        handler(params, responder);
    } catch (const std::exception& e) {
        console::printf("[Bridge] Handler error: %s", e.what());
        responder.SendError(e.what(), ApiErrorCode::INTERNAL_ERROR, method);
    } catch (...) {
        console::printf("[Bridge] Handler error: unknown exception");
        responder.SendError("Unknown internal error", ApiErrorCode::INTERNAL_ERROR, method);
    }
}

// id 归一化 —— 响应通道（SendResponse / SendResponseRaw）共用单点。
//
// JS 侧 _callbacks 是以 ++_callId 数值为键的 Map（webview/BridgeBootstrapScript.inl 注入的桥脚本），
// 按值匹配：数值 id 必须以 JSON number 回传，写成 string 即 Map miss，页面落到
// 30s 的 Request timeout 兜底，表现为假死。两条通道共用本函数即保证
// 二态判定与取值逐字节同源，不会各写一份而漂移。
//
// stoi 的宽松前缀语义在此原样保留（"007" -> 7、"12abc" -> 12）：这是既有 wire
// 行为，页面侧 id 由自增计数器产生不会命中这些形态，收紧反而是可观测契约变化。
json BridgeCore::NormalizeResponseId(const std::string& id) {
    try {
        return json(std::stoi(id));
    } catch (...) {
        return json(id);
    }
}

void BridgeCore::SendResponse(const std::string& id, json result, WebViewHost* target) {
    json response;
    response["type"] = "response";
    response["id"] = NormalizeResponseId(id);
    // move 而非拷贝：形参按值接过所有权后，此处再拷贝就等于前面白让一场
    response["result"] = std::move(result);

    // 如果指定了 target，直接发送到该 WebView；否则使用默认的 webView_
    if (target) {
        // 存活校验：target 是 HandleMessage 时捕获的裸指针，经主线程回调延迟执行。
        // WebView 崩溃重建（browserProcessExited）会在请求与响应之间销毁旧 host，
        // 悬垂指针解引用曾致 AV（failure_00000195）。目标页面已死，响应丢弃即可。
        if (!WebViewContext::GetInstance().IsLiveHost(target)) {
            console::printf("[Bridge] SendResponse dropped: target WebViewHost no longer live (id=%s)", id.c_str());
            return;
        }
        std::string jsonStr = response.dump();
        std::wstring wideStr = Utf8ToWide(jsonStr);
        target->PostMessage(wideStr);
    } else {
        SendToWeb(response);
    }
}

UINT_PTR BridgeCore::StartPendingNotices(PendingCall call) {
    const UINT_PTR timer = SetTimer(nullptr, 0, kPendingNoticeMs, &BridgeCore::OnPendingTimer);
    if (timer) GetInstance().pendingCalls_.emplace(timer, std::move(call));
    return timer;
}

void BridgeCore::StopPendingNotices(UINT_PTR timer) {
    if (!timer) return;
    KillTimer(nullptr, timer);
    GetInstance().pendingCalls_.erase(timer);
}

void CALLBACK BridgeCore::OnPendingTimer(HWND, UINT, UINT_PTR timerId, DWORD) {
    BridgeCore& bridge = GetInstance();
    const auto it = bridge.pendingCalls_.find(timerId);
    if (it == bridge.pendingCalls_.end()) return;
    const PendingCall call = it->second;
    // 页面重载后，新文档可能已将同一 id 分配给另一次调用
    if (call.isCurrentDocument && !call.isCurrentDocument()) return;
    bridge.SendPending(call.id, call.target);
}

// 与 SendResponse 同一路由与存活校验，信封只有 type 与 id
void BridgeCore::SendPending(const std::string& id, WebViewHost* target) {
    json notice;
    notice["type"] = "pending";
    notice["id"] = NormalizeResponseId(id);
    if (!target) {
        SendToWeb(notice);
        return;
    }
    if (!WebViewContext::GetInstance().IsLiveHost(target)) return;
    target->PostMessage(Utf8ToWide(notice.dump()));
}

// 直写响应通道 —— 信封字符串拼接，result 段原样嵌入不二次转义。
//
// 与 SendResponse 的三键信封（type/id/result）逐字段一致，仅省掉「建 DOM → dump」：
// 数万条曲目的 result 串在调用方（worker 段）已构建完毕，此处只做 O(1) 次拼接。
void BridgeCore::SendResponseRaw(const std::string& id, const std::string& resultJsonUtf8,
                                 WebViewHost* target) {
    std::string envelope;
    envelope.reserve(resultJsonUtf8.size() + 64);  // 信封固定开销远小于 64 字节
    envelope.append("{\"type\":\"response\",\"id\":");

    const json normalizedId = NormalizeResponseId(id);
    if (normalizedId.is_number_integer()) {
        JsonWriter::AppendJsonInt(envelope, normalizedId.get<int64_t>());
    } else {
        JsonWriter::AppendJsonString(envelope, normalizedId.get_ref<const std::string&>());
    }

    envelope.append(",\"result\":");
    envelope.append(resultJsonUtf8);
    envelope.push_back('}');

    // 如果指定了 target，直接发送到该 WebView；否则使用默认的 webView_
    if (target) {
        // 与 SendResponse 同一守卫：deferred 路径的 target 在请求与响应之间可能随
        // WebView 崩溃重建被销毁，IsLiveHost 只做指针相等判定不解引用（悬垂必判负）。
        if (!WebViewContext::GetInstance().IsLiveHost(target)) {
            console::printf("[Bridge] SendResponseRaw dropped: target WebViewHost no longer live (id=%s)", id.c_str());
            return;
        }
        std::wstring wideStr = Utf8ToWide(envelope);
        target->PostMessage(wideStr);
    } else {
        SendRawToWeb(envelope);
    }
}

void BridgeCore::SendError(const std::string& id, int /*numericCode*/, const std::string& message,
                            WebViewHost* target, const char* errorCode, const std::string& method) {
    json response;
    response["type"] = "response";
    // Convert id back to number if possible
    try {
        response["id"] = std::stoi(id);
    } catch (...) {
        response["id"] = id;
    }
    response["error"] = message;  // JS expects error as string
    // 统一 error code 字段（失败信封契约，见 ErrorEnvelope.h）
    if (errorCode && errorCode[0] != '\0') {
        response["code"] = errorCode;
    }

    // Failure sampling-log hook: log framework-level failures
    FailureHook::LogFramework(
        errorCode ? errorCode : "UNKNOWN",
        message.c_str(),
        method
    );
    
    // 如果指定了 target，直接发送到该 WebView；否则使用默认的 webView_
    if (target) {
        // 与 SendResponse 同一守卫：目标 host 已随 WebView 重建销毁时丢弃错误响应。
        if (!WebViewContext::GetInstance().IsLiveHost(target)) {
            console::printf("[Bridge] SendError dropped: target WebViewHost no longer live (id=%s)", id.c_str());
            return;
        }
        std::string jsonStr = response.dump();
        std::wstring wideStr = Utf8ToWide(jsonStr);
        target->PostMessage(wideStr);
    } else {
        SendToWeb(response);
    }
}

// ============================================
// DeferredResponder — 延迟响应句柄的实现
// ============================================
//
// 响应状态放共享块：句柄要被 handler 拷进 worker lambda、
// 再拷进回主线程的 lambda，闸门必须是这些副本共享的同一份 —— 各副本各自"只回一次"
// 合起来就回了多次。
//
// bridge 裸指针的生命周期：消息分发走 BridgeCore 单例（WebViewPanel::HandleWebMessage：
// "API 都注册在单例上"，只把本实例的 host 当 responseTarget），函数内静态对象随进程
// 存活；panel 自己的 WebViewPanel::bridge_ 只用于 EmitEvent，不进本路径。
// 即便将来出现非单例 bridge 分发，PostGated 里 target 存活守卫先于 bridge 解引用
// 执行 —— target 还在注册表里意味着其所属 panel 活着，panel 持有的 bridge 亦然。
DeferredResponder::DeferredResponder(BridgeCore* bridge, std::string id, WebViewHost* target)
    : state_(std::make_shared<State>()) {
    state_->bridge = bridge;
    state_->id = std::move(id);
    state_->target = target;
    if (target) {
        const auto stamp = target->CaptureDocument();
        state_->isCurrentDocument = [target, stamp] {
            return WebViewContext::GetInstance().IsLiveHost(target) && target->IsCurrentDocument(stamp);
        };
    }
}

bool DeferredResponder::PassGate(State& state) {
    if (state.isCurrentDocument && !state.isCurrentDocument()) return false;
    if (state.id.empty()) {
        return false;  // 通知型调用：同步路径同样不回包（HandleMessage 的 id.empty 分支）
    }

    bool expected = false;
    if (!state.responded.compare_exchange_strong(expected, true)) {
        console::printf("[Bridge] Deferred response dropped: already responded (id=%s)",
                        state.id.c_str());
        return false;
    }

    // 只报超过警告阈值的：deferred 方法多半在后台做重活，50 ms 一档的记录会刷屏
    // （封面墙一屏就是上百次调用）。method 为空表示没经过主线程分发段，没有起点可算。
    if (!state.method.empty()) {
        if (const int duration = ElapsedMs(state.dispatchedAt); duration >= kWarnThresholdMs) {
            ReportApiDuration(state.method, state.pathArgument, duration);
        }
    }

    // 目标页面已随 WebView 崩溃重建被销毁（failure_00000195 修复模式）：丢弃即可。
    // 这一步先于 bridge / target 解引用，SendResponse* 内部的同名守卫是第二道。
    if (state.target && !WebViewContext::GetInstance().IsLiveHost(state.target)) {
        console::printf("[Bridge] Deferred response dropped: target WebViewHost no longer live (id=%s)",
                        state.id.c_str());
        return false;
    }

    return true;
}

void DeferredResponder::PostGated(std::function<void(const State&)> dispatch) const {
    // 取 inMainThread2（SDK 的声明与实现：
    // 主线程调用即同步执行 f()，其余线程退回 inMainThread 入队）。不取无条件入队的
    // inMainThread：handler 在主线程段内的同步回包本该与同步 handler 逐拍一致，无条件
    // 入队会让这类响应晚一个 pump turn 发出，跨请求的投递顺序随之可观测地变化。
    // 从 worker 调用时不阻塞等待主线程，两分支都不引入死锁面。
    //
    // 闸门与守卫的判定一律在回调体内，且两分支都落在主线程（立即分支就在当前主线程栈
    // 上，入队分支由主线程回调派发）⇒ 判定始终主线程串行，多个 worker 同时回包仍只有
    // 一个能穿过；判定通过后紧接着送达，中间没有可被抢跑的窗口。
    fb2k::inMainThread2([state = state_, dispatch = std::move(dispatch)]() {
        if (state->pendingTimer) BridgeCore::StopPendingNotices(std::exchange(state->pendingTimer, 0));
        if (!PassGate(*state)) {
            return;
        }
        try {
            dispatch(*state);
        } catch (const std::exception& e) {
            // 送达段自身能抛的是 dump 遇非法 UTF-8（type_error.316）与 bad_alloc 一类。
            // 此时闸门已消耗，不补发第二包（重复响应是同等坏的语义），页面侧落到超时
            // 兜底；异常若逸出到主线程回调派发器则是整体崩溃，更坏。
            console::printf("[Bridge] Deferred response send failed (id=%s): %s",
                            state->id.c_str(), e.what());
        } catch (...) {
            console::printf("[Bridge] Deferred response send failed (id=%s): unknown exception",
                            state->id.c_str());
        }
    });
}

void DeferredResponder::KeepPageWaiting() const {
    State& state = *state_;
    if (state.id.empty() || state.responded || state.pendingTimer) return;
    state.pendingTimer = BridgeCore::StartPendingNotices({state.id, state.target, state.isCurrentDocument});
}

void DeferredResponder::SendRaw(std::string resultJsonUtf8) const {
    if (skippedPaths_ > 0) {
        SendJson(json::parse(resultJsonUtf8));
        return;
    }
    PostGated([payload = std::move(resultJsonUtf8)](const State& s) {
        s.bridge->SendResponseRaw(s.id, payload, s.target);
    });
}

void DeferredResponder::SendJson(json result) const {
    api::AddSkippedPathCount(result, skippedPaths_);
    // mutable：std::function 以非 const 方式调用目标，捕获的 payload 才能真的 move 出去。
    // 少了它，捕获项是 const，std::move 静默退化成整棵树的深拷贝且编译无警告。
    PostGated([payload = std::move(result)](const State& s) mutable {
        s.bridge->SendResponse(s.id, std::move(payload), s.target);
    });
}

void DeferredResponder::SendError(std::string message, const char* errorCode,
                                  std::string method) const {
    PostGated([msg = std::move(message), errorCode, methodName = std::move(method)](const State& s) {
        s.bridge->SendError(s.id, -1, msg, s.target, errorCode, methodName);
    });
}

void BridgeCore::EmitEvent(const std::string& event, const json& data) {
    // Sampling log: trace event dispatch volume and payload size
    static std::atomic<uint64_t> eventCounter{0};
    uint64_t count = ++eventCounter;
    // Sample every 500th event to avoid log spam
    if (count % 500 == 1) {
        size_t payloadSize = data.dump().size();
        FB2K_console_formatter()
            << "[EventFlow] emit #" << count
            << " event=" << event.c_str()
            << " payload_bytes=" << (unsigned)payloadSize
            << " method=EmitEvent target=caller";
    }

    json message;
    message["type"] = "event";
    message["event"] = event;
    message["data"] = data;

    // 不因页面隐藏而丢弃或合并事件；与 invoke 响应一样交给 WebView 投递。
    // 高频流由生产侧根据 IsPageHidden 节流，避免本层改变事件的交付语义。
    WebViewHost* webView = nullptr;
    {
        std::lock_guard lock(mutex_);
        webView = webView_;
    }
    if (!webView) return;

    webView->PostEventMessage(event, Utf8ToWide(message.dump()));
}

void BridgeCore::SendToWeb(const json& message) {
    WebViewHost* webView = nullptr;
    {
        std::lock_guard lock(mutex_);
        webView = webView_;
    }

    if (!webView) return;

    std::string jsonStr = message.dump();
    std::wstring wideStr = Utf8ToWide(jsonStr);

    webView->PostMessage(wideStr);
}

// SendToWeb 的 raw 版：消息已是 UTF-8 JSON 串，跳过 dump。路由（默认 webView_
// 的加锁读取 + 空判）与 SendToWeb 逐句一致。
void BridgeCore::SendRawToWeb(const std::string& messageUtf8) {
    WebViewHost* webView = nullptr;
    {
        std::lock_guard lock(mutex_);
        webView = webView_;
    }

    if (!webView) return;

    std::wstring wideStr = Utf8ToWide(messageUtf8);

    webView->PostMessage(wideStr);
}

// ============================================
// ValidatePathParam — 统一路径参数校验
// ============================================

// 展开路径变量 — 委托给共享 PathExpansion 模块
static std::wstring ExpandPathVariables(const std::wstring& path) {
    return PathExpansion::Expand(path);
}

// 发出调用的页面: 宿主注入的 _callerHwnd 与 _callerOrigin, 用于查对话框授权
struct PathCaller {
    HWND host = nullptr;
    std::string origin;
};

static PathCaller PathCallerOf(const json& params) {
    PathCaller caller;
    if (const auto it = params.find("_callerHwnd"); it != params.end() && it->is_number_integer()) {
        caller.host = reinterpret_cast<HWND>(it->get<intptr_t>());
    }
    if (const auto it = params.find("_callerOrigin"); it != params.end() && it->is_string()) {
        caller.origin = it->get<std::string>();
    }
    return caller;
}

// 对话框授权能补上哪种需要; 严格写白名单 (Write) 不接受授权
static std::optional<PathSecurity::GrantNeed> GrantNeedOf(SecurityLevel level) {
    switch (level) {
        case SecurityLevel::Read:
        case SecurityLevel::MediaRead:
            return PathSecurity::GrantNeed::Read;
        case SecurityLevel::MediaWrite:
        case SecurityLevel::FileWrite:
            return PathSecurity::GrantNeed::Write;
        case SecurityLevel::FileRemove:
            return PathSecurity::GrantNeed::Remove;
        case SecurityLevel::None:
        case SecurityLevel::Write:
            return std::nullopt;
    }
    return std::nullopt;
}

static bool ValidateByLevel(const std::wstring& expanded, SecurityLevel level, std::wstring& errorMsg) {
    auto& ps = PathSecurity::Instance();
    switch (level) {
        case SecurityLevel::None:
            return true;
        case SecurityLevel::Read:
            return ps.ValidatePath(expanded, errorMsg);
        case SecurityLevel::Write:
            return ps.ValidateWritePath(expanded, errorMsg);
        case SecurityLevel::MediaRead:
            return ps.ValidateMediaAccess(expanded, errorMsg);
        case SecurityLevel::MediaWrite:
            return ps.ValidateMediaWriteAccess(expanded, errorMsg);
        case SecurityLevel::FileWrite:
            return ps.ValidateFileWriteAccess(expanded, errorMsg);
        case SecurityLevel::FileRemove:
            return ps.ValidateFileRemoveAccess(expanded, errorMsg);
    }
    errorMsg = L"Unknown security level";
    return false;
}

// 对单条路径按 SecurityLevel 校验; 未通过时再看调用页面有没有这条路径的对话框授权
static bool ValidateSinglePath(const std::wstring& rawPath, SecurityLevel level, const PathCaller& caller,
                               std::wstring& errorMsg) {
    const std::wstring expanded = ExpandPathVariables(rawPath);
    if (ValidateByLevel(expanded, level, errorMsg)) return true;
    const auto need = GrantNeedOf(level);
    if (need && PathSecurity::Instance().IsGranted(caller.host, caller.origin, expanded, *need)) {
        errorMsg.clear();
        return true;
    }
    return false;
}

// 校验嵌套数组参数: items[].path 模式
static ValidationResult ValidateNestedArrayParam(const json& val,
                                                  const PathSecuritySpec& spec,
                                                  const PathCaller& caller,
                                                  const std::string& methodName) {
    ValidationResult result;
    if (!val.is_array()) {
        result.success = false;
        result.shapeError = true;
        result.errorMsg = methodName + ": param '" + spec.paramKey + "' must be an array";
        return result;
    }
    for (size_t i = 0; i < val.size(); ++i) {
        if (spec.stringElements && val[i].is_string()) {
            std::wstring errorMsg;
            if (!ValidateSinglePath(Utf8ToWide(val[i].get<std::string>()), spec.level, caller, errorMsg)) {
                result.success = false;
                result.errorMsg = methodName + ": path security denied for " + spec.paramKey + "[" + std::to_string(i) + "]: " + WideToUtf8(errorMsg);
                return result;
            }
            continue;
        }
        if (!val[i].is_object()) {
            continue;  // 非对象元素跳过（由业务 handler 自行处理格式校验）
        }
        // stringElements 的对象元素可以不带路径，handler 把它计入无效项
        if (spec.stringElements && (!val[i].contains(spec.nestedKey) || !val[i][spec.nestedKey].is_string())) {
            continue;
        }
        if (!val[i].contains(spec.nestedKey)) {
            result.success = false;
            result.shapeError = true;
            result.errorMsg = methodName + ": " + spec.paramKey + "[" + std::to_string(i) + "] missing required key '" + spec.nestedKey + "'";
            return result;
        }
        if (!val[i][spec.nestedKey].is_string()) {
            result.success = false;
            result.shapeError = true;
            result.errorMsg = methodName + ": " + spec.paramKey + "[" + std::to_string(i) + "]." + spec.nestedKey + " must be a string";
            return result;
        }
        std::wstring wpath = Utf8ToWide(val[i][spec.nestedKey].get<std::string>());
        std::wstring errorMsg;
        if (!ValidateSinglePath(wpath, spec.level, caller, errorMsg)) {
            result.success = false;
            result.errorMsg = methodName + ": path security denied for " + spec.paramKey + "[" + std::to_string(i) + "]." + spec.nestedKey + ": " + WideToUtf8(errorMsg);
            return result;
        }
    }
    return result;
}

// 校验简单数组参数: paths: ["a", "b"]
// skipInvalid=true 时跳过无效路径（记下下标，由调用方从参数里去掉），而非 fail-fast
static ValidationResult ValidateArrayParam(const json& val,
                                            const PathSecuritySpec& spec,
                                            const PathCaller& caller,
                                            const std::string& methodName) {
    ValidationResult result;
    if (!val.is_array()) {
        result.success = false;
        result.shapeError = true;
        result.errorMsg = methodName + ": param '" + spec.paramKey + "' must be an array";
        return result;
    }
    for (size_t i = 0; i < val.size(); ++i) {
        if (!val[i].is_string()) {
            if (spec.skipInvalid) { result.skippedIndices.push_back(i); continue; }
            result.success = false;
            result.shapeError = true;
            result.errorMsg = methodName + ": " + spec.paramKey + "[" + std::to_string(i) + "] must be a string";
            return result;
        }
        std::string pathUtf8 = val[i].get<std::string>();
        std::wstring wpath = Utf8ToWide(pathUtf8);
        std::wstring errorMsg;
        if (!ValidateSinglePath(wpath, spec.level, caller, errorMsg)) {
            if (spec.skipInvalid) { result.skippedIndices.push_back(i); continue; }
            // 只回显参数位置与拒因，不含路径本体（路径不得写入错误 payload）
            result.success = false;
            result.errorMsg = methodName + ": path security denied for " + spec.paramKey
                + "[" + std::to_string(i) + "]: " + WideToUtf8(errorMsg);
            return result;
        }
    }
    return result;
}

// 校验单值参数: path: "xxx"
static ValidationResult ValidateScalarParam(const json& val,
                                             const PathSecuritySpec& spec,
                                             const PathCaller& caller,
                                             const std::string& methodName) {
    ValidationResult result;
    if (!val.is_string()) {
        if (val.is_null()) {
            return result;  // null 视为"未提供"
        }
        result.success = false;
        result.shapeError = true;
        result.errorMsg = methodName + ": param '" + spec.paramKey + "' must be a string";
        return result;
    }
    std::wstring wpath = Utf8ToWide(val.get<std::string>());
    std::wstring errorMsg;
    if (!ValidateSinglePath(wpath, spec.level, caller, errorMsg)) {
        result.success = false;
        result.errorMsg = methodName + ": path security denied for '" + spec.paramKey + "': " + WideToUtf8(errorMsg);
        return result;
    }
    return result;
}

ValidationResult ValidatePathParam(const json& params,
                                   const PathSecuritySpec& spec,
                                   const std::string& methodName) {
    // 可选参数: key 不存在时跳过
    if (!params.contains(spec.paramKey)) {
        return {};  // success = true
    }
    
    const auto& val = params[spec.paramKey];
    const PathCaller caller = PathCallerOf(params);
    
    if (!spec.nestedKey.empty()) {
        if (spec.isArray) return ValidateNestedArrayParam(val, spec, caller, methodName);
        // 对象或路径成员缺失时，生成的解析器会指出缺少哪个必填参数
        const auto member = val.find(spec.nestedKey);
        if (member == val.end()) return {};
        auto field = spec;
        field.paramKey += "." + spec.nestedKey;
        return ValidateScalarParam(*member, field, caller, methodName);
    }
    if (spec.isArray) {
        return ValidateArrayParam(val, spec, caller, methodName);
    }
    return ValidateScalarParam(val, spec, caller, methodName);
}
