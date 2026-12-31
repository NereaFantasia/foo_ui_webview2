/**
 * CanonicalHandle.h - 媒体库路径候选与未命中时的规范化规则
 *
 * metadb::handle_create 按传入的路径和子曲目序号确定身份。候选命中媒体库时，
 * 该身份就是媒体库持有的身份。未命中时仍须规范化，以免同一文件产生不同的身份
 */
#pragma once
#include <cstdint>
#include <string>
#include <string_view>

namespace fb2k_paths {

    // 输入已拆掉子曲目后缀。便携版的相对路径由核心决定，不能从盘符路径推算
    inline std::string StoredPathCandidate(std::string_view path) {
        if (path.find("://") != std::string_view::npos) return std::string(path);

        const bool drive = path.size() >= 3 && path[1] == ':' && path[2] == '\\' &&
                           ((path[0] >= 'A' && path[0] <= 'Z') || (path[0] >= 'a' && path[0] <= 'z'));
        if (!drive) {
            if (!path.starts_with(R"(\\)") || path.starts_with(R"(\\?\)") || path.starts_with(R"(\\.\)")) return {};
            const auto sep = path.find('\\', 2);
            if (sep == std::string_view::npos || sep == 2 || sep + 1 >= path.size() || path[sep + 1] == '\\') return {};
        }
        return std::string("file://").append(path);
    }

    // canonicalize: (const char* path) -> std::string
    // handleCreate: (const char* canonicalPath, uint32_t subsong) -> R
    // 规范化结果原样、subsong 原样交给 handleCreate；返回 handleCreate 的返回值。
    // 交给 handleCreate 的规范化结果同时写进 canonicalOut，供调用方在直读回退、
    // 错误详情里用同一个拼写，不必再规范化一次。
    template <typename Canonicalize, typename HandleCreate>
    auto CreateCanonicalHandleWith(const char* path, uint32_t subsong,
                                   Canonicalize&& canonicalize,
                                   HandleCreate&& handleCreate,
                                   std::string& canonicalOut) {
        canonicalOut = canonicalize(path);
        return handleCreate(canonicalOut.c_str(), subsong);
    }

    template <typename Canonicalize, typename HandleCreate>
    auto CreateCanonicalHandleWith(const char* path, uint32_t subsong,
                                   Canonicalize&& canonicalize,
                                   HandleCreate&& handleCreate) {
        std::string canonicalPath;
        return CreateCanonicalHandleWith(path, subsong, canonicalize, handleCreate, canonicalPath);
    }

} // namespace fb2k_paths
