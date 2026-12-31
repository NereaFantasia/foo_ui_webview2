#include "pch.h"
#include "api/TitleformatApi.h"
#include "api/BridgeCore.h"
#include "api/LibraryApi.h"
#include "api/TypedApi.h"
#include "api/ErrorEnvelope.h"
#include "api/generated/TitleformatSchema.h"
#include "utils/SubsongUtils.h"
#include <algorithm>
#include <map>
#include <type_traits>

namespace tf = api::titleformat;

// ============================================
// Helper Functions
// ============================================

// Unique separator for merging multiple titleformat fields.
// Uses a sequence extremely unlikely to appear in real metadata.
static constexpr const char* kFieldSeparator = "\x01\x1F\x01";

struct FieldScript {
    std::vector<std::string> names;
    std::string pattern;
};

static FieldScript MergeFieldPatterns(const std::map<std::string, std::string>& fields) {
    FieldScript script;
    script.names.reserve(fields.size());
    for (const auto& [name, pattern] : fields) {
        // 空表达式也占一个字段，首项为空时仍需保留下一个分隔符
        if (!script.names.empty()) script.pattern += kFieldSeparator;
        script.pattern += pattern;
        script.names.push_back(name);
    }
    return script;
}

// Render one track. metadb_handle::format_title reads only foobar2000's cache, where a local
// file foobar2000 has not loaded (in no playlist or library) has a placeholder file_info, so
// such files are rendered from the info read out of the file instead. Returns false when the
// output still came from a placeholder file_info: a remote path with nothing cached, or a file
// that cannot be read. Tag-derived text is untrustworthy then. The file is read for the
// handle's own subsong (metadb_handle::get_full_info_ref), so the handle must carry it.
static bool FormatTrack(const metadb_handle_ptr& track, const titleformat_object::ptr& script,
                        pfc::string_base& out) {
    try {
        if (auto fromFile = SubsongUtils::ReadInfoFromFileIfUncached(track); fromFile.is_valid()) {
            track->format_title_from_external_info(fromFile->info(), nullptr, out, script, nullptr);
            return true;
        }
    } catch (const std::exception&) {
        // An unreadable file is rendered from the placeholder below and reported as false.
    }
    return track->format_title(nullptr, out, script, nullptr);
}

// Evaluate a single titleformat pattern for a track. outInfoAvailable (optional) receives
// FormatTrack's result; it is also false when the track or script is invalid, so it is always
// written before the function returns.
static std::string EvalPattern(const metadb_handle_ptr& track, const titleformat_object::ptr& script,
                               bool* outInfoAvailable = nullptr) {
    if (outInfoAvailable) *outInfoAvailable = false;
    if (!track.is_valid() || !script.is_valid()) return "";

    pfc::string8 result;
    const bool infoAvailable = FormatTrack(track, script, result);
    if (outInfoAvailable) *outInfoAvailable = infoAvailable;
    return result.get_ptr();
}

// Create metadb_handle from a track path; a "|subsong:N" suffix selects the subsong, so a CUE
// track is evaluated as itself rather than as the first track of its sheet.
static metadb_handle_ptr GetHandleFromPath(const std::string& path) {
    if (path.empty()) return nullptr;
    return SubsongUtils::CreateTrackHandle(path);
}

// Split string by delimiter
static std::vector<std::string> SplitString(const std::string& str, const std::string& delimiter) {
    std::vector<std::string> result;
    size_t start = 0;
    size_t end = str.find(delimiter);
    
    while (end != std::string::npos) {
        result.push_back(str.substr(start, end - start));
        start = end + delimiter.length();
        end = str.find(delimiter, start);
    }
    result.push_back(str.substr(start));
    
    return result;
}

static void SetBatchFields(tf::EvalFieldsBatchRow& row, const std::vector<std::string>& fieldNames,
                           const pfc::string8& formatted) {
    // 与 evalFields 相同，同名的具名字段优先于调用方字段
    const auto parts = SplitString(formatted.c_str(), kFieldSeparator);
    for (size_t i = 0; i < fieldNames.size(); ++i) {
        row.additional[fieldNames[i]] = (i < parts.size()) ? parts[i] : "";
    }
}

// ============================================
// API Implementations
// ============================================

//==========================================================================
// titleformat.eval - Evaluate a single pattern for a single file
// Params and result are declared in src/api/schema/titleformat.ts; the
// generated parser has already rejected an empty path and a missing or empty
// pattern. Without a path the playing track is evaluated.
//==========================================================================
api::Result<api::titleformat::EvalResult> TitleformatEval(const api::titleformat::EvalParams& p) {
    const std::string& pattern = p.pattern;

    try {
        // Compile pattern
        static_api_ptr_t<titleformat_compiler> compiler;
        titleformat_object::ptr script;

        if (!compiler->compile(script, pattern.c_str())) {
            return api::Fail("Invalid titleformat pattern", ApiErrorCode::INVALID_PARAMS);
        }

        api::titleformat::EvalResult out;
        out.pattern = pattern;

        if (!p.path) {
            // The playback formatter also fills the dynamic fields that path-based
            // evaluation leaves empty: %playback_time%, %isplaying%, stream titles.
            auto pc = playback_control::get();
            metadb_handle_ptr playing;
            pfc::string8 formatted;
            if (!pc->get_now_playing(playing) ||
                !pc->playback_format_title(nullptr, formatted, script, nullptr,
                                           playback_control::display_level_all)) {
                return api::Fail("No track is playing", ApiErrorCode::NO_ACTIVE_ITEM);
            }
            out.path = playing->get_path();
            out.result = formatted.get_ptr();
            out.infoAvailable = true;
            return out;
        }
        const std::string& path = *p.path;

        // Get track handle
        metadb_handle_ptr handle = GetHandleFromPath(path);
        if (!handle.is_valid()) {
            return api::Fail("Failed to open file", ApiErrorCode::INVALID_PATH, {{"path", path}});
        }

        out.path = path;
        out.result = EvalPattern(handle, script, &out.infoAvailable);
        return out;
    } catch (const std::exception& e) {
        return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
    }
}

//==========================================================================
// titleformat.evalBatch - Evaluate a single pattern for multiple files
// Params and result are declared in src/api/schema/titleformat.ts.
//==========================================================================
static api::Result<tf::EvalBatchResult> EvalPaths(const tf::EvalBatchParams& p) {
    const std::string& pattern = p.pattern;

    try {
        // Compile pattern once (reuse for all files)
        static_api_ptr_t<titleformat_compiler> compiler;
        titleformat_object::ptr script;

        if (!compiler->compile(script, pattern.c_str())) {
            return api::Fail("Invalid titleformat pattern", ApiErrorCode::INVALID_PARAMS);
        }

        const auto& paths = *p.paths;
        api::titleformat::EvalBatchResult out;
        out.pattern = pattern;
        out.total = static_cast<std::int64_t>(paths.size());

        for (const std::string& path : paths) {
            // Not GetHandleFromPath: batch rows do not reject an empty path.
            metadb_handle_ptr handle = SubsongUtils::CreateTrackHandle(path);

            api::titleformat::EvalBatchRow row;
            row.path = path;
            if (!handle.is_valid()) {
                row.error = "Failed to open file";
                out.results.push_back(std::move(row));
                out.errorCount++;
                continue;
            }

            bool infoAvailable = false;
            row.success = true;
            row.result = EvalPattern(handle, script, &infoAvailable);
            row.infoAvailable = infoAvailable;
            out.results.push_back(std::move(row));
            out.successCount++;
        }

        return out;
    } catch (const std::exception& e) {
        return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
    }
}

//==========================================================================
// titleformat.evalFields - Evaluate multiple fields for a single file
// Params and result are declared in src/api/schema/titleformat.ts.
//   All fields are merged into one script, so the single infoAvailable flag
//   cannot separate "%bitrate% is untrustworthy" from "%rating% is fine".
//   It is omitted when no format_title call happened (empty fields or a
//   merged-pattern compile failure).
//==========================================================================
api::Result<api::titleformat::EvalFieldsResult> TitleformatEvalFields(const api::titleformat::EvalFieldsParams& p) {
    const std::string& path = p.path;

    try {
        // Get track handle
        metadb_handle_ptr handle = GetHandleFromPath(path);
        if (!handle.is_valid()) {
            return api::Fail("Failed to open file", ApiErrorCode::INVALID_PATH, {{"path", path}});
        }

        static_api_ptr_t<titleformat_compiler> compiler;

        const auto [fieldNames, mergedPattern] = MergeFieldPatterns(p.fields);

        api::titleformat::EvalFieldsResult out;
        out.path = path;

        if (!fieldNames.empty()) {
            titleformat_object::ptr mergedScript;
            if (compiler->compile(mergedScript, mergedPattern.c_str())) {
                pfc::string8 formatted;
                out.infoAvailable = FormatTrack(handle, mergedScript, formatted);
                // 字段值进 additional：调用方取名 path / infoAvailable 的字段被同名的具名字段覆盖，
                // 取名 success 的被信封覆盖（生成的 ToJson 先写额外键）
                std::vector<std::string> parts = SplitString(formatted.c_str(), kFieldSeparator);
                for (size_t i = 0; i < fieldNames.size(); i++) {
                    out.additional[fieldNames[i]] = (i < parts.size()) ? parts[i] : "";
                }
            }
        }

        return out;
    } catch (const std::exception& e) {
        return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
    }
}

//==========================================================================
// titleformat.evalFieldsBatch - Evaluate multiple fields for multiple files
// Params and result are declared in src/api/schema/titleformat.ts. Each
// row's infoAvailable has the same merged-script limitation as evalFields.
//==========================================================================
static api::Result<tf::EvalFieldsBatchResult> EvalPaths(const tf::EvalFieldsBatchParams& p) {
    try {
        const auto& paths = *p.paths;
        static_api_ptr_t<titleformat_compiler> compiler;

        const auto [fieldNames, mergedPattern] = MergeFieldPatterns(p.fields);

        api::titleformat::EvalFieldsBatchResult out;
        if (fieldNames.empty()) {
            return out;
        }

        // 编译合并后的脚本（只编译一次）
        titleformat_object::ptr mergedScript;
        if (!compiler->compile(mergedScript, mergedPattern.c_str())) {
            return api::Fail("Failed to compile merged pattern", ApiErrorCode::INVALID_PARAMS);
        }

        out.total = static_cast<std::int64_t>(paths.size());

        for (const std::string& path : paths) {
            metadb_handle_ptr handle = SubsongUtils::CreateTrackHandle(path);

            api::titleformat::EvalFieldsBatchRow row;
            row.path = path;
            if (!handle.is_valid()) {
                row.error = "Failed to open file";
                out.results.push_back(std::move(row));
                out.errorCount++;
                continue;
            }

            // 单次 format_title 调用获取所有字段
            pfc::string8 formatted;
            row.success = true;
            row.infoAvailable = FormatTrack(handle, mergedScript, formatted);

            SetBatchFields(row, fieldNames, formatted);

            out.results.push_back(std::move(row));
            out.successCount++;
        }

        return out;
    } catch (const std::exception& e) {
        return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
    }
}

template <class Result>
static void EvalListPage(const metadb_handle_list& tracks, const titleformat_object::ptr& script,
                         const std::vector<std::string>& names, Result& out) {
    const size_t count = tracks.get_count();
    auto mdb = metadb_v2::get();
    // 回调可能并发且乱序，按原下标填入预分配的记录
    std::vector<metadb_v2::rec_t> records(count);
    mdb->queryMultiParallel_(tracks, [&records](size_t idx, const metadb_v2::rec_t& rec) {
        if (idx < records.size()) records[idx] = rec;
    });

    out.results.reserve(count);
    for (size_t i = 0; i < count; ++i) {
        const auto& track = tracks[i];
        const auto& rec = records[i];
        auto path = fb2k_paths::JoinSubsongPath(track->get_path(), track->get_subsong_index());
        tf::AppendListRow(out, std::move(path), rec.info.get_ptr(), [&](auto& row) {
            pfc::string8 formatted;
            mdb->formatTitle_v2(track, rec, nullptr, formatted, script, nullptr);
            if constexpr (std::is_same_v<Result, tf::EvalBatchResult>) {
                row.result = formatted.get_ptr();
            } else {
                SetBatchFields(row, names, formatted);
            }
        });
    }
}

template <class Params>
static void EvalBatchDeferred(const Params& p, const CallerContext& caller, const DeferredResponder& responder) {
    using Result = typename Params::Result;
    constexpr bool singlePattern = std::is_same_v<Params, tf::EvalBatchParams>;
    if (!tf::HasOneBatchSource(p)) {
        api::Send<Result>(responder, api::Fail("Provide exactly one of paths or list", ApiErrorCode::INVALID_PARAMS));
        return;
    }
    if (!p.list) {
        responder.SendJson(EvalPaths(p).ToJson());
        return;
    }

    const auto& page = *p.list;
    const auto* list = library_lists::FindCallerList(caller, page.listId);
    if (!list) {
        api::Send<Result>(responder, library_lists::ListNotFound());
        return;
    }

    try {
        size_t count = tf::ListPageSize(list->get_count(), page.offset, page.limit);
        Result out;
        if constexpr (singlePattern) {
            out.pattern = p.pattern;
        } else if (p.fields.empty()) {
            count = 0;
        }
        if (count == 0) {
            api::Send<Result>(responder, std::move(out));
            return;
        }

        // 页面可在求值期间释放列表或导航，工作线程只持有本页的句柄
        metadb_handle_list tracks;
        tracks.add_items_fromptr(list->get_ptr() + static_cast<size_t>(page.offset), count);
        FieldScript fields;
        if constexpr (singlePattern) {
            fields.pattern = p.pattern;
        } else {
            fields = MergeFieldPatterns(p.fields);
        }
        titleformat_object::ptr script;
        if (!static_api_ptr_t<titleformat_compiler>()->compile(script, fields.pattern.c_str())) {
            const char* error = singlePattern ? "Invalid titleformat pattern" : "Failed to compile merged pattern";
            api::Send<Result>(responder, api::Fail(error, ApiErrorCode::INVALID_PARAMS));
            return;
        }

        fb2k::inCpuWorkerThread([tracks = std::move(tracks), script, names = std::move(fields.names),
                                 out = std::move(out), responder]() mutable {
            try {
                EvalListPage(tracks, script, names, out);
                api::Send<Result>(responder, std::move(out));
            } catch (const std::exception& e) {
                api::Send<Result>(responder, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED));
            } catch (...) {
                api::Send<Result>(responder, api::Fail("Reading the list failed", ApiErrorCode::OPERATION_FAILED));
            }
        });
    } catch (const std::exception& e) {
        api::Send<Result>(responder, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED));
    }
}

//==========================================================================
// titleformat.getBuiltinFields - Get list of common titleformat fields
// Returns built-in field reference for frontend use
//==========================================================================
api::Result<api::titleformat::GetBuiltinFieldsResult> TitleformatGetBuiltinFields(
    const api::titleformat::GetBuiltinFieldsParams& /*params*/) {
    api::titleformat::GetBuiltinFieldsResult out;
    out.fields = {
        // === Standard Tags ===
        {"artist", "%artist%"},
        {"album", "%album%"},
        {"title", "%title%"},
        {"albumArtist", "%album artist%"},
        {"genre", "%genre%"},
        {"date", "%date%"},
        {"year", "$year(%date%)"},
        {"trackNumber", "%tracknumber%"},
        {"discNumber", "%discnumber%"},
        {"composer", "%composer%"},
        {"performer", "%performer%"},
        {"comment", "%comment%"},
        
        // === Technical Info ===
        {"codec", "%codec%"},
        {"bitrate", "%bitrate%"},
        {"sampleRate", "%samplerate%"},
        {"channels", "%channels%"},
        {"bitDepth", "%bitspersample%"},
        {"duration", "%length%"},
        {"durationSeconds", "%length_seconds%"},
        
        // === File Info ===
        {"filename", "%filename%"},
        {"filenameExt", "%filename_ext%"},
        {"path", "%path%"},
        {"directoryPath", "%directory_path%"},
        {"fileSize", "%filesize%"},
        {"fileModified", "%file_modified%"},
        {"fileCreated", "%file_created%"},
        
        // === Playback (dynamic) ===
        {"isPlaying", "%isplaying%"},
        {"isPaused", "%ispaused%"},
        {"playbackTime", "%playback_time%"},
        
        // === foo_playcount (requires plugin) ===
        {"playCount", "%play_count%"},
        {"rating", "%rating%"},
        {"firstPlayed", "%first_played%"},
        {"lastPlayed", "%last_played%"},
        {"added", "%added%"},
        
        // === Useful Patterns ===
        {"artistOrAlbumArtist", "$if(%artist%,%artist%,%album artist%)"},
        {"displayTitle", "$if(%title%,%title%,%filename%)"},
        {"trackDisplay", "$if(%tracknumber%,$num(%tracknumber%,2). ,)%title%"}
    };
    return out;
}

// ============================================
// API Registration
// ============================================

// Path security levels come from the schema (x-security) through the generated types.
void RegisterTitleformatApi() {
    api::RegisterApi("titleformat.eval", TitleformatEval);
    api::RegisterApiDeferred("titleformat.evalBatch", EvalBatchDeferred<tf::EvalBatchParams>);
    api::RegisterApi("titleformat.evalFields", TitleformatEvalFields);
    api::RegisterApiDeferred("titleformat.evalFieldsBatch", EvalBatchDeferred<tf::EvalFieldsBatchParams>);
    api::RegisterApi("titleformat.getBuiltinFields", TitleformatGetBuiltinFields);
}
