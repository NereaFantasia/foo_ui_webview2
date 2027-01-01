#include "pch.h"
#include "media/BrowseArtwork.h"

#include "api/ArtworkApi.h"
#include "core/HttpFetch.h"
#include "settings/SecurityConfig.h"
#include "utils/SubsongUtils.h"

#include <foobar2000/SDK/album_art_helpers.h>

#include <chrono>
#include <memory>
#include <string>
#include <string_view>

namespace media::browse_artwork {
namespace {

// 与 metadata.setBrowseInfo 的声明一致
constexpr std::uint64_t kMaxBytes = 20 * 1024 * 1024;

std::string UrlOf(const metadb_handle_ptr& track) {
    metadb_info_container::ptr info, browse;
    track->get_browse_info_ref(info, browse);
    const char* url = browse.is_valid() ? browse->info().info_get(kUrlField) : nullptr;
    return url ? url : "";
}

// abort 触发时取消请求。析构后不再触碰 cancel
class CancelOnAbort {
public:
    CancelOnAbort(abort_callback& abort, http_fetch::CancelSource& cancel) {
        const auto fire = [](void* source, BOOLEAN) { static_cast<http_fetch::CancelSource*>(source)->Cancel(); };
        if (!RegisterWaitForSingleObject(&wait_, abort.get_abort_event(), fire, &cancel, INFINITE,
                                         WT_EXECUTEONLYONCE)) {
            wait_ = nullptr;
        }
    }
    ~CancelOnAbort() {
        if (wait_) UnregisterWaitEx(wait_, INVALID_HANDLE_VALUE);
    }
    CancelOnAbort(const CancelOnAbort&) = delete;
    CancelOnAbort& operator=(const CancelOnAbort&) = delete;

private:
    HANDLE wait_ = nullptr;
};

album_art_data::ptr Download(const std::string& url, abort_callback& abort) {
    if (core_api::is_main_thread()) return nullptr;
    abort.check();

    http_fetch::Request request;
    request.url = url;
    request.connectTimeout = std::chrono::seconds(10);
    request.idleTimeout = std::chrono::seconds(10);
    request.totalTimeout = std::chrono::seconds(30);
    request.autoLogonToIntranet = false;
    request.maxBytes = kMaxBytes;
    if (!security_config::IsLocalNetworkAccessAllowed()) {
        request.allowAddress = [](const http_fetch::IpAddress& ip, std::string_view) {
            return !http_fetch::IsPrivateAddress(ip);
        };
    }
    request.cancel = std::make_shared<http_fetch::CancelSource>();

    http_fetch::MemoryResponse response;
    {
        const CancelOnAbort link(abort, *request.cancel);
        response = http_fetch::FetchToMemory(request);
    }
    abort.check();

    std::string reason;
    if (response.outcome.failure == http_fetch::Failure::AddressRejected) {
        reason = "local network access is disabled";
    } else if (response.outcome.failure != http_fetch::Failure::None) {
        reason = response.outcome.message;
    } else if (!std::string_view(artwork_internal::DetectMimeType(
                    reinterpret_cast<const uint8_t*>(response.body.data()), response.body.size()))
                    .starts_with("image/")) {
        reason = "the response is not a supported image";
    }
    if (!reason.empty()) {
        console::printf("[Artwork] No cover from %s: %s", http_fetch::LogTarget(url).c_str(), reason.c_str());
        return nullptr;
    }
    return album_art_data_impl::g_create(response.body.data(), response.body.size());
}

class Instance : public album_art_extractor_instance_v2 {
public:
    explicit Instance(std::string url) : url_(std::move(url)) {}

    album_art_data_ptr query(const GUID& what, abort_callback& abort) override {
        if (what != album_art_ids::cover_front) throw exception_album_art_not_found();
        album_art_data::ptr data = Download(url_, abort);
        if (!data.is_valid()) throw exception_album_art_not_found();
        return data;
    }

    // 图片的来源是地址本身。fb2k://artwork 按来源区分缓存，地址变化后不会取到旧图
    album_art_path_list::ptr query_paths(const GUID& what, abort_callback&) override {
        if (what != album_art_ids::cover_front) return fb2k::service_new<album_art_path_list_dummy>();
        return fb2k::service_new<album_art_path_list_impl>(url_.c_str());
    }

private:
    const std::string url_;
};

// foobar2000 找不到内嵌、同目录或其他来源的图片时调用。远程地址的内嵌图片 foobar2000 不读取
class Fallback : public album_art_fallback {
public:
    album_art_extractor_instance_v2::ptr open(metadb_handle_list_cref items, pfc::list_base_const_t<GUID> const& ids,
                                              abort_callback&) override {
        const bool wantsFront = ids.find_item(album_art_ids::cover_front) != pfc_infinite;
        std::string url = wantsFront && items.get_count() > 0 ? UrlOf(items[0]) : std::string();
        if (url.empty()) throw exception_album_art_not_found();
        return fb2k::service_new<Instance>(std::move(url));
    }
};

FB2K_SERVICE_FACTORY(Fallback);

}  // namespace

std::string UrlFor(const std::string& path) {
    const metadb_handle_ptr track = SubsongUtils::CreateTrackHandle(path);
    return track.is_valid() ? UrlOf(track) : std::string();
}

album_art_data::ptr Fetch(const metadb_handle_ptr& track, abort_callback& abort) {
    if (!track.is_valid()) return nullptr;
    const std::string url = UrlOf(track);
    return url.empty() ? nullptr : Download(url, abort);
}

}  // namespace media::browse_artwork
