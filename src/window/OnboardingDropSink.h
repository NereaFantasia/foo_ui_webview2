#pragma once

// 引导页的三个主题安装入口共用一条安装流水线。拖放与选取按钮（onboarding.__install）经 Take 进入；
// “下载并安装”（onboarding.__installDefault）经 TakeDefaultTheme 先下载默认主题再进入。
// 进度与结果以 onboarding:__state 事件只发给本窗口

#include "webview/dnd/NativeFileDropSink.h"

#include <memory>
#include <string>
#include <utility>
#include <vector>

class MainWindow;

class OnboardingDropSink final : public fb2k_dnd::NativeFileDropSink,
                                 public std::enable_shared_from_this<OnboardingDropSink> {
public:
    // 由 window 以 shared_ptr 持有；工作线程只持有 weak_ptr，窗口先销毁时安装结果被丢弃
    explicit OnboardingDropSink(MainWindow& window) : window_(window) {}

    // 宿主最近一次导航提交的是内置引导页时为真
    bool Active() const override;
    void OnEnter() override;
    void OnLeave() override;
    // 主线程调用。安装进行中时忽略；否则发 installing 并在工作线程上安装
    void Take(std::vector<std::wstring> paths) override;
    // 主线程调用。安装进行中时忽略；否则发 downloading，在工作线程上下载、核对并安装默认主题。
    // 这一轮的每个状态都带 source: "default"
    void TakeDefaultTheme();

private:
    // 工作线程上执行，返回失败码（成功时为空）与模板名
    static std::pair<std::string, std::string> DownloadDefaultTheme(const std::weak_ptr<OnboardingDropSink>& weak,
                                                                    const std::wstring& baseDir);
    static void PostState(const std::weak_ptr<OnboardingDropSink>& weak, const char* state,
                          nlohmann::json fields = nlohmann::json::object());
    void EmitState(const char* state, nlohmann::json fields = nlohmann::json::object()) const;
    void Finish(std::string errorCode, const std::string& name);

    MainWindow& window_;
    // 两者都只在主线程读写
    bool busy_ = false;
    bool fromDefault_ = false;
};
