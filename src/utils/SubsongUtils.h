/**
 * SubsongUtils.h - Shared subsong path parsing utility
 *
 * Extracted from PlaybackApi/AudioApi/LyricsApi to eliminate code duplication.
 * Format: "path/to/file.flac|subsong:N" -> { filePath, subsongIndex (0-based) }
 * The splitting and joining rules themselves live in the SDK-free
 * utils/SubsongPath.h; this header adds the parts that need the SDK.
 */
#pragma once
#include <string>
#include <utility>
#include <foobar2000/SDK/foobar2000.h>
#include "utils/CanonicalHandle.h"
#include "utils/SubsongPath.h"

namespace SubsongUtils {

    namespace detail {
        // CreateCanonicalHandle 与 CreateTrackHandle 注入的两个 SDK 调用。
        inline std::string CanonicalizeWithSdk(const char* in) {
            pfc::string8 out;
            filesystem::g_get_canonical_path(in, out);
            return std::string(out.get_ptr() ? out.get_ptr() : "");
        }

        inline metadb_handle_ptr HandleCreateWithSdk(const char* canonical, t_uint32 subsong) {
            return metadb::get()->handle_create(canonical, subsong);
        }
    } // namespace detail

    // 只有主线程能查媒体库。候选命中时就是库中已有的身份，无需访问文件系统确认拼写
    inline metadb_handle_ptr FindLibraryTrack(std::string_view path, t_uint32 subsong,
                                              std::string* canonicalPath = nullptr) {
        if (!core_api::is_main_thread()) return {};
        auto candidate = fb2k_paths::StoredPathCandidate(path);
        if (candidate.empty()) return {};
        auto track = detail::HandleCreateWithSdk(candidate.c_str(), subsong);
        if (!track.is_valid() || !library_manager::get()->is_item_in_library(track)) return {};
        if (canonicalPath) *canonicalPath = std::move(candidate);
        return track;
    }

    // path 必须已拆掉 "|subsong:N"，否则规范化会把后缀当作文件名的一部分
    // 未命中媒体库时由 SDK 规范化，canonicalPath 始终返回建句柄时使用的路径
    inline metadb_handle_ptr CreateCanonicalHandle(const char* path, t_uint32 subsong,
                                                   std::string& canonicalPath) {
        if (auto track = FindLibraryTrack(path, subsong, &canonicalPath); track.is_valid()) return track;
        return fb2k_paths::CreateCanonicalHandleWith(
            path, subsong, detail::CanonicalizeWithSdk, detail::HandleCreateWithSdk, canonicalPath);
    }

    inline metadb_handle_ptr CreateCanonicalHandle(const char* path, t_uint32 subsong) {
        std::string canonicalPath;
        return CreateCanonicalHandle(path, subsong, canonicalPath);
    }

    inline metadb_handle_ptr CreateCanonicalHandle(const std::string& path, t_uint32 subsong) {
        return CreateCanonicalHandle(path.c_str(), subsong);
    }

    // 按调用方路径建出的 handle 取信息时，缓存缺失或不全就得读文件：get_info_ref() 只给
    // 缓存，而且 SDK 注明它总是返回非空，fb2k 没载入过的文件（不在任何播放列表或媒体库里）
    // 拿到的是空的占位信息，带标签也读不出来。
    // 本函数只在需要读文件时读：在调用线程上同步读盘并返回读到的信息，读不了抛出 SDK 异常。
    // 首次批量查库后缓存可能刚好补全，须把这次命中的快照还给调用方
    // 远程或未识别的路径不补读，不能把无参 get_info_ref 返回的占位信息算作命中
    inline metadb_info_container::ptr ReadInfoFromFileIfUncached(const metadb_handle_ptr& handle) {
        metadb_info_container::ptr cached;
        if (handle->get_info_ref(cached) && !cached->isInfoPartial()) return cached;
        if (filesystem::g_is_remote_or_unrecognized(handle->get_path())) return nullptr;
        return handle->get_full_info_ref(fb2k::noAbort);
    }

    // 读文件的时机同上；不读时给缓存，远程路径的缓存可能不全甚至是占位信息。
    inline metadb_info_container::ptr GetInfoOrReadFile(const metadb_handle_ptr& handle) {
        if (auto info = ReadInfoFromFileIfUncached(handle); info.is_valid()) return info;
        return handle->get_info_ref();
    }

    // 宿主里拆 "|subsong:N" 的入口，规则见 fb2k_paths::SplitSubsongPath。标记之后
    // 读不出序号（如 "|subsong:abc"）时序号按 0，并在控制台记一行原因；路径本身
    // 不进日志。需要知道有没有后缀的调用方用这个，只要路径与序号的用 ParseSubsongPath。
    inline void LogUnreadableSuffix(const fb2k_paths::SubsongPath& parts) {
        if (parts.hasSuffix && !parts.suffixValid) {
            FB2K_console_formatter() << "foo_ui_webview2: invalid subsong suffix in path";
        }
    }

    inline fb2k_paths::SubsongPath SplitSubsongPath(const std::string& path) {
        fb2k_paths::SubsongPath parts = fb2k_paths::SplitSubsongPath(path);
        LogUnreadableSuffix(parts);
        return parts;
    }

    inline std::pair<std::string, t_uint32> ParseSubsongPath(const std::string& path) {
        fb2k_paths::SubsongPath parts = SplitSubsongPath(path);
        return { std::move(parts.path), parts.subsong };
    }

    // 子曲目序号参与库内身份匹配，须在查库前拆出
    inline metadb_handle_ptr CreateTrackHandle(const std::string& trackPath) {
        const auto parts = SplitSubsongPath(trackPath);
        return CreateCanonicalHandle(parts.path, parts.subsong);
    }

    using fb2k_paths::TryMakeNativeMediaPath;


    // Same contract as TryMakeNativeMediaPath, plus the one form that only
    // foobar2000 itself can interpret: "file-relative://". A portable install
    // emits it for media sitting on the same volume as the program, and the base
    // directory it is relative to is fb2k's, not something a string rule can know.
    //
    // The pure-string rules run first, so native and "file://" inputs never reach
    // the SDK. Other protocols stay rejected on purpose: archive:// and unpack://
    // resolve to the container file, not to the track, so a sidecar placed beside
    // the resolved path would belong to the wrong file.
    //
    // 后台校验也可解析便携路径。这里只把核心认领的 file-relative:// 交给
    // g_get_native_path，其他协议不转交第三方文件系统
    inline bool TryResolveNativeMediaPath(const std::string& in, std::string& out) {
        if (TryMakeNativeMediaPath(in, out)) return true;

        out.clear();
        if (in.rfind("file-relative://", 0) != 0) return false;

        const std::string base = ParseSubsongPath(in).first;
        const std::string suffix = in.substr(base.size());

        pfc::string8 resolved;
        try {
            if (!filesystem::g_get_native_path(base.c_str(), resolved)) return false;
        } catch (...) {
            return false;
        }

        const std::string resolvedStr = resolved.get_ptr() ? resolved.get_ptr() : "";
        if (resolvedStr.empty()) return false;

        // Put the resolved value through the same shape check, so an unexpected
        // result cannot slip through as a filesystem path.
        std::string checked;
        if (!TryMakeNativeMediaPath(resolvedStr, checked)) return false;

        out = checked + suffix;
        return true;
    }


    // Generate per-track sidecar path from audio path with optional |subsong:N suffix.
    // - subsong == 0: no numeric suffix (backward compatible with single-track files)
    // - subsong >= 1: append .NN before ext (NN = subsong+1, zero-padded min 2 digits)
    // audioPath: raw path, may contain "|subsong:N"
    // ext: target extension with leading '.' (e.g. L".lrc", L".txt")
    inline std::wstring MakeSidecarPath(const std::string& audioPath, const std::wstring& ext) {
        auto [filePath, subsong] = ParseSubsongPath(audioPath);

        // UTF-8 to wide conversion (MultiByteToWideChar via pch.h <windows.h>)
        std::wstring widePath;
        if (!filePath.empty()) {
            int len = MultiByteToWideChar(CP_UTF8, 0, filePath.c_str(),
                                          static_cast<int>(filePath.size()), nullptr, 0);
            if (len > 0) {
                widePath.resize(len);
                MultiByteToWideChar(CP_UTF8, 0, filePath.c_str(),
                                    static_cast<int>(filePath.size()), widePath.data(), len);
            }
        }

        std::filesystem::path p(widePath);

        if (subsong > 0) {
            int trackNum = static_cast<int>(subsong) + 1;
            wchar_t suffix[16];
            if (trackNum < 100)
                swprintf_s(suffix, L".%02d", trackNum);
            else
                swprintf_s(suffix, L".%d", trackNum);
            std::wstring newFilename = p.stem().wstring() + suffix + std::wstring(ext);
            p = p.parent_path() / newFilename;
        } else {
            p.replace_extension(ext);
        }

        return p.wstring();
    }

} // namespace SubsongUtils
