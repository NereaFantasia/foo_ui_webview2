#pragma once

// 引导页安装主题的纯逻辑：错误码、来源分类、命名、定位主题根、重名后缀。
// 只依赖标准库，单元测试直接包含

#include <algorithm>
#include <cwctype>
#include <filesystem>
#include <optional>
#include <string>
#include <system_error>

namespace template_install {

namespace fs = std::filesystem;

enum class InstallError {
    MultipleItems,
    UnsupportedItem,
    SourceProject,
    NoIndexHtml,
    ReparsePoint,
    PathEscape,
    ArchiveToolMissing,
    ExtractFailed,
    ExtractTimeout,
    IoFailed,
    ActivateFailed,
};

// 页面按错误码选择本地化文案
inline const char* CodeOf(InstallError error) {
    switch (error) {
        case InstallError::MultipleItems: return "MULTIPLE_ITEMS";
        case InstallError::UnsupportedItem: return "UNSUPPORTED_ITEM";
        case InstallError::SourceProject: return "SOURCE_PROJECT";
        case InstallError::NoIndexHtml: return "NO_INDEX_HTML";
        case InstallError::ReparsePoint: return "REPARSE_POINT";
        case InstallError::PathEscape: return "PATH_ESCAPE";
        case InstallError::ArchiveToolMissing: return "ARCHIVE_TOOL_MISSING";
        case InstallError::ExtractFailed: return "EXTRACT_FAILED";
        case InstallError::ExtractTimeout: return "EXTRACT_TIMEOUT";
        case InstallError::IoFailed: return "IO_FAILED";
        case InstallError::ActivateFailed: return "ACTIVATE_FAILED";
    }
    return "IO_FAILED";
}

enum class SourceKind { Folder, Zip };

// 文件夹，或扩展名为 .zip（不区分大小写）的常规文件；其余为空
inline std::optional<SourceKind> ClassifySource(const fs::path& source) {
    std::error_code ec;
    if (fs::is_directory(source, ec)) return SourceKind::Folder;
    if (!fs::is_regular_file(source, ec)) return std::nullopt;
    std::wstring ext = source.extension().wstring();
    std::transform(ext.begin(), ext.end(), ext.begin(), [](wchar_t c) { return static_cast<wchar_t>(std::towlower(c)); });
    if (ext == L".zip") return SourceKind::Zip;
    return std::nullopt;
}

// 文件夹取目录名，.zip 取去掉扩展名的文件名。路径以分隔符结尾时取上一级的名称
inline std::wstring BaseNameOf(const fs::path& source, SourceKind kind) {
    const fs::path path = source.has_filename() ? source : source.parent_path();
    return kind == SourceKind::Zip ? path.stem().wstring() : path.filename().wstring();
}

constexpr size_t kMaxNameLength = 48;

// 得到满足模板名规则（字母、数字、- 与 _）的名称：其余字符换成 -，合并连续的 -，
// 去掉首尾的 -，超过 48 个字符时截断。结果为空时取 theme
inline std::string SanitizeName(const std::wstring& base) {
    std::string out;
    for (const wchar_t c : base) {
        const bool keep = (c >= L'a' && c <= L'z') || (c >= L'A' && c <= L'Z') || (c >= L'0' && c <= L'9') ||
                          c == L'_' || c == L'-';
        const char next = keep ? static_cast<char>(c) : '-';
        if (next == '-' && (out.empty() || out.back() == '-')) continue;
        out.push_back(next);
    }
    if (out.size() > kMaxNameLength) out.resize(kMaxNameLength);
    while (!out.empty() && out.back() == '-') out.pop_back();
    return out.empty() ? "theme" : out;
}

// 与首选项“应用”同一判据：index.html 是大小大于 0 的常规文件
inline bool HasIndexHtml(const fs::path& dir) {
    std::error_code ec;
    const fs::path index = dir / L"index.html";
    if (!fs::is_regular_file(index, ec)) return false;
    const auto size = fs::file_size(index, ec);
    return !ec && size > 0;
}

// 主题根：content 自身含 index.html，或 content 下只有一个条目、它是含 index.html 的目录
inline std::optional<fs::path> LocateThemeRoot(const fs::path& content) {
    if (HasIndexHtml(content)) return content;
    std::error_code ec;
    fs::directory_iterator it(content, ec);
    if (ec || it == fs::directory_iterator()) return std::nullopt;
    const fs::directory_entry only = *it;
    it.increment(ec);
    if (ec || it != fs::directory_iterator()) return std::nullopt;
    if (!only.is_directory(ec) || !HasIndexHtml(only.path())) return std::nullopt;
    return only.path();
}

// 依次尝试 name、name-2 … name-99，返回 baseDir 下还不存在的第一个；全部占用时为空。
// 文件系统不区分大小写，大小写不同的同名目录也算占用
inline std::optional<std::string> UniqueName(const fs::path& baseDir, const std::string& name) {
    for (int i = 1; i <= 99; ++i) {
        const std::string candidate = i == 1 ? name : name + "-" + std::to_string(i);
        std::error_code ec;
        if (!fs::exists(baseDir / candidate, ec) && !ec) return candidate;
    }
    return std::nullopt;
}

}  // namespace template_install
