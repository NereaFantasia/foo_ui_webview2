#pragma once

// 把主题包（文件夹或 .zip）装进模板根目录。同步执行，可在工作线程上调用；
// 不使用 foobar2000 SDK，也不碰窗口与配置。激活与重新加载由调用方在主线程完成

#include "core/TemplateInstallPlan.h"

#include <optional>
#include <string>

namespace template_install {

struct InstallResult {
    std::optional<InstallError> error;
    std::string name;  // 成功时为新模板的目录名
};

// source 是用户拖入或选中的路径。baseDir 是模板根目录，须已存在。
// 先在 baseDir 下以点开头的暂存目录里复制或解压并校验，通过后整体改名为新模板目录；
// 不覆盖、不删除已有目录，暂存目录无论成败都会删除
InstallResult Install(const fs::path& source, const fs::path& baseDir);

}  // namespace template_install
