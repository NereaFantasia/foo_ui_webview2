#pragma once
#include "pch.h"
#include <nlohmann/json.hpp>
#include <algorithm>
#include <cstdint>
#include <exception>
#include <string>
#include <utility>

using json = nlohmann::json;

// ============================================
// Titleformat API Registration
// ============================================

// Register all titleformat-related APIs with BridgeCore
/** @brief Register the titleformat.* API handlers. */
void RegisterTitleformatApi();

namespace api::titleformat {

template <class Params>
bool HasOneBatchSource(const Params& p) {
    return p.paths.has_value() != p.list.has_value();
}

// 先比较再转为 size_t，避免 Win32 上的大偏移量回绕到列表开头
inline size_t ListPageSize(size_t total, std::int64_t offset, std::int64_t limit) {
    if (static_cast<std::uint64_t>(offset) >= total) return 0;
    return std::min(total - static_cast<size_t>(offset), static_cast<size_t>(limit));
}

// 缓存不全时仍可求播放统计。单曲求值失败也要保留这一行的位置
template <class Result, class Info, class Format>
void AppendListRow(Result& out, std::string path, Info* info, Format format) {
    auto& row = out.results.emplace_back();
    row.path = std::move(path);
    ++out.total;
    try {
        const bool available = info && !info->isInfoPartial();
        format(row);
        row.infoAvailable = available;
        row.success = true;
        ++out.successCount;
    } catch (const std::exception& e) {
        row.error = e.what();
        ++out.errorCount;
    } catch (...) {
        row.error = "Title formatting failed";
        ++out.errorCount;
    }
}

}  // namespace api::titleformat
