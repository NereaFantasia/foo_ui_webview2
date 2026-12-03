#pragma once

// foobar2000 界面模块（默认界面、Columns UI、本组件等）的枚举与切换

#include <optional>
#include <string>
#include <vector>
#include <Windows.h>

namespace ui_module {

struct ModuleInfo {
    GUID guid;
    std::string name;
};

// 已注册的界面模块，按服务枚举顺序
std::vector<ModuleInfo> ListModules();

// foobar2000 启动时加载的界面模块。核心没有公开这项设置，读不到时为空
std::optional<GUID> SelectedModule();

enum class SwitchResult {
    Restarting,       // 设置已改，已请求重启
    AlreadySelected,  // 启动时加载的已是该模块，没有改动
    NotRegistered,    // 没有该 GUID 的界面模块，没有改动
    Unsupported,      // 读不到核心的界面模块设置，没有改动
    RestartFailed,    // 设置已改，重启命令没有执行，下次启动时生效
};

// 把启动时加载的界面模块设为 guid，再重启 foobar2000。只能在主线程调用
SwitchResult SwitchModule(const GUID& guid);

}  // namespace ui_module
