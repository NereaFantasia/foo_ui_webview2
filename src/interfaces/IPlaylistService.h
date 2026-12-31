#pragma once
#include <map>
#include <optional>
#include <string>
#include <vector>
#include <functional>
#include <guiddef.h>
#include <nlohmann/json.hpp>

#include "api/generated/PlaylistSchema.h"
#include "api/AutoplaylistEditor.h"

// fields 投影的解析结果（TrackWireSnapshot.h）。接口签名只按引用传递，
// 前向声明让本头不把 ErrorEnvelope 链带进每个消费方；要读成员的定义方
// （PlaylistApi.cpp、MockPlaylistService.h）自己含 TrackWireSnapshot.h。
struct TrackFieldSelection;
namespace managed_autoplaylist { struct Config; }

// Abstract interface for PlaylistApi handler operations.
// Production: Fb2kPlaylistService (delegates to playlist_manager / autoplaylist_manager).
// Testing:    MockPlaylistService (in-memory state + call counters).
class IPlaylistService {
public:
    virtual ~IPlaylistService() = default;

    // -- Playlist lifecycle (CRUD) ------------------------------

    /** @brief Total number of playlists. */
    virtual size_t get_playlist_count() const = 0;
    /** @brief Index of the active (focused) playlist. */
    virtual size_t get_active_playlist() const = 0;
    /** @brief Make the playlist at the given index active. */
    virtual void set_active_playlist(size_t index) = 0;
    /** @brief Index of the playlist that owns the now-playing item. */
    virtual size_t get_playing_playlist() const = 0;

    /** @brief Find a playlist by name, ignoring case. Returns SIZE_MAX if absent. */
    virtual size_t find_playlist(const std::string& name) const = 0;

    // 只有省略名称时才按 playlist_manager::create_playlist_autoname 的规则取名
    std::string resolve_new_playlist_name(const std::optional<std::string>& name, const std::string& base) const {
        if (name) return *name;
        std::string candidate = base;
        for (size_t suffix = 2; find_playlist(candidate) != SIZE_MAX; ++suffix) {
            candidate = base + " (" + std::to_string(suffix) + ")";
        }
        return candidate;
    }

    /** @brief Create a playlist with the given name at position; returns its index. */
    virtual size_t create_playlist(const std::string& name, size_t position) = 0;
    /** @brief Remove the playlist at the given index. */
    virtual bool remove_playlist(size_t index) = 0;
    /** @brief Rename the playlist at the given index. */
    virtual bool playlist_rename(size_t index, const std::string& name) = 0;
    /** @brief Remove all tracks from the playlist. */
    virtual void playlist_clear(size_t index) = 0;
    /** @brief Snapshot the playlist so the next edit can be undone. */
    virtual void playlist_undo_backup(size_t index) = 0;
    /** @brief Number of tracks in the playlist. */
    virtual size_t playlist_get_item_count(size_t index) const = 0;
    /** @brief Write the playlist's name to out; false if the index is invalid. */
    virtual bool playlist_get_name(size_t index, std::string& out) const = 0;

    // -- Identity -----------------------------------------------

    /** @brief GUID of the playlist at the given index; it stays with the playlist when others
        are added, removed or reordered. */
    virtual GUID get_playlist_guid(size_t index) const = 0;
    /** @brief Current index of the playlist with this GUID. An index not below
        get_playlist_count() means no playlist has it. */
    virtual size_t find_playlist_by_guid(const GUID& guid) const = 0;

    // -- Lock queries -------------------------------------------

    /** @brief Whether the playlist currently has an editing lock. */
    virtual bool playlist_lock_is_present(size_t index) const = 0;
    /** @brief Write the lock owner's name to out; false if unlocked. */
    virtual bool playlist_lock_query_name(size_t index, std::string& out) const = 0;
    /** @brief Operations the lock blocks, as playlist_lock::filter_* bits; 0 if unlocked. */
    virtual uint32_t playlist_lock_get_filter_mask(size_t index) const = 0;

    // -- Autoplaylist (lightweight check) -----------------------

    /** @brief Whether the playlist is backed by an autoplaylist client. */
    virtual bool autoplaylist_is_client_present(size_t index) const = 0;

    // -- High-level aggregators ---------------------------------

    // PlaylistGetAll: returns summary for every playlist
    struct PlaylistInfo {
        size_t index = 0;
        std::string name;
        size_t trackCount = 0;
        bool isActive = false;
        bool isPlaying = false;
        bool isLocked = false;
        bool canReorder = true;
        bool isAutoplaylist = false;
        GUID guid{};
    };
    /** @brief Summary (name, counts, flags) of every playlist. */
    virtual std::vector<PlaylistInfo> get_all_playlists() const = 0;

    // PlaylistGetActive / PlaylistGetPlaying: detailed single-playlist query
    struct PlaylistDetail {
        bool found = false;
        size_t index = 0;
        std::string name;
        size_t trackCount = 0;
        bool isActive = false;
        bool isPlaying = false;
        bool isLocked = false;
        bool canReorder = true;
        double duration = 0.0;
        GUID guid{};
    };
    /** @brief Detailed info for one playlist (optionally including total duration). */
    virtual PlaylistDetail get_playlist_detail(size_t index, bool includeDuration) const = 0;

    // -- Selection management -----------------------------------

    /** @brief Indices of the selected tracks in the playlist. */
    virtual std::vector<size_t> get_selection_indices(size_t playlist) const = 0;
    /** @brief Select the given track indices (optionally clearing the prior selection). */
    virtual void set_selection(size_t playlist, const std::vector<size_t>& indices, bool clearOthers) = 0;
    /** @brief Select every track in the playlist. */
    virtual void select_all(size_t playlist) = 0;
    /** @brief Clear the playlist's selection. */
    virtual void deselect_all(size_t playlist) = 0;

    // -- Focus item ---------------------------------------------

    /** @brief Index of the focused track (SIZE_MAX if none). */
    virtual size_t get_focus_item(size_t playlist) const = 0;  // SIZE_MAX if none
    /** @brief Set the focused track by index. */
    virtual void set_focus_item(size_t playlist, size_t trackIndex) = 0;

    // -- Track removal ------------------------------------------

    /** @brief Remove the given track indices from the playlist; false if foobar2000 refused, for
        example because of the playlist's lock. Indices past the end are ignored. */
    virtual bool remove_tracks(size_t playlist, const std::vector<size_t>& indices) = 0;
    /** @brief Remove the currently selected tracks; false if foobar2000 refused, as remove_tracks. */
    virtual bool remove_selection(size_t playlist) = 0;

    // -- Track movement + playback ------------------------------

    /** @brief Move the selected tracks by delta positions (negative = up); false if foobar2000
        refused, for example because of the playlist's lock. */
    virtual bool move_selection(size_t playlist, int delta) = 0;
    /** @brief Trigger the track's default action (usually start playback). */
    virtual void execute_default_action(size_t playlist, size_t trackIndex) = 0;

    // -- Track insert (involves metadb resolution) -------------

    struct InsertTracksResult {
        bool success = false;
        std::string error;
        size_t addedCount = 0;
        size_t invalidCount = 0;
        size_t countBefore = 0;
        size_t totalCount = 0;
        bool refused = false;  // foobar2000 refused the insert, as a lock does
    };
    /** @brief Resolve handle specs and insert the tracks at position. */
    virtual InsertTracksResult insert_tracks(size_t playlist, size_t position, const nlohmann::json& handles) = 0;

    // -- Track info retrieval (involves metadb + titleformat) --

    /** @brief A page of playlist rows, in the declared shape of playlist.getTracks.
        `fields` is the parsed projection; projected=false gives whole rows with the play
        statistics. `formats` maps column names to Title Formatting patterns. */
    virtual api::playlist::GetTracksResult get_tracks(size_t playlist, size_t start, size_t count,
                                                      const std::map<std::string, std::string>& formats,
                                                      const TrackFieldSelection& fields) const = 0;
    /** @brief The given rows, in the declared shape of playlist.getTracksAt: in the order given,
        rows past the last one skipped, a row given twice returned twice. `formats` and `fields` as
        in get_tracks. */
    virtual api::playlist::GetTracksAtResult get_tracks_at(size_t playlist, const std::vector<size_t>& rows,
                                                          const std::map<std::string, std::string>& formats,
                                                          const TrackFieldSelection& fields) const = 0;
    /** @brief The selected rows, in the declared shape of playlist.getSelectedTracks. */
    virtual api::playlist::GetSelectedTracksResult get_selected_tracks(size_t playlist) const = 0;

    // -- Playlist duplication -----------------------------------

    // PlaylistDuplicate: copy a playlist with all tracks
    struct DuplicateResult {
        bool success = false;
        std::string error;
        size_t newIndex = 0;
        size_t sourceIndex = 0;
        std::string name;
        size_t trackCount = 0;
    };
    /** @brief Copy a playlist (with all its tracks) under a new name. */
    virtual DuplicateResult duplicate_playlist(size_t sourceIndex, const std::string& newName) = 0;

    // -- Undo / Redo --------------------------------------------

    /** @brief Restore the playlist's previous state (undo). */
    virtual bool undo_restore(size_t playlist) = 0;
    /** @brief Re-apply an undone change (redo). */
    virtual bool redo_restore(size_t playlist) = 0;
    virtual bool is_undo_available(size_t playlist) = 0;
    virtual bool is_redo_available(size_t playlist) = 0;

    // -- Reorder / Sort -----------------------------------------

    /** @brief Reorder tracks by an explicit index permutation; false if foobar2000 refused, for
        example because of the playlist's lock. */
    virtual bool reorder_items(size_t playlist, const size_t* order, size_t count) = 0;
    /** @brief Sort tracks by a titleformat pattern (optionally selected only); false if
        foobar2000 refused, for example because of the playlist's lock. */
    virtual bool sort_by_format(size_t playlist, const char* pattern, bool selectedOnly) = 0;

    // -- Autoplaylist management --------------------------------

    struct AutoplaylistDetectResult {
        bool isAutoplaylist = false;
        bool isDuiAutoplaylist = false;
        std::string lockName;
    };
    /** @brief Detect whether (and which kind of) autoplaylist backs the playlist. */
    virtual AutoplaylistDetectResult detect_autoplaylist(size_t playlist) const = 0;
    /** @brief Probe the current editor on the main thread without opening its UI. */
    virtual api::autoplaylist_editor::Probe probe_autoplaylist_editor(size_t playlist) const = 0;
    /** @brief Whether the provider implements this component's editable configuration protocol. */
    virtual bool is_managed_autoplaylist(size_t) const { return false; }
    /** @brief Identify foobar2000's query/sort client without decoding its configuration. */
    virtual bool is_builtin_autoplaylist(size_t playlist) const = 0;

    enum class AutoplaylistQueryStatus {
        Unsupported,  // not a client whose configuration this service reads
        Unreadable,   // a supported client whose configuration could not be decoded
        Ok,
    };
    struct AutoplaylistQueryRead {
        AutoplaylistQueryStatus status = AutoplaylistQueryStatus::Unsupported;
        std::string query;
        std::string sort;
    };
    /** @brief Read the current query and sort of a foobar2000 built-in autoplaylist client. Main thread only. */
    virtual AutoplaylistQueryRead read_autoplaylist_query(size_t) const { return {}; }
    /** @brief Compile both expressions before detaching the current client. */
    virtual void validate_autoplaylist_query(const managed_autoplaylist::Config& config) const = 0;
    /** @brief Convert the playlist into an autoplaylist driven by a query/sort. */
    virtual void add_autoplaylist_client(size_t playlist, const char* query, const char* sort, uint32_t flags) = 0;
    /** @brief Detach the autoplaylist client, leaving a normal playlist. */
    virtual void remove_autoplaylist_client(size_t playlist) = 0;
    /** @brief Current autoplaylist flag bits for the playlist. */
    virtual uint32_t get_autoplaylist_flags(size_t playlist) const = 0;
    /** @brief Update the manager flags without replacing the client. */
    virtual void set_autoplaylist_flags(size_t playlist, uint32_t flags) = 0;

    // -- Playlist-level reorder ---------------------------------

    /** @brief Reorder the playlists themselves by an index permutation. */
    virtual bool reorder_playlists(const size_t* order, size_t count) = 0;

    // -- Path-based insertion -----------------------------------

    // foobar2000 resolves the paths before anything is inserted. process_locations runs a modal
    // progress dialog with its own message loop and the async add expands in the background, so
    // playlists can be reordered, removed or locked in between. The methods that resolve paths
    // look the target up again by its GUID before inserting and report the outcome here.
    enum class PathInsertOutcome {
        Ok,               // inserted, or nothing resolved and no insert was tried
        PlaylistRemoved,  // the target playlist was removed while the paths were resolved
        Refused,          // playlist_insert_items refused the whole batch, as a lock does
    };

    struct AddPathsResult {
        size_t addedCount = 0;
        size_t invalidCount = 0;
        size_t countBefore = 0;
        size_t totalCount = 0;
        PathInsertOutcome outcome = PathInsertOutcome::Ok;
        size_t playlist = 0;  // index of the target when the tracks went in
    };

    /** @brief Resolve paths via incoming_item_filter and append to the playlist. */
    virtual AddPathsResult add_paths(size_t playlist, const nlohmann::json& paths) = 0;

    /** @brief Parse handle specs ({path,subsong} or "path|subsong:N") and append. */
    virtual AddPathsResult add_handles(size_t playlist, const nlohmann::json& handles) = 0;

    // Sequential path add: resolve individually, preserving insertion order.
    struct AddPathsSequentialResult {
        size_t addedCount = 0;
        nlohmann::json order;  // array of insertion positions
        PathInsertOutcome outcome = PathInsertOutcome::Ok;
        size_t playlist = 0;  // index of the target when the tracks went in
    };
    /** @brief Resolve and append paths one by one, preserving insertion order. */
    virtual AddPathsSequentialResult add_paths_sequential(size_t playlist, const nlohmann::json& paths) = 0;

    // The receipt counts accepted paths, the completion counts inserted rows.
    struct AsyncAddPathsInfo {
        size_t validPathCount = 0;
        size_t invalidCount = 0;
    };
    struct AsyncAddOutcome {
        size_t addedCount = 0;
        size_t totalCount = 0;
        // Cancelling a read keeps tracks that were already inserted.
        bool cancelled = false;
        // Set when resolved tracks were not inserted: "targetRemoved" or "locked".
        const char* dropReason = nullptr;

        // playlist:addComplete status: a cancel wins over a drop.
        const char* Status() const {
            if (cancelled) return "cancelled";
            if (dropReason) return addedCount > 0 ? "partial" : "failed";
            return "completed";
        }
    };
    /** @brief Call onAdded after adding direct tracks and reading files and folders, then
        onComplete after expanding playlist files. Cancellation preserves callback order.
        Both callbacks may run inline. Neither runs if no path was accepted. */
    virtual AsyncAddPathsInfo start_add_paths_async(
        size_t playlist, const nlohmann::json& paths,
        const std::string& operationId,
        std::function<void(const AsyncAddPathsInfo&)> onAdded,
        std::function<void(const AsyncAddOutcome&)> onComplete) = 0;

    // Clear playlist and re-add from paths.
    struct ReplaceAllResult {
        size_t clearedCount = 0;
        size_t addedCount = 0;
        size_t invalidCount = 0;
        size_t totalCount = 0;
        PathInsertOutcome outcome = PathInsertOutcome::Ok;
        size_t playlist = 0;  // index of the target when the tracks went in
    };
    /** @brief Clear the playlist and re-add tracks from the given paths, in the given order. */
    virtual ReplaceAllResult replace_all(size_t playlist, const nlohmann::json& paths) = 0;
};
