#include "pch.h"
#include "webview/dnd/DndHoverClassification.h"

using namespace fb2k_dnd;

TEST(DndHoverClassification, AttributesOverrideEvenRecognizedAudioNames) {
    const HoverFormats all{true, true, true, true};
    EXPECT_EQ(ClassifyHoverItem(HoverFileKind::Directory, all), HoverCategory::Directory);
    EXPECT_EQ(ClassifyHoverItem(HoverFileKind::Unknown, all), HoverCategory::Unknown);
}

TEST(DndHoverClassification, OverlappingRegistrationsProduceOneContainerCategory) {
    EXPECT_EQ(ClassifyHoverItem(HoverFileKind::File, {true, true, true, true}), HoverCategory::Playlist);
    EXPECT_EQ(ClassifyHoverItem(HoverFileKind::File, {true, false, true, true}), HoverCategory::Archive);
    EXPECT_EQ(ClassifyHoverItem(HoverFileKind::File, {true, false, false, true}), HoverCategory::Media);
    EXPECT_EQ(ClassifyHoverItem(HoverFileKind::File, {false, false, false, true}), HoverCategory::Image);
    EXPECT_EQ(ClassifyHoverItem(HoverFileKind::File, {}), HoverCategory::Unknown);
}

TEST(DndHoverClassification, ActiveAndEndedRetentionNeverRenewsOnRead) {
    EXPECT_FALSE(HoverSummaryExpired(100, std::nullopt, 300100));
    EXPECT_TRUE(HoverSummaryExpired(100, std::nullopt, 300101));
    EXPECT_FALSE(HoverSummaryExpired(100, 200, 60200));
    EXPECT_TRUE(HoverSummaryExpired(100, 200, 60201));
    EXPECT_TRUE(HoverSummaryExpired(100, 300101, 300101));
    EXPECT_TRUE(HoverSummaryExpired(100, 99, 200));
}
