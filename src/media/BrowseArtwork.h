#pragma once
// 不来自文件的正面封面：metadata.setBrowseInfo 的 artworkUrl。地址存在浏览信息的技术字段里，
// 与其他浏览信息一起保存；图片在读取时下载

namespace media::browse_artwork {

// 浏览信息中存放地址的技术字段名
inline constexpr char kUrlField[] = "webview_artwork_url";

// 为这个路径的曲目设置的地址，没有设置时返回空串。规范化路径时可能访问磁盘，只在工作线程上调用
std::string UrlFor(const std::string& path);

// 下载为这首曲目设置的正面封面。没有设置地址，或者下载失败、响应不是图片时返回空指针。
// 会等待网络，在主线程上调用时直接返回空指针。abort 触发时抛出 exception_aborted
album_art_data::ptr Fetch(const metadb_handle_ptr& track, abort_callback& abort);

}  // namespace media::browse_artwork
