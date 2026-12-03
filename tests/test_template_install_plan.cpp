// test_template_install_plan.cpp - 引导页安装主题的纯逻辑：命名、来源分类、定位主题根、重名后缀
//
// 直接包含生产头 core/TemplateInstallPlan.h，在临时目录里搭出各种主题包形态。
#include "pch.h"
#include "../src/core/TemplateInstallPlan.h"
#include "../src/prefs/PreferencesDraft.h"

#include <fstream>
#include <random>

using namespace template_install;
namespace fs = std::filesystem;

namespace {

class TemplateInstallPlanTest : public ::testing::Test {
protected:
    void SetUp() override {
        std::random_device rd;
        root_ = fs::temp_directory_path() / ("fb2k_template_install_" + std::to_string(rd()));
        fs::create_directories(root_);
    }

    void TearDown() override {
        std::error_code ec;
        fs::remove_all(root_, ec);
    }

    fs::path Dir(const fs::path& rel) const {
        fs::create_directories(root_ / rel);
        return root_ / rel;
    }

    fs::path File(const fs::path& rel, const std::string& content = "<html></html>") const {
        fs::create_directories((root_ / rel).parent_path());
        std::ofstream(root_ / rel, std::ios::binary) << content;
        return root_ / rel;
    }

    // 主题根相对 root_ 的路径；没有主题根时为 L"(none)"。只比较字符串，不让 gtest 打印 fs::path
    std::wstring RootOf(const fs::path& rel) const {
        const auto found = LocateThemeRoot(root_ / rel);
        return found ? found->lexically_relative(root_).generic_wstring() : L"(none)";
    }

    fs::path root_;
};

}  // namespace

TEST(TemplateInstallSanitizeName, ReplacesOtherCharactersAndCollapsesDashes) {
    EXPECT_EQ(SanitizeName(L"foo-webview-default-theme-0.1.0"), "foo-webview-default-theme-0-1-0");
    EXPECT_EQ(SanitizeName(L"my theme  v2"), "my-theme-v2");
    EXPECT_EQ(SanitizeName(L"--a__b--"), "a__b");
}

TEST(TemplateInstallSanitizeName, FallsBackToThemeWhenNothingIsLeft) {
    EXPECT_EQ(SanitizeName(L""), "theme");
    EXPECT_EQ(SanitizeName(L"我的主题"), "theme");
    EXPECT_EQ(SanitizeName(L"..."), "theme");
}

TEST(TemplateInstallSanitizeName, TruncatesToTheLimitWithoutATrailingDash) {
    EXPECT_EQ(SanitizeName(std::wstring(60, L'a')), std::string(kMaxNameLength, 'a'));
    // 第 48 个字符落在 - 上时，截断后再去掉它
    EXPECT_EQ(SanitizeName(std::wstring(47, L'a') + L" bc"), std::string(47, 'a'));
}

TEST(TemplateInstallSanitizeName, ResultIsAValidTemplateName) {
    for (const wchar_t* base : {L"x", L"主题 1", L"a.b.c", L"__", L"-", L"日本語テーマ"}) {
        const std::string name = SanitizeName(base);
        EXPECT_TRUE(prefs_draft::IsValidTemplateName(name)) << name;
        EXPECT_NE(name.front(), '.');
    }
}

TEST_F(TemplateInstallPlanTest, ClassifiesFoldersAndZipFilesOnly) {
    EXPECT_EQ(ClassifySource(Dir(L"theme")), SourceKind::Folder);
    EXPECT_EQ(ClassifySource(File(L"theme.zip")), SourceKind::Zip);
    EXPECT_EQ(ClassifySource(File(L"THEME.ZIP")), SourceKind::Zip);
    EXPECT_EQ(ClassifySource(File(L"theme.7z")), std::nullopt);
    EXPECT_EQ(ClassifySource(root_ / L"missing"), std::nullopt);
}

TEST(TemplateInstallBaseName, TakesTheFolderNameOrTheZipStem) {
    EXPECT_EQ(BaseNameOf(L"C:\\Downloads\\my-theme\\dist", SourceKind::Folder), L"dist");
    EXPECT_EQ(BaseNameOf(L"C:\\Downloads\\my-theme\\dist\\", SourceKind::Folder), L"dist");
    EXPECT_EQ(BaseNameOf(L"C:\\Downloads\\theme-0.1.0.zip", SourceKind::Zip), L"theme-0.1.0");
}

TEST_F(TemplateInstallPlanTest, RootIsTheContentFolderWhenItHoldsIndexHtml) {
    File(L"content/index.html");
    File(L"content/assets/app.js");
    EXPECT_EQ(RootOf(L"content"), L"content");
}

TEST_F(TemplateInstallPlanTest, RootIsTheOnlySubfolderWhenTheArchiveWrapsTheTheme) {
    File(L"content/theme-1.0/index.html");
    EXPECT_EQ(RootOf(L"content"), L"content/theme-1.0");
}

TEST_F(TemplateInstallPlanTest, NoRootWithoutAUsableIndexHtml) {
    File(L"empty-index/index.html", "");
    EXPECT_EQ(RootOf(L"empty-index"), L"(none)");

    File(L"two-folders/a/index.html");
    File(L"two-folders/b/index.html");
    EXPECT_EQ(RootOf(L"two-folders"), L"(none)");

    File(L"wrapper-and-file/theme/index.html");
    File(L"wrapper-and-file/readme.txt");
    EXPECT_EQ(RootOf(L"wrapper-and-file"), L"(none)");

    Dir(L"index-is-folder/index.html");
    EXPECT_EQ(RootOf(L"index-is-folder"), L"(none)");

    File(L"wrapped-empty/theme/index.html", "");
    EXPECT_EQ(RootOf(L"wrapped-empty"), L"(none)");

    Dir(L"nothing");
    EXPECT_EQ(RootOf(L"nothing"), L"(none)");
}

TEST_F(TemplateInstallPlanTest, UniqueNameAppendsTheFirstFreeSuffix) {
    EXPECT_EQ(UniqueName(root_, "theme"), "theme");
    Dir(L"theme");
    EXPECT_EQ(UniqueName(root_, "theme"), "theme-2");
    Dir(L"theme-2");
    EXPECT_EQ(UniqueName(root_, "theme"), "theme-3");
}

TEST_F(TemplateInstallPlanTest, UniqueNameTreatsCaseVariantsAsTaken) {
    Dir(L"Theme");
    EXPECT_EQ(UniqueName(root_, "theme"), "theme-2");
}

TEST_F(TemplateInstallPlanTest, UniqueNameGivesUpAfterNinetyNine) {
    Dir(L"t");
    for (int i = 2; i <= 99; ++i) Dir(L"t-" + std::to_wstring(i));
    EXPECT_EQ(UniqueName(root_, "t"), std::nullopt);
}

TEST(TemplateInstallCodes, EveryErrorHasItsOwnCode) {
    EXPECT_STREQ(CodeOf(InstallError::MultipleItems), "MULTIPLE_ITEMS");
    EXPECT_STREQ(CodeOf(InstallError::NoIndexHtml), "NO_INDEX_HTML");
    EXPECT_STREQ(CodeOf(InstallError::ExtractTimeout), "EXTRACT_TIMEOUT");
    EXPECT_STREQ(CodeOf(InstallError::ActivateFailed), "ACTIVATE_FAILED");
}
