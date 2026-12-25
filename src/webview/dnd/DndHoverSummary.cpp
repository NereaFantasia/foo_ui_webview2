#include "pch.h"
#include "webview/dnd/DndHoverSummary.h"
#include "webview/dnd/DndTrace.h"
#include "webview/dnd/HdropReader.h"
#include "core/WebViewContext.h"
#include "webview/WebViewHost.h"
#include "media/MediaFile.h"
#include "utils/Encoding.h"
#include <foobar2000/SDK/imageLoaderLite.h>

namespace fb2k_dnd {
namespace {
std::atomic<bool> hoverBusy{false};

std::string LowerExtension(std::string value) {
    for (auto& c : value) if (c >= 'A' && c <= 'Z') c = static_cast<char>(c + ('a' - 'A'));
    return value;
}

void AddExtensions(std::set<std::string>& out, std::string_view text) {
    if (text.size() > kHoverMaxBytes) throw std::runtime_error("Format list is too large");
    std::size_t position = 0;
    while (position < text.size()) {
        const auto end = text.find_first_of(",;:|", position);
        auto part = text.substr(position, end == std::string_view::npos ? text.size() - position : end - position);
        while (!part.empty() && (part.front() == '*' || part.front() == '.' || part.front() == ' ')) part.remove_prefix(1);
        while (!part.empty() && part.back() == ' ') part.remove_suffix(1);
        if (!part.empty() && part.size() < 64 && part.find_first_of("*? /\\") == std::string_view::npos) {
            out.insert(LowerExtension(std::string(part)));
        }
        if (out.size() > 1024) throw std::runtime_error("Too many format extensions");
        if (end == std::string_view::npos) break;
        position = end + 1;
    }
}

HoverFileKind ReadKind(const std::wstring& path) {
    if (path.size() < 3 || path[1] != L':' || (path[2] != L'\\' && path[2] != L'/')) {
        return HoverFileKind::Unknown;
    }
    const bool asciiDrive = (path[0] >= L'A' && path[0] <= L'Z') || (path[0] >= L'a' && path[0] <= L'z');
    if (!asciiDrive) return HoverFileKind::Unknown;
    const wchar_t root[]{path[0], L':', L'\\', L'\0'};
    if (GetDriveTypeW(root) != DRIVE_FIXED) return HoverFileKind::Unknown;
    WIN32_FILE_ATTRIBUTE_DATA data{};
    if (!GetFileAttributesExW(path.c_str(), GetFileExInfoStandard, &data) ||
        (data.dwFileAttributes & (FILE_ATTRIBUTE_REPARSE_POINT | FILE_ATTRIBUTE_OFFLINE | FILE_ATTRIBUTE_DEVICE))) {
        return HoverFileKind::Unknown;
    }
    return (data.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) ? HoverFileKind::Directory : HoverFileKind::File;
}

void Count(api::dnd::DndHoverCounts& counts, HoverCategory category) {
    switch (category) {
    case HoverCategory::Media: ++counts.mediaCandidates; break;
    case HoverCategory::Playlist: ++counts.playlists; break;
    case HoverCategory::Archive: ++counts.archives; break;
    case HoverCategory::Image: ++counts.imageCandidates; break;
    case HoverCategory::Directory: ++counts.directories; break;
    case HoverCategory::Unknown: ++counts.unknown; break;
    }
}
}

struct HoverWorkSlot {
    ~HoverWorkSlot() { hoverBusy.store(false, std::memory_order_release); }
};

std::shared_ptr<DndHoverSummary> DndHoverSummary::FromPaths(ResolveOwner owner, const std::string& session,
    const std::vector<std::wstring>& paths, bool hasFileList, const HdropReadInfo* info) {
    auto summary = std::make_shared<DndHoverSummary>();
    summary->owner_ = owner;
    summary->started_ = DndTraceNowMs();
    summary->result_.sessionId = session;
    summary->result_.state = "pending";
    summary->result_.basis = "enter-file-list";
    summary->result_.addability = "unknown";
    if (!hasFileList) { summary->Unavailable("no-file-list"); return summary; }
    if (info && !info->countKnown) { summary->Unavailable("classification-failed"); return summary; }
    summary->result_.total = static_cast<std::int64_t>(paths.size());
    if (info) {
        summary->result_.total = static_cast<std::int64_t>(info->count);
        if (info->limitExceeded) { summary->Unavailable("input-limit"); return summary; }
        if (info->failed || paths.size() != info->count) {
            summary->Unavailable("classification-failed"); return summary;
        }
    }
    if (paths.size() > kHoverMaxItems) { summary->Unavailable("input-limit"); return summary; }
    std::size_t bytes = 0;
    for (const auto& path : paths) {
        if (path.size() > kHoverMaxPathBytes) { summary->Unavailable("input-limit"); return summary; }
        auto utf8 = WideToUtf8(path);
        if (utf8.empty() || utf8.find('\0') != std::string::npos) {
            summary->Unavailable("classification-failed"); return summary;
        }
        if (utf8.size() > kHoverMaxPathBytes || utf8.size() > kHoverMaxBytes - bytes) {
            summary->Unavailable("input-limit"); return summary;
        }
        bytes += utf8.size();
        summary->utf8_.push_back(std::move(utf8));
    }
    summary->paths_ = paths;
    return summary;
}

std::shared_ptr<DndHoverSummary> DndHoverSummary::FromDataObject(ResolveOwner owner,
    const std::string& session, IDataObject* data) {
    bool hasFileList = false;
    HdropReadInfo info;
    const auto paths = ReadHdropPaths(data, &hasFileList,
        {kHoverMaxItems, kHoverMaxPathBytes, kHoverMaxBytes}, &info);
    return FromPaths(owner, session, paths, hasFileList, &info);
}

bool DndHoverSummary::LifetimeValid() const {
    const auto ended = ended_.load(std::memory_order_acquire);
    return !cancelled_.load(std::memory_order_acquire) &&
        !HoverSummaryExpired(started_, ended < 0 ? std::nullopt : std::optional(ended), DndTraceNowMs());
}

bool DndHoverSummary::Alive() const {
    if (!LifetimeValid()) return false;
    auto* host = WebViewContext::GetInstance().GetWebViewHost(reinterpret_cast<HWND>(owner_.hwnd));
    const WebViewHost::DocumentStamp stamp{owner_.hostSerial, owner_.navigationGeneration, owner_.hostGeneration};
    return host && host->IsCurrentDocument(stamp);
}

void DndHoverSummary::End(std::int64_t now) {
    std::int64_t expected = -1;
    ended_.compare_exchange_strong(expected, now);
}

void DndHoverSummary::Unavailable(const char* reason) {
    result_.state = "unavailable";
    result_.reason = reason;
    result_.counts.reset();
    paths_.clear();
    utf8_.clear();
}

void DndHoverSummary::Fail() { Unavailable("classification-failed"); }

std::string DndHoverSummary::Start() {
    if (hoverBusy.exchange(true, std::memory_order_acq_rel)) return "BUSY";
    std::shared_ptr<HoverWorkSlot> slot;
    try {
        slot = std::make_shared<HoverWorkSlot>();
        for (const auto& loader : playlist_loader::enumerate()) {
            const auto* extension = loader->get_extension();
            if (!Alive()) return "NOT_FOUND";
            if (extension) AddExtensions(playlists_, extension);
        }
        for (const auto& provider : filesystem::enumerate()) {
            archive_v3::ptr archive;
            const bool hasArchive = provider->service_query_t(archive);
            if (!Alive()) return "NOT_FOUND";
            if (hasArchive) {
                pfc::string8 extensions;
                archive->list_extensions(extensions);
                if (!Alive()) return "NOT_FOUND";
                AddExtensions(archives_, extensions.get_ptr());
            }
        }
        const std::string_view pictures = FB2K_GETOPENFILENAME_PICTUREFILES;
        AddExtensions(images_, pictures.substr(pictures.find('|') + 1));
        if (!Alive()) return "NOT_FOUND";
        const auto self = shared_from_this();
        if (!media::QueueMediaIo([self, slot] { self->ReadAttributes(slot); }, [self, slot] { self->Fail(); })) {
            return "BUSY";
        }
        startedWork_ = true;
        return {};
    } catch (...) {
        if (!slot) hoverBusy.store(false, std::memory_order_release);
        Fail();
        return {};
    }
}

void DndHoverSummary::ReadAttributes(const std::shared_ptr<HoverWorkSlot>& slot) noexcept try {
    const auto kinds = std::make_shared<std::vector<HoverFileKind>>();
    kinds->reserve(paths_.size());
    for (const auto& path : paths_) {
        if (!LifetimeValid() || media::detail::ioStopping.load(std::memory_order_acquire)) return;
        kinds->push_back(ReadKind(path));
    }
    if (media::detail::ioStopping.load(std::memory_order_acquire)) return;
    const auto self = shared_from_this();
    fb2k::inMainThread([self, kinds, slot] { self->ClassifyBatch(kinds, 0, slot); });
} catch (...) { deliveryFailed_.store(true, std::memory_order_release); }

void DndHoverSummary::ClassifyBatch(const std::shared_ptr<std::vector<HoverFileKind>>& kinds,
    std::size_t offset, const std::shared_ptr<HoverWorkSlot>& slot) try {
    if (result_.state != "pending") return;
    if (!Alive()) { Cancel(); return; }
    const auto end = std::min(offset + 16, kinds->size());
    for (; offset < end; ++offset) {
        HoverFormats formats;
        if ((*kinds)[offset] == HoverFileKind::File) {
            const auto path = utf8_[offset];
            const auto extension = LowerExtension(pfc::string_extension(path.c_str()).get_ptr());
            formats.playlist = playlists_.contains(extension);
            formats.archive = archives_.contains(extension);
            formats.image = images_.contains(extension);
            if (!formats.playlist && !formats.archive) formats.media = input_entry::g_is_supported_path(path.c_str());
            if (!Alive()) { Cancel(); return; }
            if (result_.state != "pending") return;
        }
        Count(counts_, ClassifyHoverItem((*kinds)[offset], formats));
    }
    if (offset < kinds->size()) {
        const auto self = shared_from_this();
        fb2k::inMainThread([self, kinds, offset, slot] { self->ClassifyBatch(kinds, offset, slot); });
    } else {
        result_.counts = counts_;
        result_.state = "ready";
        paths_.clear();
        utf8_.clear();
    }
} catch (...) { Fail(); }

api::Result<api::dnd::GetHoverSummaryResult> DndHoverSummary::Read(
    const ResolveOwner& owner, const std::string& session) {
    if (owner != owner_ || session != result_.sessionId || !Alive()) {
        return api::Fail("Drag summary is not available for this document.", "NOT_FOUND");
    }
    if (deliveryFailed_.exchange(false)) Fail();
    if (result_.state == "pending" && !startedWork_) {
        const auto error = Start();
        if (!error.empty()) return api::Fail("Could not start drag classification.", error);
    }
    if (!Alive()) return api::Fail("Drag summary is no longer available.", "NOT_FOUND");
    return result_;
}

} // namespace fb2k_dnd
