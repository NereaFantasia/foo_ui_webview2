#include "pch.h"
#include "ui/UiModuleSwitch.h"

namespace ui_module {
namespace {

// 核心的私有配置项，SDK 没有公开：值是启动时加载的界面模块的 16 字节 GUID。
// 核心只在启动时读取，退出时不写回（foobar2000 2.25.8），所以运行中改写后重启即可切换
constexpr const char* kSelectedModuleKey = "cfg_var.094A28DA-C6E8-4392-BAF1-AD0F29E5B303";

}  // namespace

std::vector<ModuleInfo> ListModules() {
    std::vector<ModuleInfo> modules;
    service_enum_t<user_interface> e;
    service_ptr_t<user_interface> ptr;
    while (e.next(ptr)) {
        const char* name = ptr->get_name();
        modules.push_back({ptr->get_guid(), name ? name : ""});
    }
    return modules;
}

std::optional<GUID> SelectedModule() {
    const auto blob = fb2k::configStore::get()->getConfigBlob(kSelectedModuleKey);
    if (!blob.is_valid() || blob->size() != sizeof(GUID)) return std::nullopt;
    GUID guid;
    memcpy(&guid, blob->data(), sizeof(GUID));
    return guid;
}

SwitchResult SwitchModule(const GUID& guid) {
    const auto modules = ListModules();
    if (std::none_of(modules.begin(), modules.end(), [&](const ModuleInfo& m) { return m.guid == guid; })) {
        return SwitchResult::NotRegistered;
    }
    const auto selected = SelectedModule();
    if (!selected) return SwitchResult::Unsupported;
    if (*selected == guid) return SwitchResult::AlreadySelected;
    fb2k::configStore::get()->setConfigBlob(kSelectedModuleKey, &guid, sizeof(GUID));
    return standard_commands::main_restart() ? SwitchResult::Restarting : SwitchResult::RestartFailed;
}

}  // namespace ui_module
