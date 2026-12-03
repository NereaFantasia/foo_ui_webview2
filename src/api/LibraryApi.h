#pragma once
#include "pch.h"
#include "domain/library/LibraryLists.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

// Register all library-related APIs with BridgeCore
/** @brief Register the library.* (media library) API handlers. */
void RegisterLibraryApi();

namespace library_lists {
// library.createList 创建的列表。只在主线程访问；宿主导航开始与析构时按 hostSerial 撤销。
LibraryLists<metadb_handle_list>& Lists();
}  // namespace library_lists

