// test_child_window_request.cpp - 子窗口请求地址的解析
//
// 样例地址与 sdk/src/bridge/namespaces/childWindow.test.ts 的期望值逐字一致：SDK 生成、宿主解析，
// 两侧改动其中一边时这里或那里会失败。
#include "pch.h"
#include "../src/window/ChildWindowRequest.h"

using child_window::HasMarker;
using child_window::ParseRequest;

TEST(ChildWindowRequest, DefaultsWithTokenOnly) {
    const auto r = ParseRequest("about:blank#fb2k-child?token=abc_123-XYZ");
    ASSERT_TRUE(r.has_value());
    EXPECT_EQ(r->token, "abc_123-XYZ");
    EXPECT_TRUE(r->frame);
    EXPECT_TRUE(r->resizable);
    EXPECT_FALSE(r->modal);
    EXPECT_EQ(r->backdrop, "");
    EXPECT_EQ(r->title, "");
}

TEST(ChildWindowRequest, AllOptions) {
    const auto r = ParseRequest(
        "about:blank#fb2k-child?token=t1&frame=0&backdrop=mica&resizable=0&modal=1&title=%E8%AE%BE%E7%BD%AE%20A");
    ASSERT_TRUE(r.has_value());
    EXPECT_EQ(r->token, "t1");
    EXPECT_FALSE(r->frame);
    EXPECT_EQ(r->backdrop, "mica");
    EXPECT_FALSE(r->resizable);
    EXPECT_TRUE(r->modal);
    EXPECT_EQ(r->title, "\xE8\xAE\xBE\xE7\xBD\xAE A");
}

TEST(ChildWindowRequest, NotOursWithoutMarker) {
    EXPECT_FALSE(HasMarker("about:blank"));
    EXPECT_FALSE(HasMarker("https://example.com/#fb2k-child?token=a"));
    EXPECT_FALSE(ParseRequest("about:blank#other?token=a").has_value());
}

TEST(ChildWindowRequest, MarkedButInvalidToken) {
    EXPECT_TRUE(HasMarker("about:blank#fb2k-child?frame=0"));
    EXPECT_FALSE(ParseRequest("about:blank#fb2k-child?frame=0").has_value());
    EXPECT_FALSE(ParseRequest("about:blank#fb2k-child?token=").has_value());
    EXPECT_FALSE(ParseRequest("about:blank#fb2k-child?token=a%20b").has_value());
    EXPECT_FALSE(ParseRequest("about:blank#fb2k-child?token=" + std::string(65, 'a')).has_value());
    EXPECT_TRUE(ParseRequest("about:blank#fb2k-child?token=" + std::string(64, 'a')).has_value());
}

TEST(ChildWindowRequest, UnknownKeysAndValuesFallBackToDefaults) {
    const auto r = ParseRequest("about:blank#fb2k-child?token=a&frame=yes&backdrop=blur&future=1&modal");
    ASSERT_TRUE(r.has_value());
    EXPECT_TRUE(r->frame);
    EXPECT_EQ(r->backdrop, "");
    EXPECT_FALSE(r->modal);
}

TEST(ChildWindowRequest, MalformedTitleIsDropped) {
    const auto r = ParseRequest("about:blank#fb2k-child?token=a&title=%E8%A");
    ASSERT_TRUE(r.has_value());
    EXPECT_EQ(r->title, "");
}
