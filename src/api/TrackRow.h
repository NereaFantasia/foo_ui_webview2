#pragma once
// TrackRow.h - builds the shared track row (api::common::Track, declared in
// src/api/schema/common.ts) from a metadb handle.
//
// Every endpoint that returns whole track rows goes through here, so the
// field rules live in one place:
//   handle        absolutePath plus "|subsong:N" when the subsong is not 0
//   path          the path as foobar2000 stores it (file://, file-relative://, a URL)
//   absolutePath  the native path without a subsong suffix; the stored path
//                 when no native form exists (a remote URL)
//   artist / albumArtist / genre   every value joined with ", "
//   artists / albumArtists / genres   the same values in tag order, including
//                 duplicates and empty strings, so joining each array with ", "
//                 reproduces its display string
//   rating        the %rating% statistic when it is 1..5, else the RATING tag
//                 clamped to 0..5 (RatingResolve.h); main thread only, because
//                 the cached titleformat script is shared
//   fileSize      get_filesize(); the SDK's "unknown" value casts to -1
//
// Fields the file's tags leave empty come from its browse info (TrackInfoOf), except in
// library.* rows, which have to agree with the library's albums, artists and genres.
// A handle with neither (a file foobar2000 never opened) yields a row with the
// identity fields filled and everything else empty or zero.
//
// A caller that builds rows off the main thread fills the identity fields and
// rating on the main thread and the metadata from an info snapshot on the
// worker; BuildTrackRow is the two halves plus rating in one go.
#include "api/AlbumIdentity.h"
#include "api/MetaAccess.h"
#include "api/RatingResolve.h"
#include "api/generated/CommonSchema.h"
#include "utils/StringUtils.h"
#include "utils/SubsongUtils.h"

#include <cstdint>
#include <format>
#include <string>
#include <vector>

#include <foobar2000/SDK/metadb_info_container_impl.h>

// The fields that name a track: handle, path, absolutePath and subsong. Events
// that report tracks without a whole row, such as metadb:changed, take handle
// and subsong from here too, so a page can match them to the rows by handle.
// Main thread: g_get_native_path can hand a non-file:// path to a third-party
// filesystem implementation.
struct TrackIdentity {
    std::string handle;
    std::string path;
    std::string absolutePath;
    t_uint32 subsong = 0;
};

inline TrackIdentity TrackIdentityOf(const metadb_handle_ptr& track) {
    const std::string rawPath = track->get_path();
    // A stored path never carries the suffix, but a handle minted from a
    // "path|subsong:N" string may; strip it so absolutePath stays a plain path.
    auto [rawBasePath, rawPathSubsong] = SubsongUtils::ParseSubsongPath(rawPath);

    pfc::string8 nativePath;
    filesystem::g_get_native_path(rawBasePath.c_str(), nativePath);
    TrackIdentity id;
    id.absolutePath = StringUtils::SafeUtf8(nativePath.get_ptr());
    if (id.absolutePath.empty()) id.absolutePath = StringUtils::SafeUtf8(rawBasePath.c_str());

    id.subsong = track->get_subsong_index();
    if (id.subsong == 0 && rawPathSubsong > 0) id.subsong = rawPathSubsong;

    id.handle = fb2k_paths::JoinSubsongPath(id.absolutePath, id.subsong);
    id.path = StringUtils::SafeUtf8(rawPath.c_str());
    return id;
}

// The most tracks a change event (library:items*, metadb:changed) names one by
// one. Past it the event names none and says `truncated`: a page then reads
// again everything it shows, which beats patching from a partial list.
inline constexpr size_t kChangedHandlesLimit = 5000;

// Fills `handles` with the handle of every valid track, or leaves it empty and
// returns true when there are more than kChangedHandlesLimit. Main thread, as
// TrackIdentityOf.
inline bool FillChangedHandles(metadb_handle_list_cref items, std::vector<std::string>& handles) {
    if (items.get_count() > kChangedHandlesLimit) return true;
    handles.reserve(items.get_count());
    for (size_t i = 0; i < items.get_count(); ++i) {
        if (items[i].is_valid()) handles.push_back(TrackIdentityOf(items[i]).handle);
    }
    return false;
}

// The identity fields plus fileSize. Main thread, as TrackIdentityOf, and
// because get_filesize() reads the mutable file stats.
inline void FillTrackIdentity(api::common::Track& row, const metadb_handle_ptr& track) {
    TrackIdentity id = TrackIdentityOf(track);
    row.handle = std::move(id.handle);
    row.path = std::move(id.path);
    row.absolutePath = std::move(id.absolutePath);
    row.subsong = id.subsong;
    row.fileSize = static_cast<std::int64_t>(track->get_filesize());
}

// Tag and technical fields; reads only the info snapshot, so any thread will
// do. Leaves the identity fields and rating alone.
inline void FillTrackMetadata(api::common::Track& row, const file_info& info) {
    auto getMeta = [&](const char* name) -> std::string {
        return MetaFirst(info, name);
    };
    auto getMetaInt = [&](const char* name) -> std::int64_t {
        const char* value = info.meta_get(name, 0);
        return value ? atoi(value) : 0;
    };

    row.title = getMeta("title");
    row.artist = MetaJoined(info, "artist");
    row.artists = MetaValuesRaw(info, "artist");
    row.album = getMeta("album");
    row.albumId = AlbumIdOf(info);
    // One lookup per pair: joining MetaValuesRaw gives what MetaJoined would (MetaAccess.h).
    row.albumArtists = MetaValuesRaw(info, "album artist");
    row.albumArtist = JoinMetaValues(row.albumArtists, ", ");
    row.genres = MetaValuesRaw(info, "genre");
    row.genre = JoinMetaValues(row.genres, ", ");
    row.date = getMeta("date");
    row.trackNumber = getMetaInt("tracknumber");
    row.discNumber = getMetaInt("discnumber");
    row.duration = info.get_length();
    row.bitrate = static_cast<std::int64_t>(info.info_get_bitrate());
    row.sampleRate = static_cast<std::int64_t>(info.info_get_int("samplerate"));
    row.channels = static_cast<std::int64_t>(info.info_get_int("channels"));
    const char* codec = info.info_get("codec");
    row.codec = codec ? StringUtils::SafeUtf8(codec) : std::string();
}

// `info` may be null when the handle has no information loaded.
inline api::common::Track BuildTrackRow(const metadb_handle_ptr& track, const file_info* info) {
    api::common::Track row;
    FillTrackIdentity(row, track);

    if (info == nullptr) {
        row.duration = track->get_length();
        return row;
    }

    FillTrackMetadata(row, *info);
    row.rating = ResolveTrackRating(track, info).value;
    return row;
}

// What foobar2000 shows for a track: the file's cached information, with browse info
// (metadata.setBrowseInfo, internet playlists) for the fields it lacks. Never null; any thread.
inline metadb_info_container::ptr TrackInfoOf(const metadb_handle_ptr& track) {
    metadb_info_container::ptr info, browse;
    track->get_browse_info_ref(info, browse);
    if (!browse.is_valid()) return info.is_valid() ? info : track->get_info_ref();
    if (!info.is_valid()) return browse;
    file_info_impl merged(info->info());
    merged.merge_fallback(browse->info());
    auto container = fb2k::service_new<metadb_info_container_const_impl>();
    container->m_info = merged;
    container->m_stats = t_filestats2::from_legacy(info->stats());
    return container;
}

inline api::common::Track BuildTrackRow(const metadb_handle_ptr& track) {
    metadb_info_container::ptr container = TrackInfoOf(track);
    return BuildTrackRow(track, container.is_valid() ? &container->info() : nullptr);
}
