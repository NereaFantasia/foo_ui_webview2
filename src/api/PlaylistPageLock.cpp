// PlaylistPageLock.cpp - 页面经 playlist.lock 加的锁：锁本身、按列表 GUID 的保存与启动时重装

#include "pch.h"
#include "api/PlaylistLock.h"
#include "utils/GuidUtils.h"

#include <charconv>
#include <map>
#include <string>

namespace {

constexpr GUID kPageLocksGuid = {0xa8ab9163, 0x57fb, 0x4d66, {0xab, 0x63, 0xe7, 0x80, 0x16, 0xfb, 0x57, 0x77}};
// 每项为「列表 GUID=过滤掩码」，以分号分隔
cfg_string g_pageLocks(kPageLocksGuid, "");

// 运行中装上的页面锁，以列表 GUID 为键
std::map<std::string, service_ptr_t<playlist_lock>> g_locks;

void Save() {
    std::string text;
    for (const auto& [guid, lock] : g_locks) {
        if (!text.empty()) text += ';';
        text += guid + '=' + std::to_string(lock->get_filter_mask());
    }
    g_pageLocks.set(text.c_str());
}

void Forget(const std::string& guid) {
    if (g_locks.erase(guid) != 0) Save();
}

std::string GuidOf(size_t playlist) {
    return GuidUtils::GuidToString(playlist_manager_v5::get()->playlist_get_guid(playlist));
}

class PageLock : public playlist_lock {
public:
    PageLock(std::string guid, t_uint32 mask) : guid_(std::move(guid)), mask_(mask) {}

    bool query_items_add(t_size, const pfc::list_base_const_t<metadb_handle_ptr>&, const bit_array&) override {
        return (mask_ & filter_add) == 0;
    }
    bool query_items_reorder(const t_size*, t_size) override { return (mask_ & filter_reorder) == 0; }
    bool query_items_remove(const bit_array&, bool) override { return (mask_ & filter_remove) == 0; }
    bool query_item_replace(t_size, const metadb_handle_ptr&, const metadb_handle_ptr&) override {
        return (mask_ & filter_replace) == 0;
    }
    bool query_playlist_rename(const char*, t_size) override { return (mask_ & filter_rename) == 0; }
    bool query_playlist_remove() override { return (mask_ & filter_remove_playlist) == 0; }
    bool execute_default_action(t_size) override { return false; }
    void on_playlist_index_change(t_size) override {}
    void on_playlist_remove() override { Forget(guid_); }
    void get_lock_name(pfc::string_base& out) override { out = "WebView2 UI"; }
    // DUI 不调用通用锁的 show_ui，解锁入口在主菜单
    void show_ui() override {}
    t_uint32 get_filter_mask() override { return mask_; }

private:
    const std::string guid_;
    const t_uint32 mask_;
};

bool Install(size_t playlist, const std::string& guid, std::uint32_t mask) {
    service_ptr_t<playlist_lock> lock = new service_impl_t<PageLock>(guid, mask);
    if (!playlist_manager::get()->playlist_lock_install(playlist, lock)) return false;
    g_locks[guid] = lock;
    return true;
}

// 启动时重装记下的锁；找不到的列表与已带其他组件的锁的列表从记录里去掉
class PageLockRestore : public initquit {
public:
    void on_init() override {
        auto manager = playlist_manager_v5::get();
        const std::string text = g_pageLocks.get().c_str();
        for (size_t start = 0; start < text.size();) {
            const size_t end = std::min(text.find(';', start), text.size());
            const std::string entry = text.substr(start, end - start);
            start = end + 1;
            const size_t eq = entry.find('=');
            GUID value{};
            std::uint32_t mask = 0;
            if (eq == std::string::npos || !GuidUtils::StringToGuid(entry.substr(0, eq), value)) continue;
            if (std::from_chars(entry.data() + eq + 1, entry.data() + entry.size(), mask).ec != std::errc{}) continue;
            const size_t playlist = manager->find_playlist_by_guid(value);
            if (playlist != pfc::infinite_size) Install(playlist, GuidUtils::GuidToString(value), mask);
        }
        Save();
    }
    void on_quit() override {}
};

initquit_factory_t<PageLockRestore> g_pageLockRestore;

}  // namespace

namespace page_lock {

Outcome Lock(size_t playlist, std::uint32_t operations) {
    auto manager = playlist_manager::get();
    const std::string guid = GuidOf(playlist);
    if (manager->playlist_lock_is_present(playlist)) {
        const auto owned = g_locks.find(guid);
        if (owned == g_locks.end()) return Outcome::ForeignLock;
        if (owned->second->get_filter_mask() == operations) return Outcome::Done;
        // 锁装着时掩码不能变，换掩码要先卸下再装新的
        if (!manager->playlist_lock_uninstall(playlist, owned->second)) return Outcome::Failed;
        g_locks.erase(owned);
    }
    const bool installed = Install(playlist, guid, operations);
    Save();
    return installed ? Outcome::Done : Outcome::Failed;
}

Outcome Unlock(size_t playlist) {
    auto manager = playlist_manager::get();
    if (!manager->playlist_lock_is_present(playlist)) return Outcome::Done;
    const auto owned = g_locks.find(GuidOf(playlist));
    if (owned == g_locks.end()) return Outcome::ForeignLock;
    if (!manager->playlist_lock_uninstall(playlist, owned->second)) return Outcome::Failed;
    g_locks.erase(owned);
    Save();
    return Outcome::Done;
}

bool Owns(size_t playlist) {
    return g_locks.contains(GuidOf(playlist));
}

}  // namespace page_lock
