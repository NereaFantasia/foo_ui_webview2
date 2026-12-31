// test_pcm_pack.cpp - 解码块转成平面 f32、混单声道、区间裁剪与截断
// （docs/audio-pcm/SPEC.md §4.2、D8、D16、§10 A-B2）。
//
// 样本类型在 x64 是 double、Win32 是 float，两种都跑一遍。
#include "pch.h"
#include "compat/fb2k_types.h"
#include "api/generated/AudioSchema.h"
#include "../src/api/PcmPack.h"

#include <vector>

using fb2k_pcm::ConvertSamples;
using fb2k_pcm::PlanarPacker;
using fb2k_pcm::RangeClipper;
using fb2k_pcm::ResamplerInput;

namespace {

// 交错样本：第 i 帧声道 c 的值 = i + c × 0.25，float 与 double 都能精确表示。
template <class Sample>
std::vector<Sample> Interleaved(std::uint32_t frames, std::uint32_t channels, std::uint32_t firstFrame = 0) {
    std::vector<Sample> out;
    for (std::uint32_t i = 0; i < frames; ++i) {
        for (std::uint32_t c = 0; c < channels; ++c) {
            out.push_back(static_cast<Sample>((firstFrame + i) + c * 0.25));
        }
    }
    return out;
}

constexpr float kSentinel = -12345.0f;

}  // namespace

TEST(DecodePcm, ReplayGainIsOptInAndRequiresABoolean) {
    api::audio::DecodePcmParams params;
    std::string error;
    nlohmann::json request{{"path", "test.wav"}};
    ASSERT_TRUE(api::audio::FromJson(request, params, error, "")) << error;
    EXPECT_FALSE(params.replayGain);
    for (const bool enabled : {true, false}) {
        request["replayGain"] = enabled;
        ASSERT_TRUE(api::audio::FromJson(request, params, error, "")) << error;
        EXPECT_EQ(params.replayGain, enabled);
    }
    request["replayGain"] = "true";
    EXPECT_FALSE(api::audio::FromJson(request, params, error, ""));
}

template <class Sample>
class PcmPackTest : public ::testing::Test {};

using SampleTypes = ::testing::Types<float, double>;
TYPED_TEST_CASE(PcmPackTest, SampleTypes);

TYPED_TEST(PcmPackTest, SixChannelsBecomePlanarRuns) {
    constexpr std::uint32_t kChannels = 6;
    constexpr std::uint32_t kCapacity = 10;
    std::vector<float> region(kChannels * kCapacity, kSentinel);
    PlanarPacker<TypeParam> packer(region.data(), kCapacity, kChannels, false);

    // 奇数帧的两块：3 帧 + 4 帧。
    const auto a = Interleaved<TypeParam>(3, kChannels, 0);
    const auto b = Interleaved<TypeParam>(4, kChannels, 3);
    EXPECT_TRUE(packer.Append(a.data(), 3));
    EXPECT_TRUE(packer.Append(b.data(), 4));
    EXPECT_EQ(packer.frames(), 7u);
    EXPECT_FALSE(packer.truncated());
    EXPECT_EQ(packer.outputChannels(), kChannels);

    for (std::uint32_t c = 0; c < kChannels; ++c) {
        for (std::uint32_t i = 0; i < 7; ++i) {
            EXPECT_EQ(region[c * kCapacity + i], static_cast<float>(i + c * 0.25)) << "c=" << c << " i=" << i;
        }
        // 没写到的尾部保持原样。
        for (std::uint32_t i = 7; i < kCapacity; ++i) EXPECT_EQ(region[c * kCapacity + i], kSentinel);
    }
}

TYPED_TEST(PcmPackTest, MonoIsTheArithmeticMeanOfAllChannels) {
    const std::vector<TypeParam> opposite{TypeParam(1), TypeParam(-1), TypeParam(0.5), TypeParam(-0.5)};
    std::vector<float> region(4, kSentinel);
    PlanarPacker<TypeParam> packer(region.data(), 4, 2, true);
    EXPECT_EQ(packer.outputChannels(), 1u);
    packer.Append(opposite.data(), 2);
    EXPECT_EQ(region[0], 0.0f);
    EXPECT_EQ(region[1], 0.0f);

    const std::vector<TypeParam> three{TypeParam(1), TypeParam(2), TypeParam(3)};
    PlanarPacker<TypeParam> triple(region.data() + 2, 2, 3, true);
    triple.Append(three.data(), 1);
    EXPECT_EQ(region[2], 2.0f);
    EXPECT_EQ(region[3], kSentinel);
}

// 写满容量后多出的帧丢掉、标 truncated，且不越界写到区域外。
TYPED_TEST(PcmPackTest, OverflowIsDroppedAndMarksTruncated) {
    constexpr std::uint32_t kCapacity = 5;
    std::vector<float> region(2 * kCapacity + 4, kSentinel);  // 末尾 4 个是哨兵
    PlanarPacker<TypeParam> packer(region.data(), kCapacity, 2, false);
    const auto chunk = Interleaved<TypeParam>(8, 2);
    EXPECT_FALSE(packer.Append(chunk.data(), 8));
    EXPECT_TRUE(packer.truncated());
    EXPECT_EQ(packer.frames(), kCapacity);
    for (std::uint32_t i = 0; i < kCapacity; ++i) {
        EXPECT_EQ(region[i], static_cast<float>(i));
        EXPECT_EQ(region[kCapacity + i], static_cast<float>(i + 0.25));
    }
    for (std::size_t i = 2 * kCapacity; i < region.size(); ++i) EXPECT_EQ(region[i], kSentinel);
}

// 恰好写满不算截断，再来一帧才算。
TYPED_TEST(PcmPackTest, AnExactlyFullRegionIsNotTruncatedUntilMoreArrives) {
    std::vector<float> region(4, kSentinel);
    PlanarPacker<TypeParam> packer(region.data(), 4, 1, false);
    const auto chunk = Interleaved<TypeParam>(4, 1);
    EXPECT_TRUE(packer.Append(chunk.data(), 4));
    EXPECT_FALSE(packer.truncated());
    const auto more = Interleaved<TypeParam>(1, 1, 4);
    EXPECT_FALSE(packer.Append(more.data(), 1));
    EXPECT_TRUE(packer.truncated());
    EXPECT_EQ(region[3], 3.0f);
}

TYPED_TEST(PcmPackTest, ConvertSamplesKeepsOrder) {
    const std::vector<TypeParam> src{TypeParam(0.5), TypeParam(-1), TypeParam(0.125)};
    std::vector<float> dst(3, kSentinel);
    ConvertSamples(src.data(), src.size(), dst.data());
    EXPECT_EQ(dst, (std::vector<float>{0.5f, -1.0f, 0.125f}));
}

namespace {

template <class Sample>
void CheckResamplerInput(const std::vector<std::uint32_t>& chunks, std::uint32_t channels, bool expectStreaming = false) {
    std::vector<Sample> output;
    std::vector<std::size_t> blocks;
    ResamplerInput<Sample> input(channels, [&](const Sample* data, std::size_t frames) {
        blocks.push_back(frames);
        output.insert(output.end(), data, data + frames * channels);
        return true;
    });
    std::uint32_t total = 0;
    for (const auto frames : chunks) {
        const auto chunk = Interleaved<Sample>(frames, channels, total);
        ASSERT_TRUE(input.Append(chunk.data(), frames));
        total += frames;
    }
    if (expectStreaming) EXPECT_FALSE(blocks.empty());
    ASSERT_TRUE(input.Finish());
    EXPECT_EQ(output, Interleaved<Sample>(total, channels));
    if (total < fb2k_pcm::kMinResamplerFrames) {
        ASSERT_EQ(blocks.size(), 1u);
        EXPECT_EQ(blocks.front(), total);
    } else {
        for (const auto frames : blocks) EXPECT_GE(frames, fb2k_pcm::kMinResamplerFrames);
    }
}

}  // namespace

TYPED_TEST(PcmPackTest, ResamplerMergesShortFirstMiddleAndLastBlocks) {
    CheckResamplerInput<TypeParam>({1, 1024, 1024}, 2);
    CheckResamplerInput<TypeParam>({1024, 1, 1024}, 6);
    CheckResamplerInput<TypeParam>({1024, 1024, 1}, 2);
    CheckResamplerInput<TypeParam>({1, 0, 1024, 2, 1}, 1);
}

TYPED_TEST(PcmPackTest, ResamplerStreamsLongRunsOfShortBlocksAndOversizedInput) {
    CheckResamplerInput<TypeParam>({1, 1, 1, 1, 1}, 2);
    CheckResamplerInput<TypeParam>(std::vector<std::uint32_t>(16385, 1), 2, true);
    CheckResamplerInput<TypeParam>({16385, 1}, 2, true);
}

TYPED_TEST(PcmPackTest, ResamplerPassesAnIsolatedShortRangeWithoutPadding) {
    CheckResamplerInput<TypeParam>({1}, 2);
    CheckResamplerInput<TypeParam>({1, 1}, 2);
}

TYPED_TEST(PcmPackTest, ResamplerPropagatesRejectionOfTheFinalBlockOnlyOnce) {
    std::size_t calls = 0;
    ResamplerInput<TypeParam> input(1, [&](const TypeParam* data, std::size_t frames) {
        ++calls;
        EXPECT_EQ(frames, 1u);
        EXPECT_EQ(data[0], TypeParam(0.5));
        return false;
    });
    const TypeParam sample = TypeParam(0.5);
    EXPECT_TRUE(input.Append(&sample, 1));
    EXPECT_FALSE(input.Finish());
    EXPECT_FALSE(input.Finish());
    EXPECT_EQ(calls, 1u);
}

TYPED_TEST(PcmPackTest, ResamplerStopsOnRejectionAndDoesNotReplayPendingFrames) {
    std::vector<TypeParam> output;
    ResamplerInput<TypeParam> input(2, [&](const TypeParam* data, std::size_t frames) {
        output.insert(output.end(), data, data + frames * 2);
        return false;
    });
    const auto chunk = Interleaved<TypeParam>(17, 2);
    ASSERT_TRUE(input.Append(chunk.data(), 8));
    ASSERT_TRUE(input.Append(chunk.data() + 16, 1));
    EXPECT_TRUE(output.empty());
    EXPECT_FALSE(input.Append(chunk.data() + 18, 8));
    EXPECT_FALSE(input.Finish());
    EXPECT_FALSE(input.Append(chunk.data(), 8));
    EXPECT_EQ(output, Interleaved<TypeParam>(9, 2));
}

// 从头解码时，start 落在块中间：前面的整块全丢，跨 start 的那块只丢到 start 为止。
TEST(PcmRangeClipper, StartInsideAChunkSkipsExactlyTheFramesBeforeIt) {
    RangeClipper clip(150, 260, 0);
    auto s = clip.Next(100);  // [0, 100)
    EXPECT_EQ(s.skip, 100u);
    EXPECT_EQ(s.take, 0u);
    EXPECT_FALSE(s.done);
    s = clip.Next(100);  // [100, 200)
    EXPECT_EQ(s.skip, 50u);
    EXPECT_EQ(s.take, 50u);
    EXPECT_FALSE(s.done);
    s = clip.Next(100);  // [200, 300)，end 在 260
    EXPECT_EQ(s.skip, 0u);
    EXPECT_EQ(s.take, 60u);
    EXPECT_TRUE(s.done);
    EXPECT_EQ(clip.position(), 300u);
}

// seek 成功后第一块就从 start 开始，没有要丢的帧；不给 end 时一直取到曲目结束。
TEST(PcmRangeClipper, AfterASeekNothingIsSkippedAndNoEndMeansToTheEnd) {
    RangeClipper clip(48000, std::nullopt, 48000);
    auto s = clip.Next(4096);
    EXPECT_EQ(s.skip, 0u);
    EXPECT_EQ(s.take, 4096u);
    EXPECT_FALSE(s.done);
    s = clip.Next(10);
    EXPECT_EQ(s.take, 10u);
    EXPECT_FALSE(s.done);
}

// 区间正好在块边界结束：这块全取、done；区间已结束后再来的块一帧不取。
TEST(PcmRangeClipper, RangeEndingOnAChunkBoundary) {
    RangeClipper clip(0, 200, 0);
    auto s = clip.Next(100);
    EXPECT_EQ(s.take, 100u);
    EXPECT_FALSE(s.done);
    s = clip.Next(100);
    EXPECT_EQ(s.take, 100u);
    EXPECT_TRUE(s.done);
    s = clip.Next(100);
    EXPECT_EQ(s.take, 0u);
    EXPECT_EQ(s.skip, 100u);
    EXPECT_TRUE(s.done);
}
