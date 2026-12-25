#include "pch.h"

#include "core/CredentialVault.h"

namespace cv = credential_vault;

TEST(CredentialVault, StoresAndReadsBackThroughDpapi) {
    cv::Vault vault("{}");
    const cv::Fields fields = {{"apiKey", "sk-test-123"}, {"note", "中文值"}};
    ASSERT_EQ(vault.Store("template:a", "deepseek", fields, 1000), cv::Vault::StoreResult::Stored);

    const std::string text = vault.Serialize();
    EXPECT_EQ(text.find("sk-test-123"), std::string::npos);  // 存储文本里没有明文

    const cv::Vault reloaded(text);
    const auto credential = reloaded.Get("template:a", "deepseek");
    ASSERT_TRUE(credential.has_value());
    EXPECT_EQ(credential->fields, fields);
    EXPECT_EQ(credential->updatedAt, 1000);
}

TEST(CredentialVault, ScopesAreIsolated) {
    cv::Vault vault("{}");
    ASSERT_EQ(vault.Store("template:a", "key", {{"v", "1"}}, 1), cv::Vault::StoreResult::Stored);
    EXPECT_FALSE(vault.Get("template:b", "key").has_value());
    EXPECT_TRUE(vault.List("template:b").empty());
    EXPECT_FALSE(vault.Remove("template:b", "key"));
    EXPECT_TRUE(vault.Get("template:a", "key").has_value());
}

TEST(CredentialVault, CiphertextMovedToAnotherScopeDoesNotDecrypt) {
    cv::Vault vault("{}");
    ASSERT_EQ(vault.Store("template:a", "key", {{"v", "secret"}}, 1), cv::Vault::StoreResult::Stored);
    nlohmann::json j = nlohmann::json::parse(vault.Serialize());
    j["template:b"] = j["template:a"];
    const cv::Vault moved(j.dump());
    EXPECT_FALSE(moved.Get("template:b", "key").has_value());
    EXPECT_TRUE(moved.Get("template:a", "key").has_value());
}

TEST(CredentialVault, UndecryptableOrCorruptDataReadsAsMissing) {
    const cv::Vault garbage(R"({"template:a":{"key":{"updatedAt":5,"data":"bm90IGEgYmxvYg=="}}})");
    EXPECT_FALSE(garbage.Get("template:a", "key").has_value());
    ASSERT_EQ(garbage.List("template:a").size(), 1u);  // 列表不解密，仍能看到名字并删除

    const cv::Vault corrupt("not json");
    EXPECT_TRUE(corrupt.All().empty());
}

TEST(CredentialVault, StoreReplacesAndListIsSortedByName) {
    cv::Vault vault("{}");
    ASSERT_EQ(vault.Store("s", "b", {{"v", "1"}}, 1), cv::Vault::StoreResult::Stored);
    ASSERT_EQ(vault.Store("s", "a", {{"v", "1"}}, 2), cv::Vault::StoreResult::Stored);
    ASSERT_EQ(vault.Store("s", "b", {{"v", "2"}}, 3), cv::Vault::StoreResult::Stored);
    const auto list = vault.List("s");
    ASSERT_EQ(list.size(), 2u);
    EXPECT_EQ(list[0].name, "a");
    EXPECT_EQ(list[1].name, "b");
    EXPECT_EQ(list[1].updatedAt, 3);
    EXPECT_EQ(vault.Get("s", "b")->fields.at("v"), "2");
}

TEST(CredentialVault, LimitsPerScope) {
    cv::Vault vault("{}");
    for (size_t i = 0; i < cv::kMaxCredentialsPerScope; ++i) {
        ASSERT_EQ(vault.Store("s", "n" + std::to_string(i), {{"v", "x"}}, 1), cv::Vault::StoreResult::Stored);
    }
    EXPECT_EQ(vault.Store("s", "one-more", {{"v", "x"}}, 1), cv::Vault::StoreResult::TooMany);
    EXPECT_EQ(vault.Store("s", "n0", {{"v", "y"}}, 1), cv::Vault::StoreResult::Stored);  // 替换不计数
    EXPECT_EQ(vault.Store("other", "n", {{"v", "x"}}, 1), cv::Vault::StoreResult::Stored);
}

TEST(CredentialVault, NameAndFieldLimits) {
    EXPECT_TRUE(cv::CheckName("").has_value());
    EXPECT_FALSE(cv::CheckName(std::string(64, 'a')).has_value());
    EXPECT_TRUE(cv::CheckName(std::string(65, 'a')).has_value());
    std::string chinese;
    for (int i = 0; i < 64; ++i) chinese += "密";  // 64 个字符、192 个字节
    EXPECT_FALSE(cv::CheckName(chinese).has_value());

    EXPECT_TRUE(cv::CheckFields({}).has_value());
    cv::Fields many;
    for (int i = 0; i < 17; ++i) many["f" + std::to_string(i)] = "v";
    EXPECT_TRUE(cv::CheckFields(many).has_value());
    EXPECT_FALSE(cv::CheckFields({{"k", std::string(8 * 1024, 'v')}}).has_value());
    const auto tooLong = cv::CheckFields({{"k", std::string(8 * 1024 + 1, 'v')}});
    ASSERT_TRUE(tooLong.has_value());
    EXPECT_EQ(tooLong->find("vvvv"), std::string::npos);  // 错误信息不含字段值
}

TEST(CredentialVault, RemoveAndRemoveScope) {
    cv::Vault vault("{}");
    ASSERT_EQ(vault.Store("template:a", "k1", {{"v", "1"}}, 1), cv::Vault::StoreResult::Stored);
    ASSERT_EQ(vault.Store("template:a", "k2", {{"v", "1"}}, 1), cv::Vault::StoreResult::Stored);
    ASSERT_EQ(vault.Store("template:b", "k1", {{"v", "1"}}, 1), cv::Vault::StoreResult::Stored);
    EXPECT_TRUE(vault.Remove("template:a", "k1"));
    EXPECT_FALSE(vault.Remove("template:a", "k1"));
    EXPECT_TRUE(vault.RemoveScope("template:a"));
    const auto all = cv::Vault(vault.Serialize()).All();
    ASSERT_EQ(all.size(), 1u);
    EXPECT_EQ(all[0].scope, "template:b");
}
