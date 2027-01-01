#include "pch.h"
#include "api/TitleformatApi.h"
#include "api/BridgeCore.h"
#include "api/LibraryApi.h"
#include "api/TrackResolve.h"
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

struct PathEvaluation {
    std::vector<api::ResolvedTrack> rows;
    FieldScript fields;
    titleformat_object::ptr script;
    std::vector<metadb_v2::rec_t> records;
};

// 查库外曲目的缓存也可能等待数据库，后台批量取回后只为需要读文件的路径选择通道
static std::vector<std::string> PathsNeedingInfo(PathEvaluation& request) {
    std::vector<std::string> paths;
    for (size_t i = 0; i < request.rows.size(); ++i) {
        auto& item = request.rows[i];
        if (!item.track.is_valid() || item.unreachable) continue;
        try {
            const auto& info = request.records[i].info;
            if (!info.is_valid() || info->isInfoPartial()) paths.emplace_back(item.track->get_path());
        } catch (...) {
            item.track.release();
        }
    }
    return paths;
}

// 只在工作线程补读缓存缺失或不全的曲目。读取失败时仍可用占位信息求文件名等字段
static bool FormatTrack(const metadb_v2::ptr& mdb, const api::ResolvedTrack& item, metadb_v2::rec_t& record,
                        const titleformat_object::ptr& script, pfc::string_base& out) {
    const bool complete = record.info.is_valid() && !record.info->isInfoPartial();
    if (!complete && !item.unreachable) {
        try {
            // 直接命中媒体库的句柄没有经过后台规范化，读取前仍须核对共享是否可达
            if (!item.inLibrary || !PathSecurity::Instance().IsShareUnreachable(item.track->get_path())) {
                // 批量快照可能已经过期，补读时命中的完整缓存也要替换本行记录
                if (auto info = SubsongUtils::ReadInfoFromFileIfUncached(item.track); info.is_valid()) {
                    record.info = std::move(info);
                }
            }
        } catch (const std::exception&) {
            // 读不到文件时沿用已有的缓存、浏览信息或占位信息
        }
    }
    mdb->formatTitle_v2(item.track, record, nullptr, out, script, nullptr);
    // 不完整的缓存与浏览信息同样来自这首曲目，两者都没有时求值用的是占位信息
    return record.info.is_valid() || record.infoBrowse.is_valid();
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

template <class Row>
static void SetBatchFields(Row& row, const std::vector<std::string>& fieldNames,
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

// 省略 path 时要由播放控制器填充播放时间和流媒体标题等动态字段
static void EvalPlaying(const tf::EvalParams& p, const CallerContext&, const DeferredResponder& responder) {
    try {
        titleformat_object::ptr script;
        if (!static_api_ptr_t<titleformat_compiler>()->compile(script, p.pattern.c_str())) {
            api::Send<tf::EvalResult>(responder, api::Fail("Invalid titleformat pattern", ApiErrorCode::INVALID_PARAMS));
            return;
        }

        auto pc = playback_control::get();
        metadb_handle_ptr playing;
        pfc::string8 formatted;
        if (!pc->get_now_playing(playing) ||
            !pc->playback_format_title(nullptr, formatted, script, nullptr, playback_control::display_level_all)) {
            api::Send<tf::EvalResult>(responder, api::Fail("No track is playing", ApiErrorCode::NO_ACTIVE_ITEM));
            return;
        }
        tf::EvalResult out;
        out.pattern = p.pattern;
        out.path = playing->get_path();
        out.result = formatted.get_ptr();
        out.infoAvailable = true;
        api::Send<tf::EvalResult>(responder, std::move(out));
    } catch (const std::exception& e) {
        api::Send<tf::EvalResult>(responder, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED));
    }
}

template <class Row>
static void FormatPathRow(Row& row, size_t index, const metadb_v2::ptr& mdb, PathEvaluation& request) {
    pfc::string8 formatted;
    const bool available = FormatTrack(mdb, request.rows[index], request.records[index], request.script, formatted);
    if constexpr (requires { row.result; }) {
        row.result = formatted.get_ptr();
    } else {
        SetBatchFields(row, request.fields.names, formatted);
    }
    row.infoAvailable = available;
}

template <class Result>
static api::Result<Result> FormatPaths(PathEvaluation& request) {
    try {
        auto& rows = request.rows;
        auto mdb = metadb_v2::get();
        Result out;
        if constexpr (requires { out.pattern; }) out.pattern = request.fields.pattern;
        if constexpr (requires { out.results; }) {
            out.total = static_cast<std::int64_t>(rows.size());
            out.results.reserve(rows.size());
            for (size_t i = 0; i < rows.size(); ++i) {
                auto& row = out.results.emplace_back();
                row.path = std::move(rows[i].requested);
                try {
                    if (rows[i].track.is_valid()) {
                        FormatPathRow(row, i, mdb, request);
                        row.success = true;
                        ++out.successCount;
                    } else {
                        row.error = "Failed to open file";
                    }
                } catch (const std::exception& e) {
                    row.error = e.what();
                } catch (...) {
                    row.error = "Title formatting failed";
                }
            }
            out.errorCount = out.total - out.successCount;
        } else {
            if (!rows.front().track.is_valid()) {
                return api::Fail("Failed to open file", ApiErrorCode::INVALID_PATH, {{"path", rows.front().requested}});
            }
            out.path = std::move(rows.front().requested);
            FormatPathRow(out, 0, mdb, request);
        }
        return out;
    } catch (const std::exception& e) {
        return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
    } catch (...) {
        return api::Fail("Title formatting failed", ApiErrorCode::OPERATION_FAILED);
    }
}

template <class Result>
static void StartPathFormatting(const DeferredResponder& responder,
                                std::vector<api::ResolvedTrack> rows, FieldScript fields) {
    try {
        titleformat_object::ptr script;
        if constexpr (std::is_same_v<Result, tf::EvalFieldsResult>) {
            // 单曲多字段沿用原有语义，空字段或编译失败只返回路径
            if (!rows.front().track.is_valid()) {
                api::Send<Result>(responder, api::Fail("Failed to open file", ApiErrorCode::INVALID_PATH,
                                                       {{"path", rows.front().requested}}));
                return;
            }
            if (fields.names.empty() || !static_api_ptr_t<titleformat_compiler>()->compile(script, fields.pattern.c_str())) {
                Result out;
                out.path = std::move(rows.front().requested);
                api::Send<Result>(responder, std::move(out));
                return;
            }
        } else if (!static_api_ptr_t<titleformat_compiler>()->compile(script, fields.pattern.c_str())) {
            const char* error = std::is_same_v<Result, tf::EvalFieldsBatchResult> ?
                                "Failed to compile merged pattern" : "Invalid titleformat pattern";
            api::Send<Result>(responder, api::Fail(error, ApiErrorCode::INVALID_PARAMS));
            return;
        }

        PathEvaluation request{std::move(rows), std::move(fields), std::move(script), {}};
        api::RunOnTrackRead(responder, [responder, request = std::move(request)]() mutable {
            request.records = api::QueryTrackRecords(metadb_v2::get(), request.rows);
            auto reads = PathsNeedingInfo(request);
            auto format = [responder, request = std::move(request)]() mutable {
                api::Send(responder, FormatPaths<Result>(request));
            };
            if (reads.empty()) format();
            else api::RunOnTrackRead(responder, std::move(format), std::move(reads));
        });
    } catch (const std::exception& e) {
        api::Send<Result>(responder, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED));
    }
}

template <class Params>
static void EvalPaths(const Params& p, const DeferredResponder& responder) {
    using Result = typename Params::Result;
    std::vector<std::string> paths;
    if constexpr (requires { p.paths; }) {
        if (!tf::HasOneBatchSource(p)) {
            api::Send<Result>(responder, api::Fail("Provide exactly one of paths or list", ApiErrorCode::INVALID_PARAMS));
            return;
        }
        paths = *p.paths;
    } else if constexpr (std::is_same_v<Params, tf::EvalParams>) {
        paths.push_back(*p.path);
    } else {
        paths.push_back(p.path);
    }

    FieldScript fields;
    if constexpr (requires { p.pattern; }) {
        fields.pattern = p.pattern;
    } else {
        if constexpr (std::is_same_v<Params, tf::EvalFieldsBatchParams>) {
            if (p.fields.empty()) {
                api::Send<Result>(responder, Result{});
                return;
            }
        }
        fields = MergeFieldPatterns(p.fields);
    }

    api::ResolveTracks(responder, std::move(paths), [responder, fields = std::move(fields)](std::vector<api::ResolvedTrack> rows) mutable {
        StartPathFormatting<Result>(responder, std::move(rows), std::move(fields));
    });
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
    api::RegisterApiDeferred("titleformat.eval", EvalPlaying, EvalPaths<tf::EvalParams>, api::RunOnTrackRead);
    api::RegisterApiDeferred("titleformat.evalBatch", EvalBatchDeferred<tf::EvalBatchParams>,
                             EvalPaths<tf::EvalBatchParams>, api::RunOnTrackRead);
    api::RegisterApiDeferred("titleformat.evalFields", EvalPaths<tf::EvalFieldsParams>, api::RunOnTrackRead);
    api::RegisterApiDeferred("titleformat.evalFieldsBatch", EvalBatchDeferred<tf::EvalFieldsBatchParams>,
                             EvalPaths<tf::EvalFieldsBatchParams>, api::RunOnTrackRead);
    api::RegisterApi("titleformat.getBuiltinFields", TitleformatGetBuiltinFields);
}
