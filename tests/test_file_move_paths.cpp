#include "pch.h"
#include "api/FileMovePaths.h"

using file_moves::MapDirectoryMoves;

TEST(FileMovePaths, PreservesNestedDirectoriesAndOrderAcrossVolumes) {
    const auto moves = MapDirectoryMoves(LR"(E:\music)", LR"(C:\new)", {
        LR"(E:\music\disc2\live\track.flac)", LR"(E:\music\track.flac)"
    });
    ASSERT_EQ(moves.size(), 2u);
    EXPECT_EQ(moves[0].source, LR"(E:\music\disc2\live\track.flac)");
    EXPECT_EQ(moves[0].destination, LR"(C:\new\disc2\live\track.flac)");
    EXPECT_EQ(moves[1].source, LR"(E:\music\track.flac)");
    EXPECT_EQ(moves[1].destination, LR"(C:\new\track.flac)");
}

TEST(FileMovePaths, PreservesChineseFilenames) {
    const auto moves = MapDirectoryMoves(LR"(E:\原目录)", LR"(E:\新目录)", {
        LR"(E:\原目录\现场\曲目一.flac)"
    });
    ASSERT_EQ(moves.size(), 1u);
    EXPECT_EQ(moves[0].source, LR"(E:\原目录\现场\曲目一.flac)");
    EXPECT_EQ(moves[0].destination, LR"(E:\新目录\现场\曲目一.flac)");
}

TEST(FileMovePaths, AcceptsTrailingSourceSeparator) {
    const auto moves = MapDirectoryMoves(LR"(E:\from\)", LR"(E:\to)", {
        LR"(E:\from\a.flac)", LR"(E:\from\disc\b.flac)"
    });
    ASSERT_EQ(moves.size(), 2u);
    EXPECT_EQ(moves[0].destination, LR"(E:\to\a.flac)");
    EXPECT_EQ(moves[1].destination, LR"(E:\to\disc\b.flac)");
}

TEST(FileMovePaths, EmptyDirectoryHasNoFileMoves) {
    EXPECT_TRUE(MapDirectoryMoves(LR"(E:\from)", LR"(E:\to)", {}).empty());
}
