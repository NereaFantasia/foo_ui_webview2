#pragma once

// 引导页的主题安装入口。拖放与页面按钮（onboarding.__install）都经 Take 进入同一条流水线，
// 进度与结果以 onboarding:__state 事件点对点发给本窗口

#include "webview/dnd/NativeFileDropSink.h"

#include <memory>
#include <string>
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

private:
    void EmitState(const char* state, const char* key = nullptr, const std::string& value = {}) const;
    void Finish(const std::string& errorCode, const std::string& name);

    MainWindow& window_;
    bool busy_ = false;  // 只在主线程读写
};
