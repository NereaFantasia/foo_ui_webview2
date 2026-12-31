#pragma once

#include "api/MediaReadQueue.h"
#include "domain/PathSecurity.h"
#include "utils/SubsongUtils.h"

#include <functional>
#include <string>
#include <utility>
#include <vector>

namespace api {

// 曲目解析与求值共用快慢两条队列。离线共享不占用封面、歌词或 file.* 的读取队列
inline void RunOnTrackRead(std::function<void()> work, std::vector<std::string>&& paths) {
    static MediaReadQueue queue;
    queue.Add(std::move(work), std::move(paths));
}

// 注册包装层只负责第一次投递，后续异步步骤要自行保证异常时仍有应答
template <class F>
inline void RunOnTrackRead(const DeferredResponder& responder, F work, std::vector<std::string> paths = {}) {
    RunOnTrackRead([responder, work = std::move(work)]() mutable {
        try {
            work();
        } catch (const std::exception& e) {
            responder.SendError(e.what(), ApiErrorCode::INTERNAL_ERROR);
        } catch (...) {
            responder.SendError("Unknown internal error", ApiErrorCode::INTERNAL_ERROR);
        }
    }, std::move(paths));
}

struct ResolvedTrack {
    metadb_handle_ptr track;
    std::string requested;  // 回显使用原始拼写，包括无法解析的子曲目后缀
    bool inLibrary = false;
    bool unreachable = false;
};

namespace track_resolve {

struct Pending {
    size_t index;
    std::string path;
    uint32_t subsong;
};

// 单条路径异常时保留无效句柄，调用方按原下标生成失败行或 missing
inline void Canonicalize(std::vector<Pending>& pending, std::vector<ResolvedTrack>& rows) {
    for (auto& item : pending) {
        try {
            auto& row = rows[item.index];
            row.unreachable = PathSecurity::Instance().IsShareUnreachable(item.path);
            if (!row.unreachable) {
                item.path = SubsongUtils::detail::CanonicalizeWithSdk(item.path.c_str());
            } else if (auto stored = fb2k_paths::StoredPathCandidate(item.path); !stored.empty()) {
                item.path = std::move(stored);
            }
        } catch (...) {
            item.path.clear();
        }
    }
}

inline void CreateHandles(const std::vector<Pending>& pending, std::vector<ResolvedTrack>& rows) {
    auto library = library_manager::get();
    for (const auto& item : pending) {
        if (item.path.empty()) continue;
        auto& row = rows[item.index];
        try {
            row.track = SubsongUtils::detail::HandleCreateWithSdk(item.path.c_str(), item.subsong);
            row.inLibrary = row.track.is_valid() && library->is_item_in_library(row.track);
        } catch (...) {
            row.track.release();
        }
    }
}

}  // namespace track_resolve

// 可从任意线程进入。done 始终在主线程执行，结果与请求路径一一对应
template <class Done>
inline void ResolveTracks(const DeferredResponder& responder, std::vector<std::string> paths, Done done) {
    if (!core_api::is_main_thread()) {
        ContinueOnMainThread(responder, [responder, paths = std::move(paths), done = std::move(done)]() mutable {
            ResolveTracks(responder, std::move(paths), std::move(done));
        });
        return;
    }

    std::vector<ResolvedTrack> rows(paths.size());
    std::vector<track_resolve::Pending> pending;
    std::vector<std::string> misses;
    for (size_t i = 0; i < paths.size(); ++i) {
        auto& row = rows[i];
        row.requested = std::move(paths[i]);
        try {
            auto parts = SubsongUtils::SplitSubsongPath(row.requested);
            row.track = SubsongUtils::FindLibraryTrack(parts.path, parts.subsong);
            row.inLibrary = row.track.is_valid();
            if (!row.inLibrary) {
                misses.push_back(parts.path);
                pending.push_back({i, std::move(parts.path), parts.subsong});
            }
        } catch (...) {
            // 这一路径无法建句柄，其余行仍可解析
        }
    }
    if (pending.empty()) {
        done(std::move(rows));
        return;
    }

    RunOnTrackRead(responder, [responder, rows = std::move(rows), pending = std::move(pending),
                               done = std::move(done)]() mutable {
        track_resolve::Canonicalize(pending, rows);
        ContinueOnMainThread(responder, [rows = std::move(rows), pending = std::move(pending),
                                         done = std::move(done)]() mutable {
            track_resolve::CreateHandles(pending, rows);
            done(std::move(rows));
        });
    }, std::move(misses));
}

// metadb 不接受空句柄，查询时跳过失败行。并发回调必须按原下标写入预分配的记录
inline std::vector<metadb_v2::rec_t> QueryTrackRecords(const metadb_v2::ptr& mdb, std::vector<ResolvedTrack>& rows) {
    metadb_handle_list handles;
    std::vector<size_t> indices;
    indices.reserve(rows.size());
    for (size_t i = 0; i < rows.size(); ++i) {
        if (!rows[i].track.is_valid()) continue;
        handles.add_item(rows[i].track);
        indices.push_back(i);
    }
    std::vector<metadb_v2::rec_t> records(rows.size());
    if (indices.empty()) return records;
    try {
        mdb->queryMultiParallel_(handles, [&](size_t index, const metadb_v2::rec_t& record) {
            if (index < indices.size()) records[indices[index]] = record;
        });
    } catch (...) {
        // 批量查询不报告哪条失败，逐条重查才能隔离异常
        for (const size_t i : indices) {
            try {
                records[i] = mdb->query(rows[i].track->get_location());
            } catch (...) {
                rows[i].track.release();
            }
        }
    }
    return records;
}

}  // namespace api
