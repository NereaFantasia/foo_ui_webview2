// test_equalizer_preset.cpp - 内置均衡器设置格式的换算与校验
#include "pch.h"
#include "../src/api/EqualizerPreset.h"

using namespace equalizer_preset;

TEST(EqualizerPreset, EncodeMapsDbToByte) {
    std::vector<std::int64_t> gains(kBandCount, 0);
    gains[0] = kMaxGainDb;
    gains[1] = kMinGainDb;
    gains[2] = 6;
    const auto bytes = EncodeGains(gains);
    EXPECT_EQ(bytes[0], 0);
    EXPECT_EQ(bytes[1], 40);
    EXPECT_EQ(bytes[2], 14);
    EXPECT_EQ(bytes[3], 20);
}

TEST(EqualizerPreset, RoundTripCoversWholeRange) {
    std::vector<std::int64_t> gains(kBandCount);
    for (std::size_t i = 0; i < kBandCount; ++i) {
        gains[i] = kMinGainDb + static_cast<std::int64_t>(i) * 2;
    }
    ASSERT_FALSE(ValidateGains(gains).has_value());
    const auto bytes = EncodeGains(gains);
    EXPECT_EQ(DecodeGains(bytes.data(), bytes.size()), gains);
}

TEST(EqualizerPreset, WrongLengthDecodesAsFlat) {
    const std::vector<std::int64_t> flat(kBandCount, 0);
    const signed char shortData[17] = {};
    const signed char longData[19] = {};
    EXPECT_EQ(DecodeGains(shortData, sizeof(shortData)), flat);
    EXPECT_EQ(DecodeGains(longData, sizeof(longData)), flat);
    EXPECT_EQ(DecodeGains(nullptr, 0), flat);
}

TEST(EqualizerPreset, BytesOutsideNativeRangeDecodeAsApplied) {
    std::array<signed char, kBandCount> bytes{};
    bytes.fill(20);
    bytes[0] = 41;
    bytes[1] = -1;
    bytes[2] = static_cast<signed char>(200);  // 有符号 char 读作 -56
    const auto gains = DecodeGains(bytes.data(), bytes.size());
    EXPECT_EQ(gains[0], -21);
    EXPECT_EQ(gains[1], 21);
    EXPECT_EQ(gains[2], 76);
    EXPECT_EQ(gains[3], 0);
}

TEST(EqualizerPreset, ValidateRejectsWrongCount) {
    EXPECT_TRUE(ValidateGains(std::vector<std::int64_t>(17, 0)).has_value());
    EXPECT_TRUE(ValidateGains(std::vector<std::int64_t>(19, 0)).has_value());
    EXPECT_TRUE(ValidateGains({}).has_value());
    EXPECT_FALSE(ValidateGains(std::vector<std::int64_t>(kBandCount, 0)).has_value());
}

TEST(EqualizerPreset, ValidateRejectsOutOfRangeWithIndex) {
    std::vector<std::int64_t> gains(kBandCount, 0);
    gains[5] = kMaxGainDb + 1;
    const auto high = ValidateGains(gains);
    ASSERT_TRUE(high.has_value());
    EXPECT_EQ(*high, "gains[5] is out of range");

    gains[5] = 0;
    gains[17] = kMinGainDb - 1;
    const auto low = ValidateGains(gains);
    ASSERT_TRUE(low.has_value());
    EXPECT_EQ(*low, "gains[17] is out of range");

    gains[17] = kMinGainDb;
    gains[0] = kMaxGainDb;
    EXPECT_FALSE(ValidateGains(gains).has_value());
}

TEST(EqualizerPreset, FrequenciesAscendFrom55HzTo20kHz) {
    EXPECT_EQ(kBandFrequenciesHz.front(), 55);
    EXPECT_EQ(kBandFrequenciesHz.back(), 20000);
    for (std::size_t i = 1; i < kBandCount; ++i) {
        EXPECT_LT(kBandFrequenciesHz[i - 1], kBandFrequenciesHz[i]);
    }
}
