#pragma once
#include "pch.h"
#include "api/ApiResult.h"
#include "domain/library/LibraryLists.h"
#include <nlohmann/json.hpp>
#include <string>

struct CallerContext;

using json = nlohmann::json;

// Register all library-related APIs with BridgeCore
/** @brief Register the library.* (media library) API handlers. */
void RegisterLibraryApi();

namespace library_lists {
// library.createList 创建的列表。只在主线程访问；文档被取代与宿主析构时按 hostSerial 撤销。
LibraryLists<metadb_handle_list>& Lists();
// 查找调用方文档持有的列表。文档不持有该列表时返回 nullptr，handler 以 ListNotFound() 应答
metadb_handle_list* FindCallerList(const CallerContext& caller, const std::string& listId);
api::Failure ListNotFound();
}  // namespace library_lists

