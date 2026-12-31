// PlaycountApi.cpp - Playcount Statistics API
// Provides access to foo_playcount data (play count, ratings, timestamps)

#include "pch.h"
#include "api/PlaycountApi.h"
#include "api/BridgeCore.h"
#include "api/TypedApi.h"
#include "api/TrackResolve.h"
#include "api/generated/PlaycountSchema.h"
#include "utils/SubsongUtils.h"

namespace {
    using json = nlohmann::json;

    // Helper to split string by delimiter
    std::vector<std::string> SplitString(const std::string& str, const std::string& delimiter) {
        std::vector<std::string> parts;
        size_t start = 0;
        size_t end = str.find(delimiter);

        while (end != std::string::npos) {
            parts.push_back(str.substr(start, end - start));
            start = end + delimiter.length();
            end = str.find(delimiter, start);
        }
        parts.push_back(str.substr(start));

        return parts;
    }

    // Helper to parse integer from string, returns 0 if invalid
    int ParseInt(const std::string& str) {
        if (str.empty() || str == "?") return 0;
        try {
            return std::stoi(str);
        } catch (...) {
            return 0;
        }
    }

    api::playcount::PlaycountRow FormatPlaycount(const metadb_v2::ptr& mdb, const api::ResolvedTrack& item,
                                                const metadb_v2::rec_t& record, const titleformat_object::ptr& script) {
        api::playcount::PlaycountRow row;
        if (!item.track.is_valid()) {
            row.error = "Failed to open file";
            return row;
        }

        pfc::string8 formatted;
        mdb->formatTitle_v2(item.track, record, nullptr, formatted, script, nullptr);
        const auto parts = SplitString(formatted.c_str(), "|||");
        row.success = true;
        row.inLibrary = item.inLibrary;
        row.playCount = parts.empty() ? 0 : ParseInt(parts[0]);
        if (parts.size() >= 2 && !parts[1].empty() && parts[1] != "?") row.firstPlayed = parts[1];
        if (parts.size() >= 3 && !parts[2].empty() && parts[2] != "?") row.lastPlayed = parts[2];
        if (parts.size() >= 4 && !parts[3].empty() && parts[3] != "?") row.added = parts[3];
        if (parts.size() >= 5) {
            const int rating = ParseInt(parts[4]);
            if (rating > 0) row.rating = rating;
        }
        return row;
    }

    template <class Result>
    api::Result<Result> FormatPlaycounts(std::vector<api::ResolvedTrack>& rows, const titleformat_object::ptr& script) {
        try {
            auto mdb = metadb_v2::get();
            const auto records = api::QueryTrackRecords(mdb, rows);
            Result out;
            out.results.reserve(rows.size());
            for (size_t i = 0; i < rows.size(); ++i) {
                auto& row = out.results.emplace_back();
                try {
                    row = FormatPlaycount(mdb, rows[i], records[i], script);
                } catch (const std::exception& e) {
                    row.error = e.what();
                } catch (...) {
                    row.error = "Failed to open file";
                }
                row.path = std::move(rows[i].requested);
            }
            out.count = static_cast<std::int64_t>(out.results.size());
            return out;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    template <class Params>
    void ReadPlaycounts(const Params& p, const DeferredResponder& responder) {
        using Result = typename Params::Result;
        api::ResolveTracks(responder, p.paths, [responder](std::vector<api::ResolvedTrack> rows) {
            try {
                titleformat_object::ptr script;
                static_api_ptr_t<titleformat_compiler>()->compile_safe(script,
                    "%play_count%|||%first_played%|||%last_played%|||%added%|||%rating%");

                // 统计只取数据库记录，不为未缓存的曲目打开文件
                api::RunOnTrackRead(responder, [responder, rows = std::move(rows), script]() mutable {
                    api::Send(responder, FormatPlaycounts<Result>(rows, script));
                });
            } catch (const std::exception& e) {
                api::Send<Result>(responder, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED));
            }
        });
    }

    //==========================================================================
    // playcount.set - Placeholder: foo_playcount has no API to change values
    // Rating can be set via context menu or the rating API we already have.
    //==========================================================================
    api::Result<void> PlaycountSet(const api::playcount::SetParams& /*params*/) {
        return api::Fail("Direct playcount modification not supported. Use rating.set for ratings.",
                         ApiErrorCode::NOT_SUPPORTED);
    }

    //==========================================================================
    // playcount.getStats - Get overall library statistics
    //==========================================================================
    api::Result<api::playcount::GetStatsResult> PlaycountGetStats(const api::playcount::GetStatsParams& /*params*/) {
        try {
            auto libMgr = library_manager::get();
            metadb_handle_list allItems;
            libMgr->get_all_items(allItems);

            // 合并 titleformat 脚本为单次调用，每轨只需一次 format_title
            static titleformat_object::ptr tfMerged;
            if (!tfMerged.is_valid()) {
                static_api_ptr_t<titleformat_compiler>()->compile_safe(tfMerged, "%play_count%|||%rating%");
            }

            int totalTracks = 0;
            int playedTracks = 0;
            int ratedTracks = 0;
            int totalPlayCount = 0;
            int maxPlayCount = 0;
            int ratingSum = 0;

            for (size_t i = 0; i < allItems.get_count(); i++) {
                totalTracks++;

                pfc::string8 formatted;
                allItems[i]->format_title(nullptr, formatted, tfMerged, nullptr);

                // Parse: "play_count|||rating"
                std::vector<std::string> parts = SplitString(formatted.c_str(), "|||");
                int playCount = parts.size() >= 1 ? ParseInt(parts[0]) : 0;

                if (playCount > 0) {
                    playedTracks++;
                    totalPlayCount += playCount;
                    if (playCount > maxPlayCount) {
                        maxPlayCount = playCount;
                    }
                }

                int rating = parts.size() >= 2 ? ParseInt(parts[1]) : 0;

                if (rating > 0) {
                    ratedTracks++;
                    ratingSum += rating;
                }
            }

            api::playcount::GetStatsResult out;
            out.totalTracks = totalTracks;
            out.playedTracks = playedTracks;
            out.unplayedTracks = totalTracks - playedTracks;
            out.ratedTracks = ratedTracks;
            out.totalPlayCount = totalPlayCount;
            out.maxPlayCount = maxPlayCount;
            out.averagePlayCount = playedTracks > 0 ? (double)totalPlayCount / playedTracks : 0.0;
            out.averageRating = ratedTracks > 0 ? (double)ratingSum / ratedTracks : 0.0;
            return out;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

} // namespace

// Parameters, results and path security levels come from src/api/schema/playcount.ts through the generated types.
void RegisterPlaycountApi() {
    api::RegisterApiDeferred("playcount.get", ReadPlaycounts<api::playcount::GetParams>, api::RunOnTrackRead);
    api::RegisterApiDeferred("playcount.getBatch", ReadPlaycounts<api::playcount::GetBatchParams>, api::RunOnTrackRead);
    api::RegisterApi("playcount.set", PlaycountSet);
    api::RegisterApi("playcount.getStats", PlaycountGetStats);

    console::print("[WebView2 UI] Playcount API registered (4 APIs)");
}
