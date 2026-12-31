#pragma once
#include "utils/MediaContainerPath.h"
#include <optional>
#include <string>
#include <string_view>

namespace artwork_internal {

// 只解析曲目本身的便携路径。归档内的曲目必须保留完整的条目路径
template <class NativeResolver>
std::optional<std::string> PrepareReadPath(const std::string& path, NativeResolver&& resolveNative) {
    constexpr std::string_view prefix = "file-relative://";
    if (!media_container_path::StartsWith(path, prefix)) return path;

    std::string native;
    if (!resolveNative(std::string(prefix).append(path, prefix.size()), native)) return std::nullopt;
    return native;
}

} // namespace artwork_internal
