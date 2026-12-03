// test_template_installer.cpp - 引导页安装主题的完整流程：复制、解压、校验与放置
//
// 直接链接生产代码 template_install::Install，在临时目录里搭出来源与模板根目录。
// .zip 用系统自带的 tar.exe 现场打包；建不出含 .. 的条目或联接点的环境跳过对应用例。
#include "pch.h"
#include "core/TemplateInstaller.h"

#include <cstdlib>
#include <fstream>
#include <iostream>
#include <random>

using namespace template_install;
namespace fs = std::filesystem;

namespace {

fs::path SystemTar() {
    wchar_t dir[MAX_PATH] = {};
    GetSystemDirectoryW(dir, MAX_PATH);
    return fs::path(dir) / L"tar.exe";
}

// cmd 会去掉整行首尾的一对引号，所以再包一层
int RunCommand(const std::wstring& command) {
    return _wsystem((L"\"" + command + L"\"").c_str());
}

class TemplateInstallerTest : public ::testing::Test {
protected:
    void SetUp() override {
        std::random_device rd;
        root_ = fs::temp_directory_path() / ("fb2k_template_installer_" + std::to_string(rd()));
        base_ = root_ / L"webview-ui";
        fs::create_directories(base_);
    }

    void TearDown() override {
        std::error_code ec;
        fs::remove_all(root_, ec);
    }

    fs::path File(const fs::path& rel, const std::string& content = "<html></html>") const {
        fs::create_directories((root_ / rel).parent_path());
        std::ofstream(root_ / rel, std::ios::binary) << content;
        return root_ / rel;
    }

    // 把 dir 下的 entries 打进 zip（tar 按扩展名选格式），extra 是额外的 tar 参数
    bool Zip(const fs::path& zip, const fs::path& dir, const std::wstring& entries, const std::wstring& extra = L"") const {
        fs::create_directories(zip.parent_path());
        const std::wstring command = L"\"" + SystemTar().wstring() + L"\" -a -cf \"" + zip.wstring() + L"\" " + extra +
                                     L" -C \"" + dir.wstring() + L"\" " + entries;
        return RunCommand(command) == 0 && fs::exists(zip);
    }

    bool StagingLeft() const {
        for (const auto& entry : fs::directory_iterator(base_)) {
            if (entry.path().filename().wstring().rfind(L".staging-", 0) == 0) return true;
        }
        return false;
    }

    size_t TemplateCount() const {
        return static_cast<size_t>(std::distance(fs::directory_iterator(base_), fs::directory_iterator()));
    }

    fs::path root_;
    fs::path base_;
};

}  // namespace

TEST_F(TemplateInstallerTest, InstallsAFolderUnderItsSanitizedName) {
    File(L"src/My Theme/index.html");
    File(L"src/My Theme/assets/app.js", "x");
    const auto result = Install(root_ / L"src" / L"My Theme", base_);
    ASSERT_FALSE(result.error.has_value()) << CodeOf(*result.error);
    EXPECT_EQ(result.name, "My-Theme");
    EXPECT_TRUE(fs::exists(base_ / L"My-Theme" / L"index.html"));
    EXPECT_TRUE(fs::exists(base_ / L"My-Theme" / L"assets" / L"app.js"));
    EXPECT_TRUE(fs::exists(root_ / L"src" / L"My Theme" / L"index.html"));  // 来源保留
    EXPECT_FALSE(StagingLeft());
}

TEST_F(TemplateInstallerTest, ExistingTemplateIsKeptAndTheNewOneGetsASuffix) {
    File(L"webview-ui/theme/index.html", "old");
    File(L"src/theme/index.html", "new");
    const auto result = Install(root_ / L"src" / L"theme", base_);
    ASSERT_FALSE(result.error.has_value());
    EXPECT_EQ(result.name, "theme-2");
    std::ifstream old(base_ / L"theme" / L"index.html");
    EXPECT_EQ(std::string(std::istreambuf_iterator<char>(old), {}), "old");
}

TEST_F(TemplateInstallerTest, RejectsItemsThatAreNotThemes) {
    File(L"src/project/index.html");
    fs::create_directories(root_ / L"src" / L"project" / L"node_modules");
    EXPECT_EQ(Install(root_ / L"src" / L"project", base_).error, InstallError::SourceProject);

    File(L"src/no-index/readme.txt");
    EXPECT_EQ(Install(root_ / L"src" / L"no-index", base_).error, InstallError::NoIndexHtml);

    EXPECT_EQ(Install(File(L"src/readme.txt"), base_).error, InstallError::UnsupportedItem);
    EXPECT_EQ(Install(root_ / L"missing", base_).error, InstallError::UnsupportedItem);

    EXPECT_EQ(TemplateCount(), 0u);
}

TEST_F(TemplateInstallerTest, InstallsAFlatZip) {
    File(L"pkg/index.html");
    File(L"pkg/fe/app.js", "x");
    ASSERT_TRUE(Zip(root_ / L"src" / L"foo-theme-0.1.0.zip", root_ / L"pkg", L"index.html fe"));
    const auto result = Install(root_ / L"src" / L"foo-theme-0.1.0.zip", base_);
    ASSERT_FALSE(result.error.has_value()) << CodeOf(*result.error);
    EXPECT_EQ(result.name, "foo-theme-0-1-0");
    EXPECT_TRUE(fs::exists(base_ / L"foo-theme-0-1-0" / L"fe" / L"app.js"));
    EXPECT_FALSE(StagingLeft());
}

TEST_F(TemplateInstallerTest, InstallsTheThemeInsideAWrapperFolder) {
    File(L"pkg/theme-1.0/index.html");
    ASSERT_TRUE(Zip(root_ / L"src" / L"bundle.zip", root_ / L"pkg", L"theme-1.0"));
    const auto result = Install(root_ / L"src" / L"bundle.zip", base_);
    ASSERT_FALSE(result.error.has_value()) << CodeOf(*result.error);
    EXPECT_EQ(result.name, "bundle");
    EXPECT_TRUE(fs::exists(base_ / L"bundle" / L"index.html"));
}

TEST_F(TemplateInstallerTest, InstallsAZipWhosePathsLeaveTheAnsiCodePage) {
    // tar.exe 按 ANSI 代码页解析命令行。韩文不在西文与简体中文代码页里，zip 名与模板根目录都用它
    File(L"pkg/index.html");
    ASSERT_TRUE(Zip(root_ / L"src" / L"theme.zip", root_ / L"pkg", L"index.html"));
    const fs::path zip = root_ / L"src" / L"테마.zip";
    fs::rename(root_ / L"src" / L"theme.zip", zip);
    const fs::path base = root_ / L"테마" / L"webview-ui";
    fs::create_directories(base);
    const auto result = Install(zip, base);
    ASSERT_FALSE(result.error.has_value()) << CodeOf(*result.error);
    EXPECT_EQ(result.name, "theme");
    EXPECT_TRUE(fs::exists(base / L"theme" / L"index.html"));
}

TEST_F(TemplateInstallerTest, ZipWithoutIndexHtmlLeavesNothingBehind) {
    File(L"pkg/a/index.html");
    File(L"pkg/b/index.html");
    ASSERT_TRUE(Zip(root_ / L"src" / L"two.zip", root_ / L"pkg", L"a b"));
    EXPECT_EQ(Install(root_ / L"src" / L"two.zip", base_).error, InstallError::NoIndexHtml);
    EXPECT_EQ(TemplateCount(), 0u);
}

TEST_F(TemplateInstallerTest, CorruptZipFailsToExtract) {
    EXPECT_EQ(Install(File(L"src/broken.zip", "not a zip"), base_).error, InstallError::ExtractFailed);
    EXPECT_EQ(TemplateCount(), 0u);
}

TEST_F(TemplateInstallerTest, ZipEntryWithParentSegmentIsRefused) {
    File(L"pkg/index.html");
    fs::create_directories(root_ / L"cwd" / L"sub");
    // -P 让条目名保留 ..。解压目录在 base_ 下两层，不拒收时文件会落到 base_/pkg
    if (!Zip(root_ / L"src" / L"escape.zip", root_ / L"cwd" / L"sub", L"../../pkg/index.html", L"-P")) {
        std::cout << "[  SKIPPED ] tar.exe could not build an entry with ..\n";
        return;
    }
    EXPECT_EQ(Install(root_ / L"src" / L"escape.zip", base_).error, InstallError::ExtractFailed);
    EXPECT_FALSE(fs::exists(base_ / L"pkg"));
    EXPECT_EQ(TemplateCount(), 0u);
}

TEST_F(TemplateInstallerTest, FolderWithAJunctionIsRefused) {
    File(L"src/theme/index.html");
    File(L"elsewhere/secret.txt");
    const fs::path link = root_ / L"src" / L"theme" / L"linked";
    RunCommand(L"mklink /J \"" + link.wstring() + L"\" \"" + (root_ / L"elsewhere").wstring() + L"\" >NUL");
    if (!fs::exists(link)) {
        std::cout << "[  SKIPPED ] could not create a junction\n";
        return;
    }
    EXPECT_EQ(Install(root_ / L"src" / L"theme", base_).error, InstallError::ReparsePoint);
    EXPECT_EQ(TemplateCount(), 0u);
}
