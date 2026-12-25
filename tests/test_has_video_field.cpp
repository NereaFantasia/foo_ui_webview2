#include "pch.h"
#include "media/HasVideoField.h"

using namespace media::has_video;

TEST(HasVideoField, OnlyContainerExtensionsTheParserReadsAreCandidates) {
    EXPECT_TRUE(IsCandidatePath("file://D:\\Video\\clip.mp4"));
    EXPECT_TRUE(IsCandidatePath("file://D:\\Video\\CLIP.MKV"));
    EXPECT_TRUE(IsCandidatePath("file-relative://Video/a.WebM"));
    EXPECT_TRUE(IsCandidatePath("D:/x/y.m4v"));
    EXPECT_TRUE(IsCandidatePath("D:/x/y.mov"));
    EXPECT_FALSE(IsCandidatePath("file://D:\\Music\\a.flac"));
    EXPECT_FALSE(IsCandidatePath("file://D:\\Music\\a.m4a"));
    EXPECT_FALSE(IsCandidatePath("file://D:\\Music\\a.mka"));
    // 扩展名只看文件名部分，目录名里的点不算
    EXPECT_FALSE(IsCandidatePath("file://D:\\clip.mp4\\track"));
    EXPECT_FALSE(IsCandidatePath("file://D:\\Video\\clip.mp4x"));
    EXPECT_FALSE(IsCandidatePath(""));
}

TEST(HasVideoField, RecordRoundTripsAndRejectsOtherShapes) {
    const Record record{true, 0x0123456789ABCDEFull, 0xFEDCBA9876543210ull};
    const auto bytes = Encode(record);
    const auto back = Decode(bytes.data(), bytes.size());
    ASSERT_TRUE(back.has_value());
    EXPECT_TRUE(back->hasVideo);
    EXPECT_EQ(back->size, record.size);
    EXPECT_EQ(back->timestamp, record.timestamp);
    EXPECT_EQ(bytes[2], 0xEF);  // 小端

    EXPECT_FALSE(Decode(bytes.data(), bytes.size() - 1).has_value());
    EXPECT_FALSE(Decode(nullptr, 0).has_value());
    auto future = bytes;
    future[0] = kRecordVersion + 1;
    EXPECT_FALSE(Decode(future.data(), future.size()).has_value());
}
