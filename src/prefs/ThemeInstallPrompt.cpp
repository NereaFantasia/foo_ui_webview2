#include "pch.h"
#include "prefs/ThemeInstallPrompt.h"

#include "core/TemplateInstaller.h"
#include "prefs/PreferencesPage.h"
#include "ui/MessageDialog.h"
#include "utils/I18n.h"

#include <memory>
#include <shellapi.h>

namespace webview_prefs {

namespace {

using template_install::InstallError;
using template_install::InstallResult;
using template_install::SourceKind;

const wchar_t* ReasonOf(InstallError error) {
    switch (error) {
        case InstallError::MultipleItems:
            return TR("Only one theme can be installed at a time.", "一次只能安装一个主题。");
        case InstallError::UnsupportedItem:
            return TR("Only .zip files and folders are supported.", "只支持 .zip 文件或文件夹。");
        case InstallError::SourceProject:
            return TR("The folder contains node_modules. Choose its build output folder instead, such as dist.",
                      "文件夹含 node_modules，请改选构建输出目录，例如 dist。");
        case InstallError::NoIndexHtml:
            return TR("No non-empty index.html was found. It must be at the root or in the only subfolder.",
                      "未找到非空的 index.html，它应位于根目录或唯一的子文件夹中。");
        case InstallError::ReparsePoint:
            return TR("The theme contains symbolic links or junctions.", "主题含符号链接或联接点。");
        case InstallError::PathEscape:
            return TR("The .zip file contains paths outside the extraction folder.",
                      ".zip 文件含指向解压目录之外的路径。");
        case InstallError::ArchiveToolMissing:
            return TR("The system tar.exe is missing. Extract the file manually, then install the folder.",
                      "系统缺少 tar.exe，请手动解压后安装文件夹。");
        case InstallError::ExtractFailed:
            return TR("Extraction failed. Extract the file manually, then install the folder.",
                      "解压失败，请手动解压后安装文件夹。");
        case InstallError::ExtractTimeout:
            return TR("Extraction took longer than 60 seconds. Extract the file manually, then install the folder.",
                      "解压超过 60 秒，请手动解压后安装文件夹。");
        default:
            return TR("Copying or moving files failed. Check the disk space and the permissions of the template folder.",
                      "复制或移动文件失败，请检查磁盘空间与模板文件夹的权限。");
    }
}

void NotifyFailure(HWND owner, InstallError error) {
    std::wstring text = TR("The theme was not installed.", "主题未安装。");
    text += L"\n\n";
    text += ReasonOf(error);
    message_dialog::Notify(IsWindow(owner) ? owner : core_api::get_main_window(), text, message_dialog::Icon::Error);
}

bool PickSource(HWND owner, SourceKind kind, pfc::string_base& path) {
    const char* title = TRU("Install Theme", "安装主题");
    if (kind == SourceKind::Folder) return fb2k::browseForFolder(owner, title, path);
    return fb2k::getOpenFileName(owner, TRU("Theme package|*.zip", "主题包|*.zip"), 0, "zip", title, nullptr, path, FALSE);
}

}  // namespace

void PromptInstallTheme(HWND owner, SourceKind kind, ThemeInstalled installed) {
    pfc::string8 picked;
    if (!PickSource(owner, kind, picked)) return;
    InstallTheme(owner, pfc::stringcvt::string_wide_from_utf8(picked).get_ptr(), std::move(installed));
}

void InstallDroppedTheme(HWND owner, HDROP drop, ThemeInstalled installed) {
    const UINT count = DragQueryFileW(drop, 0xFFFFFFFF, nullptr, 0);
    std::wstring source(DragQueryFileW(drop, 0, nullptr, 0) + 1, L'\0');
    source.resize(DragQueryFileW(drop, 0, source.data(), static_cast<UINT>(source.size())));
    DragFinish(drop);
    if (count != 1) {
        NotifyFailure(owner, InstallError::MultipleItems);
        return;
    }
    InstallTheme(owner, source, std::move(installed));
}

void InstallTheme(HWND owner, const std::wstring& source, ThemeInstalled installed) {
    try {
        // 模板根目录要在主线程解析，建目录失败时抛异常
        const template_install::fs::path baseDir = GetWebResourcesBaseDir();
        const auto result = std::make_shared<InstallResult>(InstallResult{InstallError::IoFailed, {}});
        const auto process = threaded_process_callback_lambda::create(
            nullptr,
            [result, source, baseDir](threaded_process_status&, abort_callback&) {
                try {
                    *result = template_install::Install(source, baseDir);
                } catch (...) {
                    // result 保持 IoFailed
                }
            },
            [result, owner, installed = std::move(installed)](HWND, bool) {
                if (result->error) {
                    NotifyFailure(owner, *result->error);
                } else {
                    installed(result->name);
                }
            });
        threaded_process::g_run_modeless(process, threaded_process::flag_show_delayed, core_api::get_main_window(),
                                         TRU("Installing Theme", "正在安装主题"));
    } catch (const std::exception& e) {
        console_log::printf("[WebView2 UI] Theme installation did not start: %s", e.what());
        NotifyFailure(owner, InstallError::IoFailed);
    }
}

}  // namespace webview_prefs
