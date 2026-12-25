#include "pch.h"
#include "webview/dnd/DndPlaylistVersions.h"

using namespace fb2k_dnd;

TEST(DndPlaylistVersions, EveryContentCallbackAdvancesEvenIdenticalReorder) {
    DndPlaylistVersions versions("process");
    auto before = versions.Observe("a", 0);
    for (int kind = 0; kind < 4; ++kind) {
        versions.ContentChanged(0);
        auto after = versions.Find("a");
        ASSERT_TRUE(after);
        EXPECT_NE(before.value, after->value);
        before = *after;
    }
    EXPECT_EQ(before.value, versions.Observe("a", 0).value);
}

TEST(DndPlaylistVersions, CollectionChangesMoveIdentityWithoutChangingContentVersion) {
    DndPlaylistVersions versions("process");
    const auto original = versions.Observe("a", 0);
    versions.Observe("b", 1);
    versions.Created(0);
    ASSERT_TRUE(versions.Find("a"));
    EXPECT_EQ(1u, versions.Find("a")->index);
    versions.Reordered({2, 0, 1});
    EXPECT_EQ(2u, versions.Find("a")->index);
    EXPECT_EQ(original.value, versions.Find("a")->value);
    versions.Removed({true, false, false});
    EXPECT_EQ(1u, versions.Find("a")->index);
    EXPECT_FALSE(versions.Find("b"));
}

TEST(DndPlaylistVersions, RemovedIdentityNeverReusesVersionOrReplacementIndex) {
    DndPlaylistVersions versions("process");
    const auto first = versions.Observe("a", 0);
    versions.Removed({true});
    EXPECT_FALSE(versions.Find("a"));
    versions.Created(0);
    EXPECT_NE(first.value, versions.Observe("a", 0).value);
    EXPECT_NE(first.value, versions.Observe("new-guid", 0).value);
}
