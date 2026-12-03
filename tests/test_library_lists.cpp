#include "pch.h"
#include "domain/library/LibraryLists.h"

namespace {
using Lists = library_lists::LibraryLists<std::vector<int>>;
std::string Id(unsigned n) { return std::string(31, '0') + "0123456789abcdef"[n % 16]; }
}

TEST(LibraryLists, BindsTheCompleteDocumentIdentity) {
    Lists lists([] { return Id(1); });
    const media::DocumentOwner owner{1, 2, 3};
    const auto id = lists.Add(owner, {7, 8});
    ASSERT_TRUE(id);
    ASSERT_NE(lists.Find(*id, owner), nullptr);
    EXPECT_EQ(*lists.Find(*id, owner), (std::vector<int>{7, 8}));
    EXPECT_EQ(lists.Find(*id, {2, 2, 3}), nullptr);
    EXPECT_EQ(lists.Find(*id, {1, 3, 3}), nullptr);
    EXPECT_EQ(lists.Find(*id, {1, 2, 4}), nullptr);
    EXPECT_EQ(lists.Find("unknown", owner), nullptr);
}

TEST(LibraryLists, EvictsOnlyTheLeastRecentlyUsedListOfThatDocument) {
    unsigned next = 0;
    Lists lists([&] { return Id(++next); }, 2);
    const media::DocumentOwner a{1, 1, 1}, b{2, 1, 1};
    const auto first = lists.Add(a, {1}), second = lists.Add(a, {2}), other = lists.Add(b, {3});
    ASSERT_TRUE(first && second && other);
    ASSERT_NE(lists.Find(*first, a), nullptr);
    const auto third = lists.Add(a, {4});
    ASSERT_TRUE(third);
    EXPECT_NE(lists.Find(*first, a), nullptr);
    EXPECT_EQ(lists.Find(*second, a), nullptr);
    EXPECT_NE(lists.Find(*third, a), nullptr);
    EXPECT_NE(lists.Find(*other, b), nullptr);
}

TEST(LibraryLists, ReleaseAffectsOnlyTheOwningDocument) {
    Lists lists([] { return Id(1); });
    const media::DocumentOwner a{1, 1, 1}, b{1, 2, 1};
    const auto id = lists.Add(a, {1});
    ASSERT_TRUE(id);
    lists.Release(*id, b);
    EXPECT_NE(lists.Find(*id, a), nullptr);
    lists.Release(*id, a);
    EXPECT_EQ(lists.Find(*id, a), nullptr);
    lists.Release(*id, a);
}

TEST(LibraryLists, InvalidateHostRemovesEveryListOfThatHostOnly) {
    unsigned next = 0;
    Lists lists([&] { return Id(++next); });
    const media::DocumentOwner a{1, 1, 1}, b{1, 2, 1}, c{2, 1, 1};
    const auto first = lists.Add(a, {}), second = lists.Add(b, {}), third = lists.Add(c, {});
    ASSERT_TRUE(first && second && third);
    lists.InvalidateHost(1);
    EXPECT_EQ(lists.Find(*first, a), nullptr);
    EXPECT_EQ(lists.Find(*second, b), nullptr);
    EXPECT_NE(lists.Find(*third, c), nullptr);
}

TEST(LibraryLists, IssuesOnlyFreshLowercaseHexIds) {
    Lists malformed([] { return std::string(32, 'A'); });
    EXPECT_FALSE(malformed.Add({1, 1, 1}, {}));
    Lists repeating([] { return Id(5); });
    EXPECT_TRUE(repeating.Add({1, 1, 1}, {}));
    EXPECT_FALSE(repeating.Add({1, 1, 1}, {}));
}
