#include "pch.h"
#include "api/PrefsApi.h"

#include "api/EventEmit.h"
#include "api/PrefsAccess.h"
#include "api/TypedApi.h"

#include <array>
#include <optional>
#include <vector>

namespace {

using prefs_store::Section;
namespace pf = api::prefs;

prefs_access::Page ReadPage(Section section) {
    return {section, prefs_store::Fields(section), prefs_store::Startup(section), prefs_store::Read(section)};
}

prefs_access::Pages ReadPages() {
    return {ReadPage(Section::Overview), ReadPage(Section::Window), ReadPage(Section::Performance)};
}

void Broadcast(const pf::ChangedPayload& event) {
    api::emit::Broadcast<api::prefs::events::Changed>(event);
}

// 一次“应用”会同步调用各个已编辑页的 apply()。等主线程处理完这次命令再合并通知
using PageWrites = std::array<std::vector<size_t>, prefs_store::kSections.size()>;
std::optional<PageWrites> pendingPageWrites;

void FlushPageWrites() {
    if (!pendingPageWrites) return;
    auto pages = ReadPages();
    for (auto* page : pages.All()) {
        page->written.swap(pendingPageWrites->at(static_cast<size_t>(page->section)));
    }
    pendingPageWrites.reset();
    prefs_access::Publish(pages, Broadcast);
}

api::Result<pf::GetResult> PrefsGet(const pf::GetParams&) {
    auto pages = ReadPages();
    return prefs_access::Get(pages);
}

api::Result<pf::SetResult> PrefsSet(const pf::SetParams& params) {
    // 页面调用可能先于排队的回调到达，不能把两次保存合并或读到下一次写入的值
    FlushPageWrites();
    auto pages = ReadPages();
    return prefs_access::Set(pages, params, prefs_store::WriteField, prefs_store::AfterWrite, Broadcast);
}

}  // namespace

void NotifyPreferencesChanged(Section section, std::span<const size_t> written) {
    if (written.empty() || section == Section::Developer) return;
    if (!pendingPageWrites) {
        pendingPageWrites.emplace();
        fb2k::inMainThread(FlushPageWrites);
    }
    auto& fields = pendingPageWrites->at(static_cast<size_t>(section));
    fields.insert(fields.end(), written.begin(), written.end());
}

void RegisterPrefsApi() {
    api::RegisterApi("prefs.get", PrefsGet);
    api::RegisterApi("prefs.set", PrefsSet);
}
