#include "pch.h"
#include "compat/fb2k_types.h"
#include "api/SpliceMath.h"
#include "api/TypedApi.h"
#include "api/generated/AudioSchema.h"
#include <barrier>
#include <limits>
#include <thread>

namespace {
using namespace splice_pcm;

TEST(Splice, SeekPastExplainsAnUnpublishedPositionFailureInEitherOrder) {
    for (auto first : {End::Position, End::SeekPast}) {
        std::atomic<End> end{End::Active};
        ASSERT_TRUE(TryFinish(end, first));
        TryFinish(end, first == End::Position ? End::SeekPast : End::Position);
        EXPECT_EQ(end.load(), End::SeekPast);
    }
    for (auto first : {End::Cancelled, End::Chain, End::Finished, End::Stopped, End::NextChanged}) {
        std::atomic<End> end{first};
        EXPECT_FALSE(TryFinish(end, End::SeekPast));
        EXPECT_EQ(end.load(), first);
    }
    std::atomic<End> lost{End::Position};
    EXPECT_FALSE(TryFinish(lost, End::Stopped));
    EXPECT_EQ(lost.load(), End::Position);
}

TEST(Splice, CancellationAndFirstReplacementAreMutuallyExclusive) {
    for (int i = 0; i < 64; ++i) {
        std::atomic<Phase> phase{Phase::Waiting};
        bool started = false;
        std::barrier start(2);
        std::thread dsp([&] { start.arrive_and_wait(); started = LeaveWaiting(phase, Phase::From); });
        start.arrive_and_wait();
        const bool cancelled = LeaveWaiting(phase, Phase::Closed);
        dsp.join();
        EXPECT_NE(started, cancelled);
        EXPECT_EQ(phase.load(), started ? Phase::From : Phase::Closed);
        EXPECT_FALSE(LeaveWaiting(phase, Phase::Closed));
    }
}

TEST(Splice, EmptyQueueOnlyAdvancesInDefaultOrRepeatingPlaylists) {
    using enum playback_order::Index;
    for (auto order : {ORDER_DEFAULT, ORDER_REPEAT_PLAYLIST}) {
        EXPECT_FALSE(NextPlaylistRow(order, 0, 0));
        EXPECT_FALSE(NextPlaylistRow(order, 0, 1));
        EXPECT_FALSE(NextPlaylistRow(order, 3, 3));
        EXPECT_FALSE(NextPlaylistRow(order, SIZE_MAX, 3));
        EXPECT_EQ(NextPlaylistRow(order, 0, 3), 1u);
        EXPECT_EQ(NextPlaylistRow(order, 1, 3), 2u);
    }
    EXPECT_FALSE(NextPlaylistRow(ORDER_DEFAULT, 2, 3));
    EXPECT_EQ(NextPlaylistRow(ORDER_REPEAT_PLAYLIST, 2, 3), 0u);
    for (auto order : {ORDER_REPEAT_TRACK, ORDER_RANDOM, ORDER_SHUFFLE_TRACKS, ORDER_SHUFFLE_ALBUMS, ORDER_SHUFFLE_FOLDERS}) {
        EXPECT_FALSE(NextPlaylistRow(order, 0, 3));
        EXPECT_FALSE(NextPlaylistRow(order, 2, 3));
    }
    EXPECT_FALSE(NextPlaylistRow(SIZE_MAX, 0, 3));
}

TEST(Splice, ChangesOnlyProtectAnUnclaimedSuccessorOnce) {
    EXPECT_EQ(NextStep(Phase::Waiting, Successor::Open, false, false, false), NextAction::Abort);
    EXPECT_EQ(NextStep(Phase::From, Successor::Open, false, true, false), NextAction::Keep);
    EXPECT_EQ(NextStep(Phase::From, Successor::Open, false, false, false), NextAction::Place);
    EXPECT_EQ(NextStep(Phase::From, Successor::Open, false, false, true), NextAction::Fade);
    EXPECT_EQ(NextStep(Phase::From, Successor::Open, true, true, false), NextAction::Fade);
    EXPECT_EQ(NextStep(Phase::From, Successor::Taken, true, false, true), NextAction::Keep);
    EXPECT_EQ(NextStep(Phase::To, Successor::Taken, false, false, false), NextAction::Keep);
    EXPECT_EQ(NextStep(Phase::Draining, Successor::Taken, true, false, true), NextAction::Keep);
}

TEST(Splice, FirstSuccessorDecisionWinsForAllLaterChunks) {
    for (const auto first : {Successor::Original, Successor::Taken}) {
        std::atomic<Successor> choice{Successor::Open};
        EXPECT_TRUE(SelectNext(choice, first));
        EXPECT_FALSE(SelectNext(choice, first == Successor::Original ? Successor::Taken : Successor::Original));
        EXPECT_TRUE(SelectNext(choice, first));
        EXPECT_EQ(choice.load(), first);
    }
}

using Pin = Reservation<char, int>;
using Entries = std::vector<Pin::Item>;
constexpr Pin::Item b{'B', 1, 1}, c{'C', 1, 2}, d{'D', 1, 4};

TEST(Splice, WithdrawOnlyTheHostEntryAndRestoreAPromotedUserEntry) {
    for (const auto& before : {Entries{c, d}, Entries{c, b, d}}) {
        Pin pin;
        auto queue = before;
        EXPECT_FALSE(pin.Withdraw(queue));
        pin.Place(queue, b);
        EXPECT_EQ(queue, (Entries{b, c, d}));
        EXPECT_TRUE(pin.Withdraw(queue));
        EXPECT_EQ(queue, before);
        EXPECT_FALSE(pin.Withdraw(queue));
        EXPECT_TRUE(pin.placed);
    }
}

TEST(Splice, UserRequeueAfterWithdrawalIsNotOwnedByThePlan) {
    Pin pin;
    Entries queue{c};
    pin.Place(queue, b);
    queue.erase(queue.begin());
    EXPECT_FALSE(pin.Withdraw(queue));
    queue.push_back(b);
    EXPECT_FALSE(pin.Withdraw(queue));
    EXPECT_EQ(queue, (Entries{c, b}));
}

TEST(Splice, NeverWithdrawAnotherOccurrenceAfterAdvance) {
    Pin pin;
    Entries queue{c};
    pin.Place(queue, b);
    pin.ticket.reset();
    EXPECT_FALSE(pin.Withdraw(queue));
    EXPECT_EQ(queue, (Entries{b, c}));
}

TEST(Splice, AQueueEditRequiresTheSamePlaylistRowAndTrackAtTheHead) {
    for (const auto& head : {Pin::Item{'B', 2, 1}, Pin::Item{'B', 1, 3}, Pin::Item{'A', 1, 1}, c}) {
        Pin pin;
        Entries queue{c};
        pin.Place(queue, b);
        queue.insert(queue.begin(), head);
        pin.queueChanged = true;
        pin.Observe(queue);
        EXPECT_FALSE(pin.Withdraw(queue));
        EXPECT_EQ(queue, (Entries{head, b, c}));
        queue.erase(queue.begin());
        EXPECT_FALSE(pin.Withdraw(queue));
    }
}

TEST(Splice, SilentPlaylistEditsUpdateTheTicketBeforeTheNextQueueEdit) {
    for (const auto& head : {Pin::Item{'B', 1, 0}, Pin::Item{'B', 0, SIZE_MAX}}) {
        Pin pin;
        Entries queue{c};
        pin.Place(queue, b);
        queue.front() = head;
        pin.Observe(queue);
        queue.push_back(d);
        pin.queueChanged = true;
        EXPECT_TRUE(pin.Withdraw(queue));
        EXPECT_EQ(queue, (Entries{c, d}));
    }
}

TEST(Splice, APromotedEntryPrecedesTheFirstSurvivingFollowerByTrackOrGoesLast) {
    const Pin::Item otherB{'B', 1, 3}, movedD{'D', 2, 0}, e{'E', 1, 5}, f{'F', 1, 6};
    for (const bool keepD : {true, false}) {
        Pin pin;
        Entries queue{c, otherB, b, e, d};
        pin.Place(queue, b);
        queue = keepD ? Entries{b, otherB, movedD, f} : Entries{b, otherB, f};
        pin.queueChanged = true;
        EXPECT_TRUE(pin.Withdraw(queue));
        EXPECT_EQ(queue, (keepD ? Entries{otherB, b, movedD, f} : Entries{otherB, f, b}));
    }
}

TEST(Splice, OnlyTheExpectedNextAttemptCanConsumeB) {
    EXPECT_EQ(TrackChange(Phase::Waiting, 40, 41, true), End::Replaced);
    EXPECT_EQ(TrackChange(Phase::From, 40, 41, true), End::Replaced);
    EXPECT_EQ(TrackChange(Phase::To, 40, 41, true), End::Active);
    EXPECT_EQ(TrackChange(Phase::Draining, 40, 41, true), End::Active);
    EXPECT_EQ(TrackChange(Phase::To, 40, 42, true), End::Replaced);
    EXPECT_EQ(TrackChange(Phase::Draining, 40, 42, false), End::Finished);
    EXPECT_EQ(TrackChange(Phase::Draining, 40, 42, true), End::Finished);
    EXPECT_EQ(TrackChange(Phase::To, 40, 41, false), End::NextChanged);
}

TEST(Splice, DecodedPcmDefinesTheFormatAndTheUploadRateDefinesTheTimeline) {
    for (const auto hz : {88200u, 176400u}) {
        EXPECT_TRUE(MatchesFormat(hz, 2, hz));
        EXPECT_FALSE(MatchesFormat(hz, 1, hz));
        EXPECT_FALSE(MatchesFormat(hz, 6, hz));
        EXPECT_FALSE(MatchesFormat(hz, 2, 48000));
        EXPECT_EQ(At(2.5, hz), hz * 5 / 2);
    }
}

TEST(Splice, ASourceRateChangeTakesPrecedenceOverTheUploadFormat) {
    for (const auto hz : {44100u, 176400u}) {
        EXPECT_EQ(SourceFormat(2822400, hz, 2, hz), End::UnsupportedSource);
        EXPECT_EQ(SourceFormat(2822400, hz, 2, 48000), End::UnsupportedSource);
        EXPECT_EQ(SourceFormat(hz, hz, 2, 48000), End::Mismatch);
        EXPECT_EQ(SourceFormat(hz, hz, 1, hz), End::Mismatch);
        EXPECT_EQ(SourceFormat(hz, hz, 2, hz), End::Active);
    }
}

TEST(Splice, SecondsUseNearestFrameAndRejectBadValues) {
    EXPECT_EQ(At(260, 44100), 11466000);
    EXPECT_EQ(At(35, 48000), 1680000);
    EXPECT_EQ(At(.006, 44100), 265);
    EXPECT_EQ(At(.020, 44100), 882);
    EXPECT_EQ(At(.5 / 44100, 44100), 1);
    EXPECT_FALSE(At(-1, 44100));
    EXPECT_FALSE(At(1, 0));
    EXPECT_FALSE(At(std::numeric_limits<double>::quiet_NaN(), 44100));
    EXPECT_FALSE(At(1e300, 44100));
}

TEST(Splice, ConvertingTheReturnJoinKeepsTimeLevelAndDropsWhatTheSegmentCannotHold) {
    const auto tone = [](unsigned rate, double hz) {
        std::vector<float> stereo;
        for (int i = 0; i < 4000; ++i) {
            const double phase = 2 * 3.14159265358979323846 * hz * i / rate;
            stereo.push_back(static_cast<float>(.5 * std::sin(phase)));
            stereo.push_back(static_cast<float>(.5 * std::cos(phase)));
        }
        return stereo;
    };
    for (const auto& [from, to] : {std::pair{48000u, 44100u}, {44100u, 48000u}, {96000u, 44100u}, {44100u, 96000u}}) {
        const auto source = tone(from, 1000);
        for (int i = 0; i < 300; ++i) {
            const double position = 1000.25 + static_cast<double>(i) * from / to;
            const double phase = 2 * 3.14159265358979323846 * 1000 * position / from;
            ASSERT_NEAR(SampleAt(source, position, 0, from, to), .5 * std::sin(phase), 1e-4);
            ASSERT_NEAR(SampleAt(source, position, 1, from, to), .5 * std::cos(phase), 1e-4);
        }
    }
    const auto high = tone(96000, 30000);
    for (int i = 0; i < 300; ++i) EXPECT_LT(std::abs(SampleAt(high, 1000 + i * 96.0 / 44.1, 0, 96000, 44100)), 1e-3);
    EXPECT_EQ(Rescale(132300, 44100, 44100), 132300);
    EXPECT_EQ(Rescale(44100, 44100, 48000), 48000);
    EXPECT_EQ(Rescale(1, 96000, 44100), 0);
}

TEST(Splice, EveryMixedFrameLeavesBeforeTheReturnAtAnyPairOfRates) {
    for (const auto& [rate, next] : {std::pair{44100u, 48000u}, {48000u, 44100u}, {96000u, 44100u}, {44100u, 192000u}}) {
        for (const Frame block : {1, 441, 4096, 262144}) {
            const Frame total = 2 * rate, mark = rate, enter = 3 * Frame{next} / 2;
            const Frame begin = enter - Rescale(total - mark, rate, next);
            Frame segment = mark;
            for (Frame start = 0; start < enter; start += block) {
                const auto count = std::min(block, enter - start);
                segment += Pace(total - segment, enter - start, count, begin - start);
                // B 在换曲点之前的内容已由片段播过，消耗它时不输出
                if (start + count <= begin) ASSERT_EQ(segment, mark);
            }
            EXPECT_EQ(segment, total);
        }
    }
}

// 按 SpliceDsp 的步骤走完一次过渡，返回各块的帧数。负数表示块内是 B 的采样率
std::vector<Frame> OutputBlocks(unsigned rate, unsigned next, Frame block, Frame rest, Frame mark, Frame total,
                                Frame enter, Frame missing, Frame& played) {
    std::vector<Frame> blocks;
    const Frame begin = enter - Rescale(total - mark, rate, next);
    Frame segment = 0;
    for (Frame start = 0; start < rest - missing; start += block) {
        const auto input = std::min(block, rest - missing - start);
        const auto count = FillChunk(Pace(mark - segment, rest - start, input), mark - segment, 0, input);
        EXPECT_LE(count, input);
        blocks.push_back(count);
        segment += count;
    }
    if (segment < mark) {
        const auto count = std::max(mark - segment, MinChunk);
        blocks.push_back(count);
        segment += count;
    }
    Frame start = 0;
    for (; start + block <= enter; start += block) {
        const auto remaining = total - segment;
        const auto count = FillChunk(Pace(remaining, enter - start, block, begin - start), remaining, 0,
                                     rate == next ? block : remaining);
        blocks.push_back(count);
        segment += count;
    }
    const Frame skip = enter - start;
    if (rate == next) {
        const auto count = std::min(total - segment, skip);
        blocks.push_back(count + block - skip);
        segment += count;
    } else {
        const auto back = std::clamp<Frame>(MinChunk - (block - skip), 0, skip);
        blocks.push_back(total - segment - Rescale(back, next, rate));
        segment += blocks.back();
        blocks.push_back(-(block - skip + back));
    }
    played = segment;
    return blocks;
}

TEST(Splice, NoOutputBlockIsTooShortForTheResampler) {
    for (const auto& [rate, next] : {std::pair{44100u, 44100u}, {44100u, 48000u}, {48000u, 44100u}, {192000u, 44100u}}) {
        for (const Frame block : {441, 1024, 1152, 4096}) {
            for (const Frame rest : {2205, 44100, 156555, 2866500}) {
                for (const Frame mark : {300, 1025, 2205}) {
                    for (Frame shift = 0; shift < block; shift += shift < 8 || shift > block - 8 ? 1 : 97) {
                        const Frame total = mark + 9000, enter = Rescale(9000, rate, next) + shift;
                        for (const Frame missing : {0, 1, 2, 3}) {
                            Frame played = 0;
                            for (const auto frames : OutputBlocks(rate, next, block, rest, mark, total, enter, missing, played)) {
                                ASSERT_TRUE(!frames || std::abs(frames) >= MinChunk)
                                    << frames << ' ' << rate << ' ' << next << ' ' << block << ' ' << rest << ' ' << mark << ' ' << shift << ' ' << missing;
                            }
                            if (rate == next) ASSERT_EQ(played, total);
                            else ASSERT_GE(played, total - Rescale(MinChunk, next, rate));
                        }
                    }
                }
            }
        }
    }
}

TEST(Splice, FillingAChunkNeverTakesMoreThanItMay) {
    EXPECT_EQ(FillChunk(1, 5000, 0, 1024), 3);
    EXPECT_EQ(FillChunk(0, 5000, 0, 1024), 0);
    EXPECT_EQ(FillChunk(1, 5000, 1, 1023), 2);
    EXPECT_EQ(FillChunk(1, 5000, 500, 524), 1);
    EXPECT_EQ(FillChunk(1000, 1002, 0, 1024), 1002);
    EXPECT_EQ(FillChunk(1024, 1025, 0, 1024), 1024);
    EXPECT_EQ(FillChunk(1, 2, 0, 1024), 0);
    EXPECT_EQ(FillChunk(2, 5000, 0, 2), 0);
}

TEST(Splice, NeitherSideNeedsMoreFramesThanTheInputChunkHolds) {
    for (const Frame block : {1, 15, 257, 441, 1024, 4096, 24000, 47104, 262144}) {
        for (const Frame length : {48000, 72000, 178913}) {
            for (const Frame lead : {Frame{0}, length - 48000}) {
                Frame left = length, out = 48000;
                while (left > 0) {
                    const auto step = std::min(left, block);
                    const auto emit = Pace(out, left, step, lead - (length - left));
                    ASSERT_GE(emit, 0);
                    ASSERT_LE(emit, step);
                    ASSERT_LE(emit, out);
                    out -= emit;
                    left -= step;
                    if (lead) EXPECT_EQ(out, std::min<Frame>(left, 48000));
                }
                EXPECT_EQ(out, 0);
            }
        }
    }
}

TEST(Splice, EstimatedLengthCanLeaveSamplesAtTheBoundaryOrExcessSourceFrames) {
    constexpr Frame mark = 11025;
    for (const Frame length : {47855, 212591, 385391}) {
        Frame segment = 0;
        for (Frame start = 33075; start < 212591; start += 1152) {
            const auto count = std::min<Frame>(1152, 212591 - start);
            const auto emit = Pace(mark - segment, length - start, count);
            EXPECT_LE(emit, count);
            EXPECT_LE(emit, mark - segment);
            if (start >= length) EXPECT_EQ(emit, 0);
            segment += emit;
        }
        if (length > 212591) EXPECT_GT(mark - segment, 4096);
        else EXPECT_EQ(segment, mark);
    }
}

TEST(Splice, SeekOnlyRearmsBeforeTheCut) {
    EXPECT_EQ(OnSeek(Phase::Waiting, true, 20, 30), SeekAction::Relocate);
    EXPECT_EQ(OnSeek(Phase::Waiting, true, 30, 30), SeekAction::Past);
    EXPECT_EQ(OnSeek(Phase::From, true, 10, 30), SeekAction::Relocate);
    EXPECT_EQ(OnSeek(Phase::To, true, 10, 30), SeekAction::Relocate);
    EXPECT_EQ(OnSeek(Phase::Draining, true, 10, 30), SeekAction::Relocate);
    EXPECT_EQ(OnSeek(Phase::Draining, true, 30, 30), SeekAction::Past);
    EXPECT_EQ(OnSeek(Phase::To, false, 10, 30), SeekAction::Abort);
    EXPECT_EQ(OnSeek(Phase::Draining, false, 10, 30), SeekAction::Abort);
}

TEST(Splice, ReturnRequiresTheRightInstanceFormatAndFrame) {
    EXPECT_FALSE(MayResume(Phase::From, true, true, 10, 2, 10));
    EXPECT_FALSE(MayResume(Phase::To, false, true, 10, 2, 10));
    EXPECT_FALSE(MayResume(Phase::To, true, false, 10, 2, 10));
    EXPECT_FALSE(MayResume(Phase::To, true, true, 8, 2, 10));
    EXPECT_TRUE(MayResume(Phase::To, true, true, 9, 2, 10));
    EXPECT_TRUE(MayResume(Phase::To, true, true, 10, 2, 10));
}

TEST(Splice, ANewOrRebuiltDspMustLocateItsOwnInput) {
    InputPosition cursor;
    cursor.Advance(4096);
    EXPECT_FALSE(cursor.Known());
    cursor.LocateAt(90112);
    cursor.Advance(1024);
    EXPECT_TRUE(cursor.Known());
    EXPECT_EQ(cursor.FrameIndex(), 91136);
    cursor = InputPosition{};
    EXPECT_FALSE(cursor.Known());
    EXPECT_FALSE(cursor.AwaitingSeek());
}

TEST(Splice, NewTrackStartsAtZeroAndIdleChunksAdvanceTheSource) {
    InputPosition cursor;
    cursor.NextTrack();
    ASSERT_TRUE(cursor.Known());
    EXPECT_EQ(cursor.FrameIndex(), 0);
    cursor.Advance(264600);
    cursor.Advance(4096);
    cursor.Advance(1024);
    EXPECT_EQ(cursor.FrameIndex(), 269720);
    cursor.NextTrack();
    EXPECT_EQ(cursor.FrameIndex(), 0);
}

TEST(Splice, SeekCountsOnlyFramesPassedSinceTheLastFlush) {
    InputPosition cursor;
    cursor.LocateAt(118327);
    cursor.Flush();
    EXPECT_FALSE(cursor.Known());
    EXPECT_TRUE(cursor.AwaitingSeek());
    cursor.Advance(1024);
    cursor.Advance(512);
    cursor.SeekTo(28665);
    EXPECT_TRUE(cursor.Known());
    EXPECT_EQ(cursor.FrameIndex(), 30201);
    cursor.Flush();
    cursor.Advance(100);
    cursor.Flush();
    cursor.SeekTo(750);
    EXPECT_EQ(cursor.FrameIndex(), 750);
    cursor.Flush();
    cursor.NextTrack();
    EXPECT_FALSE(cursor.AwaitingSeek());
    EXPECT_EQ(cursor.FrameIndex(), 0);
}

TEST(Splice, OnlyOneExactMatchOfBothChannelsOver128FramesIsUsable) {
    std::vector<float> samples(1024);
    EXPECT_FALSE(Locate(samples, samples.data(), 128));
    for (size_t i = 0; i < samples.size(); ++i) samples[i] = static_cast<float>(i);
    ASSERT_EQ(Locate(samples, samples.data() + 36, 128), 18);
    EXPECT_FALSE(Locate(samples, samples.data() + 36, 127));
    EXPECT_FALSE(Locate(samples, samples.data() + 35, 128));
    std::copy_n(samples.begin() + 36, 256, samples.begin() + 768);
    EXPECT_FALSE(Locate(samples, samples.data() + 36, 128));
    samples.back() += 1;
    EXPECT_EQ(Locate(samples, samples.data() + 36, 129), 18);
    EXPECT_EQ(Locate(samples, samples.data() + 768, 128), 384);
    LocationAttempts attempts;
    for (unsigned i = 0; i < 5; ++i) EXPECT_FALSE(attempts.ExhaustedAfterMiss());
    EXPECT_TRUE(attempts.ExhaustedAfterMiss());
}

TEST(Splice, BothTrackMembersRequireMediaReadAndErrorsStayScoped) {
    const auto specs = api::PathSecuritySpecsOf<api::audio::CommitSpliceParams>(Reason(End::Invalid));
    ASSERT_EQ(specs.size(), 2u);
    EXPECT_EQ(specs[0].paramKey, "from");
    EXPECT_EQ(specs[1].paramKey, "to");
    for (const auto& spec : specs) {
        EXPECT_EQ(spec.level, SecurityLevel::MediaRead);
        EXPECT_EQ(spec.nestedKey, "path");
        EXPECT_FALSE(spec.isArray);
        EXPECT_FALSE(spec.skipInvalid);
        EXPECT_EQ(spec.validationReason, "invalid-params");
    }

    api::audio::BeginSpliceParams parsed;
    json raw{{"frames", MaxFrames}, {"channels", 2}, {"sampleRate", 48000}};
    EXPECT_FALSE(api::ParseForCaller(raw, parsed, Reason(End::Invalid)));
    raw["frames"] = MaxFrames + 1;
    const auto failure = api::ParseForCaller(raw, parsed, Reason(End::Invalid));
    if (!failure) FAIL() << "An upload past the frame limit must fail";
    EXPECT_EQ(failure->at("code"), "INVALID_PARAMS");
    EXPECT_EQ(failure->at("details").at("reason"), "invalid-params");
    EXPECT_EQ(failure->at("error"), "frames is out of range");
    const auto plain = api::ParseForCaller(raw, parsed, {});
    if (!plain) FAIL() << "The frame limit is independent of error reporting";
    EXPECT_EQ(plain->at("error"), "frames is out of range");
    EXPECT_FALSE(plain->contains("details"));
}

TEST(Splice, ParserChecksCutAndReturnAndRejectsExtraKeys) {
    api::audio::CommitSpliceParams parsed;
    json request{
        {"id", "12"},
        {"from", {{"path", "A"}, {"leaveAt", 2.0}}},
        {"to", {{"path", "B"}, {"enterAt", 1.0}}},
    };
    std::string error;
    ASSERT_TRUE(FromJson(request, parsed, error)) << error;
    EXPECT_DOUBLE_EQ(parsed.from.leaveAt, 2);
    EXPECT_DOUBLE_EQ(parsed.to.enterAt, 1);
    EXPECT_FALSE(parsed.allowRateChange);
    request["allowRateChange"] = true;
    ASSERT_TRUE(FromJson(request, parsed, error)) << error;
    EXPECT_TRUE(parsed.allowRateChange);
    request["from"]["leaveAt"] = "3";
    EXPECT_FALSE(FromJson(request, parsed, error));
    EXPECT_EQ(error, "from.leaveAt must be a number");
    request["from"]["leaveAt"] = 3.0;
    request["to"]["extra"] = 0;
    EXPECT_FALSE(FromJson(request, parsed, error));
    EXPECT_EQ(error, "unknown parameter 'to.extra'");
}

TEST(Splice, InternalOutcomesShareThePublicReason) {
    EXPECT_STREQ(Reason(End::Seek), "seek");
    EXPECT_STREQ(Reason(End::SeekPast), Reason(End::Seek));
    EXPECT_STREQ(Reason(End::EarlyEnd), "source-ended");
    EXPECT_STREQ(Reason(End::Format), Reason(End::EarlyEnd));
    EXPECT_STREQ(Reason(End::NextChanged), "next-changed");
    EXPECT_STREQ(Reason(End::Mismatch), "format-mismatch");
    EXPECT_STREQ(Reason(End::Invalid), "invalid-params");
    EXPECT_STREQ(Reason(End::Active), "");
    EXPECT_STREQ(Reason(End::Finished), "");
}

TEST(Splice, PreparationSkipsInvalidCutsAndUsesTheSameFrameBoundaryAsPublication) {
    EXPECT_FALSE(PendingCut(std::numeric_limits<double>::quiet_NaN(), 44100, 6));
    EXPECT_FALSE(PendingCut(-.1, 44100, 6));
    EXPECT_FALSE(PendingCut(1e300, 44100, 6));
    EXPECT_FALSE(PendingCut(6, 44100, 6));
    EXPECT_FALSE(PendingCut(6.1, 44100, 6));
    EXPECT_EQ(PendingCut(.5, 44100, 0), 22050);
    EXPECT_EQ(PendingCut(.5, 44100, 6), 22050);
    EXPECT_FALSE((PlaybackProgress{22049, 22050}.PastCut(22050)));
    EXPECT_TRUE((PlaybackProgress{22049, 22051}.PastCut(22050)));
    EXPECT_TRUE((PlaybackProgress{22050, 22050}.PastCut(22050)));
    EXPECT_TRUE((PlaybackProgress{0, 0}.PastCut(0)));
}

TEST(Splice, PublicationRechecksPendingWorkAndHonorsTheFirstInterruption) {
    EXPECT_EQ(PreparationState{}.Check(), End::Active);
    EXPECT_EQ(PreparationState{.sameDocument = false}.Check(), End::Cancelled);
    EXPECT_EQ(PreparationState{.playing = false}.Check(), End::Stopped);
    EXPECT_EQ(PreparationState{.sameTrack = false}.Check(), End::Replaced);
    EXPECT_EQ(PreparationState{.sameNext = false}.Check(), End::NextChanged);
    EXPECT_EQ(PreparationState{.sameChain = false}.Check(), End::Chain);
    EXPECT_EQ(PreparationState{.jitActive = true}.Check(), End::Jit);
    PreparationState status{.interrupted = End::Cancelled, .playing = false, .sameNext = false};
    EXPECT_EQ(status.Check(), End::Cancelled);
    status.interrupted = End::Replaced;
    EXPECT_EQ(status.Check(), End::Replaced);

    PreparationState late{.interrupted = End::Seek, .sameDocument = false, .playing = false, .sameTrack = false,
                          .late = true, .sameNext = false, .sameChain = false, .jitActive = true};
    EXPECT_EQ(late.Check(), End::Seek);
    late.interrupted = End::Active;
    EXPECT_EQ(late.Check(), End::Cancelled);
    late.sameDocument = true;
    EXPECT_EQ(late.Check(), End::Stopped);
    late.playing = true;
    EXPECT_EQ(late.Check(), End::Replaced);
    late.sameTrack = true;
    EXPECT_EQ(late.Check(), End::Late);
    late.jitActive = false;
    EXPECT_EQ(late.Check(), End::Late);
    late.sameNext = true;
    EXPECT_EQ(late.Check(), End::Late);
    late.late = false;
    EXPECT_EQ(late.Check(), End::Chain);
}

TEST(Splice, EarlyInsertionNeverAssumesThatStartupResumeStartsAtZero) {
    EXPECT_FALSE(PlaybackStart(false, false, false).insert);
    EXPECT_FALSE(PlaybackStart(false, false, false).startsAtZero);
    EXPECT_TRUE(PlaybackStart(true, false, false).insert);
    EXPECT_TRUE(PlaybackStart(true, false, false).startsAtZero);
    EXPECT_TRUE(PlaybackStart(true, false, true).insert);
    EXPECT_FALSE(PlaybackStart(true, false, true).startsAtZero);
    EXPECT_FALSE(PlaybackStart(true, true, false).insert);
    EXPECT_TRUE(PlaybackStart(false, true, false).startsAtZero);
    EXPECT_FALSE(PlaybackStart(false, true, true).startsAtZero);
}
} // namespace
