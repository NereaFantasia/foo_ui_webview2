#include "pch.h"
#include "core/TemplateInstaller.h"

#include <windows.h>
#include <cwchar>
#include <random>

namespace template_install {
namespace {

constexpr DWORD kExtractTimeoutMs = 60'000;

struct HandleCloser {
    explicit HandleCloser(HANDLE h) : handle(h) {}
    HandleCloser(const HandleCloser&) = delete;
    HandleCloser& operator=(const HandleCloser&) = delete;
    ~HandleCloser() {
        if (handle && handle != INVALID_HANDLE_VALUE) CloseHandle(handle);
    }
    HANDLE handle;
};

struct DirectoryRemover {
    explicit DirectoryRemover(const fs::path& d) : dir(d) {}
    DirectoryRemover(const DirectoryRemover&) = delete;
    DirectoryRemover& operator=(const DirectoryRemover&) = delete;
    ~DirectoryRemover() {
        std::error_code ignored;
        fs::remove_all(dir, ignored);
    }
    const fs::path& dir;
};

InstallResult Failed(InstallError error) {
    return {error, {}};
}

std::wstring RandomSuffix() {
    std::random_device device;
    wchar_t buffer[9] = {};
    swprintf_s(buffer, L"%08x", device());
    return buffer;
}

bool IsReparsePoint(const fs::path& path) {
    const DWORD attributes = GetFileAttributesW(path.c_str());
    return attributes != INVALID_FILE_ATTRIBUTES && (attributes & FILE_ATTRIBUTE_REPARSE_POINT) != 0;
}

// 遍历 root 下的全部条目，不跟随链接。含符号链接或联接点时为 ReparsePoint，
// 有条目的规范路径落在 root 之外时为 PathEscape
std::optional<InstallError> CheckTree(const fs::path& root) {
    if (IsReparsePoint(root)) return InstallError::ReparsePoint;
    std::error_code ec;
    const fs::path base = fs::weakly_canonical(root, ec);
    if (ec) return InstallError::IoFailed;
    fs::recursive_directory_iterator it(root, fs::directory_options::none, ec);
    if (ec) return InstallError::IoFailed;
    for (; it != fs::recursive_directory_iterator(); it.increment(ec)) {
        const fs::path& entry = it->path();
        if (IsReparsePoint(entry)) return InstallError::ReparsePoint;
        const fs::path canonical = fs::weakly_canonical(entry, ec);
        if (ec) return InstallError::IoFailed;
        const fs::path relative = canonical.lexically_relative(base);
        if (relative.empty() || *relative.begin() == L"..") return InstallError::PathEscape;
    }
    if (ec) return InstallError::IoFailed;
    return std::nullopt;
}

// 用系统自带的 tar.exe（bsdtar）把 zip 解到 staging\content。按绝对路径启动，不经 shell，不带 -P：
// 含 .. 的条目被拒收并以非零码退出，开头的 / 被去掉后解到 content 之内。
// tar.exe 按 ANSI 代码页解析命令行，代码页之外的字符会变成 ?。所以先把 zip 以 ASCII 名复制进
// staging，再以 staging 为工作目录，命令行里只出现相对路径
std::optional<InstallError> ExtractZip(const fs::path& zip, const fs::path& staging) {
    wchar_t systemDir[MAX_PATH] = {};
    const UINT length = GetSystemDirectoryW(systemDir, MAX_PATH);
    if (length == 0 || length >= MAX_PATH) return InstallError::ArchiveToolMissing;
    const fs::path tar = fs::path(systemDir) / L"tar.exe";
    std::error_code ec;
    if (!fs::is_regular_file(tar, ec)) return InstallError::ArchiveToolMissing;
    if (!fs::copy_file(zip, staging / L"source.zip", ec)) return InstallError::IoFailed;

    std::wstring command = L"\"" + tar.wstring() + L"\" -xf source.zip -C content";

    // 作业关闭时结束其中的进程：超时、出错返回或宿主退出时 tar.exe 都不会遗留
    const HandleCloser job(CreateJobObjectW(nullptr, nullptr));
    if (!job.handle) return InstallError::ExtractFailed;
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{};
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if (!SetInformationJobObject(job.handle, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) {
        return InstallError::ExtractFailed;
    }

    STARTUPINFOW startup{};
    startup.cb = sizeof(startup);
    PROCESS_INFORMATION process{};
    if (!CreateProcessW(tar.c_str(), command.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW | CREATE_SUSPENDED,
                        nullptr, staging.c_str(), &startup, &process)) {
        return InstallError::ExtractFailed;
    }
    const HandleCloser processHandle(process.hProcess);
    const HandleCloser threadHandle(process.hThread);
    if (!AssignProcessToJobObject(job.handle, process.hProcess)) {
        TerminateProcess(process.hProcess, 1);
        return InstallError::ExtractFailed;
    }
    ResumeThread(process.hThread);

    const DWORD wait = WaitForSingleObject(process.hProcess, kExtractTimeoutMs);
    if (wait != WAIT_OBJECT_0) {
        TerminateJobObject(job.handle, 1);
        return wait == WAIT_TIMEOUT ? InstallError::ExtractTimeout : InstallError::ExtractFailed;
    }
    DWORD exitCode = 1;
    if (!GetExitCodeProcess(process.hProcess, &exitCode) || exitCode != 0) return InstallError::ExtractFailed;
    return std::nullopt;
}

// ancestor 是否就是 path 或 path 的上级目录
bool Contains(const fs::path& ancestor, const fs::path& path) {
    std::error_code ec;
    const fs::path relative = fs::weakly_canonical(path, ec).lexically_relative(fs::weakly_canonical(ancestor, ec));
    return !ec && !relative.empty() && *relative.begin() != L"..";
}

}  // namespace

InstallResult Install(const fs::path& source, const fs::path& baseDir) {
    const auto kind = ClassifySource(source);
    if (!kind) return Failed(InstallError::UnsupportedItem);

    std::error_code ec;
    if (*kind == SourceKind::Folder) {
        // 含 node_modules 的多半是未构建的前端工程根目录
        if (fs::exists(source / L"node_modules", ec)) return Failed(InstallError::SourceProject);
        // 复制前先定位主题根，误选配置目录这类大文件夹时不做无用的复制
        if (!LocateThemeRoot(source)) return Failed(InstallError::NoIndexHtml);
        // 暂存目录在 baseDir 下；来源包含 baseDir 时，复制会把暂存目录本身也复制进去
        if (Contains(source, baseDir)) return Failed(InstallError::IoFailed);
        if (const auto error = CheckTree(source)) return Failed(*error);
    }

    // 暂存目录以点开头，首选项的模板列表不列出它
    const fs::path staging = baseDir / (L".staging-" + RandomSuffix());
    const DirectoryRemover cleanup(staging);
    const fs::path content = staging / L"content";
    fs::create_directories(content, ec);
    if (ec) return Failed(InstallError::IoFailed);

    if (*kind == SourceKind::Folder) {
        fs::copy(source, content, fs::copy_options::recursive, ec);
        if (ec) return Failed(InstallError::IoFailed);
    } else if (const auto error = ExtractZip(source, staging)) {
        return Failed(*error);
    }
    if (const auto error = CheckTree(content)) return Failed(*error);

    const auto root = LocateThemeRoot(content);
    if (!root) return Failed(InstallError::NoIndexHtml);
    const auto name = UniqueName(baseDir, SanitizeName(BaseNameOf(source, *kind)));
    if (!name) return Failed(InstallError::IoFailed);
    // 不带 MOVEFILE_REPLACE_EXISTING：目标在此期间被别处建出时失败，不覆盖。暂存目录与目标同卷
    const fs::path target = baseDir / *name;
    if (!MoveFileExW(root->c_str(), target.c_str(), 0)) return Failed(InstallError::IoFailed);
    return {std::nullopt, *name};
}

}  // namespace template_install
