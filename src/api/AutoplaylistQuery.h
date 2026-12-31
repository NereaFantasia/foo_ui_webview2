#pragma once
#include "api/PlaylistTarget.h"
#include "domain/autoplaylist/AutoplaylistConfig.h"
#include <string_view>

namespace api::autoplaylist_query {

using managed_autoplaylist::Config;
using QueryStatus = IPlaylistService::AutoplaylistQueryStatus;
using UpdateResult = playlist::SetAutoplaylistQueryResult;

inline std::string_view ProviderOf(const IPlaylistService& service, size_t index,
                                   const IPlaylistService::AutoplaylistDetectResult& detected) {
    if (detected.isDuiAutoplaylist) return "lock";
    try {
        if (service.is_builtin_autoplaylist(index)) return "builtin";
        if (service.is_managed_autoplaylist(index)) return "managed";
    } catch (...) {
        // 无法确认客户端身份时，按外部提供者处理，禁止替换
    }
    return "external";
}

// getAutoplaylistInfo 与 getAutoplaylistQuery 共用的自动播放列表状态
template <class R>
R AutoplaylistStateOf(const IPlaylistService& service, size_t index) {
    R result;
    result.playlist = static_cast<std::int64_t>(index);
    result.playlistGuid = PlaylistGuidOf(service, index);
    const auto det = service.detect_autoplaylist(index);
    result.isAutoplaylist = det.isAutoplaylist;
    if (!det.isAutoplaylist) return result;

    const uint32_t flags = det.isDuiAutoplaylist ? 0 : service.get_autoplaylist_flags(index);
    result.keepSorted = (flags & autoplaylist_flag_sort) != 0;
    result.source = det.isDuiAutoplaylist ? "dui" : "sdk";
    result.provider = ProviderOf(service, index, det);
    if (!det.lockName.empty()) result.lockName = det.lockName;
    return result;
}

inline playlist::GetAutoplaylistQueryResult Read(const IPlaylistService& service, size_t index) {
    auto result = AutoplaylistStateOf<playlist::GetAutoplaylistQueryResult>(service, index);
    if (!result.isAutoplaylist) return result;

    IPlaylistService::AutoplaylistQueryRead read;
    if (result.provider == "builtin") read = service.read_autoplaylist_query(index);
    if (read.status == QueryStatus::Ok) {
        result.query = std::move(read.query);
        result.sort = std::move(read.sort);
    } else if (result.provider == "managed") {
        result.note = "Managed by this component; read it with playlist.getAutoplaylistConfig";
    } else if (read.status == QueryStatus::Unreadable) {
        result.note = "The autoplaylist configuration could not be parsed";
    } else {
        result.note = "The autoplaylist provider does not support reading its query";
    }
    return result;
}

inline Failure Unsupported(const char* reason) {
    return Fail("Only built-in autoplaylists support query updates", ApiErrorCode::NOT_SUPPORTED,
        {{"details", nlohmann::json{{"reason", reason}}}});
}

// touched 表示已开始改动列表，此后规则是否仍为原值无法确认
inline Failure UpdateFailed(bool touched) {
    return Fail("Could not update the autoplaylist rules", ApiErrorCode::OPERATION_FAILED,
        {{"details", nlohmann::json{{"state", touched ? "unknown" : "unchanged"}}}});
}

// 摘除和挂接会触发回调，列表可能已移动或删除。写入、回滚和读回都须按原 GUID 定位
class Target {
public:
    Target(IPlaylistService& service, size_t index) : service_(service), guid_(service.get_playlist_guid(index)) {}

    size_t Locate() const {
        const size_t index = service_.find_playlist_by_guid(guid_);
        if (index >= service_.get_playlist_count() || service_.get_playlist_guid(index) != guid_) {
            throw std::runtime_error("Autoplaylist target disappeared");
        }
        return index;
    }

    UpdateResult Snapshot(size_t index, const Config& config) const {
        return {static_cast<std::int64_t>(index), GuidUtils::GuidToString(guid_),
            config.query, config.sort, config.keepSorted};
    }

    std::optional<Failure> Replace(const Config& current, uint32_t flags, const Config& candidate,
                                   uint32_t updated) const {
        service_.remove_autoplaylist_client(Locate());
        const auto index = Locate();
        if (service_.autoplaylist_is_client_present(index)) return UpdateFailed(true);
        try {
            service_.add_autoplaylist_client(index, candidate.query.c_str(), candidate.sort.c_str(), updated);
        } catch (...) {
            return Restore(current, flags);
        }
        return std::nullopt;
    }

private:
    Failure Restore(const Config& current, uint32_t flags) const {
        try {
            const auto index = Locate();
            if (!service_.autoplaylist_is_client_present(index)) {
                service_.add_autoplaylist_client(index, current.query.c_str(), current.sort.c_str(), flags);
                const auto restored = Locate();
                const auto actual = service_.read_autoplaylist_query(restored);
                if (actual.status == QueryStatus::Ok && actual.query == current.query &&
                    actual.sort == current.sort && service_.get_autoplaylist_flags(restored) == flags) {
                    return Fail("The original autoplaylist rules were restored", ApiErrorCode::OPERATION_FAILED,
                        {{"details", nlohmann::json{{"state", "unchanged"}}}});
                }
            }
        } catch (...) {
            // 回调可能移除目标或接管客户端，只有核对原规则和标志后才能确认已恢复
        }
        return Fail("Could not restore the autoplaylist rules", ApiErrorCode::OPERATION_FAILED,
            {{"details", nlohmann::json{{"reason", "rollbackFailed"}, {"state", "unknown"}}}});
    }

    IPlaylistService& service_;
    GUID guid_;
};

inline Result<UpdateResult> Update(IPlaylistService& service, const playlist::SetAutoplaylistQueryParams& p) {
    size_t index = 0;
    if (auto failure = ResolvePlaylistTarget(service, p.playlist, p.playlistGuid, index, PlaylistOmitted::Refuse)) {
        return *failure;
    }

    bool touched = false;
    try {
        const Target target(service, index);
        const auto detected = service.detect_autoplaylist(index);
        if (!detected.isAutoplaylist) return Unsupported("notAutoplaylist");
        const auto provider = ProviderOf(service, index, detected);
        if (provider == "managed") return Unsupported("managedProvider");
        if (provider != "builtin") return Unsupported("notBuiltinProvider");
        const auto read = service.read_autoplaylist_query(index);
        if (read.status != QueryStatus::Ok) return UpdateFailed(touched);
        const uint32_t flags = service.get_autoplaylist_flags(index);
        const Config current{read.query, read.sort, (flags & autoplaylist_flag_sort) != 0};
        if (p.expectedQuery != current.query || p.expectedSort != current.sort) {
            const nlohmann::json rules{{"query", current.query}, {"sort", current.sort}, {"keepSorted", current.keepSorted}};
            return Fail("The autoplaylist rules changed", ApiErrorCode::STALE_TARGET,
                {{"details", nlohmann::json{{"current", rules}}}});
        }

        const auto candidate = managed_autoplaylist::ApplyPatch(current, {p.query, p.sort, p.keepSorted});
        if (candidate == current) return target.Snapshot(index, current);
        service.validate_autoplaylist_query(candidate);
        if (!service.is_builtin_autoplaylist(target.Locate())) return UpdateFailed(touched);
        const uint32_t updated = candidate.keepSorted ? flags | autoplaylist_flag_sort
            : flags & ~static_cast<uint32_t>(autoplaylist_flag_sort);
        touched = true;
        if (candidate.query == current.query && candidate.sort == current.sort) {
            service.set_autoplaylist_flags(target.Locate(), updated);
        } else if (auto failure = target.Replace(current, flags, candidate, updated)) {
            return *failure;
        }

        index = target.Locate();
        const auto actual = service.read_autoplaylist_query(index);
        if (actual.status != QueryStatus::Ok) return UpdateFailed(touched);
        const bool keepSorted = (service.get_autoplaylist_flags(index) & autoplaylist_flag_sort) != 0;
        return target.Snapshot(index, {actual.query, actual.sort, keepSorted});
    } catch (const managed_autoplaylist::ValidationError& error) {
        return Fail(error.what(), ApiErrorCode::INVALID_PARAMS, {{"details", nlohmann::json{{"param", error.param}}}});
    } catch (...) {
        return UpdateFailed(touched);
    }
}

}  // namespace api::autoplaylist_query
