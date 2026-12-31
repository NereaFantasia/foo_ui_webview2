#include "pch.h"
#include "api/ArtworkReadPath.h"
#include "domain/MediaContextWait.h"
#include "utils/MediaReadPath.h"
#include "utils/PathProtocolScheme.h"
#include <stdexcept>

namespace {
std::string Unpack(const std::string& container, const std::string& entry = "song.flac") {
    return "unpack://zip|" + std::to_string(container.size()) + "|" + container + "|" + entry;
}

auto NoNativeResolution() {
    return [](const std::string&, std::string&) {
        ADD_FAILURE() << "native resolution must not run";
        return false;
    };
}
}

TEST(MediaContextWait, CancelledRequestDoesNotWaitForTheMainThread) {
    media_context::WaitForResult([](std::chrono::milliseconds) {
        ADD_FAILURE() << "cancelled before the first wait";
        return false;
    }, [] { return true; });
}

TEST(MediaContextWait, CancellationDuringAWaitStopsAtTheNextSlice) {
    int waits = 0;
    const auto wait = [&](std::chrono::milliseconds slice) {
        EXPECT_EQ(slice, std::chrono::milliseconds(100));
        ++waits;
        return false;
    };
    media_context::WaitForResult(wait, [&] { return waits != 0; });
    EXPECT_EQ(waits, 1);
}

TEST(MediaContextWait, ResultAndTimeoutEndTheWait) {
    std::chrono::milliseconds elapsed{};
    const auto wait = [&](std::chrono::milliseconds slice) {
        elapsed += slice;
        return elapsed == std::chrono::milliseconds(200);
    };
    media_context::WaitForResult(wait, [] { return false; });
    EXPECT_EQ(elapsed, std::chrono::milliseconds(200));
    elapsed = {};
    media_context::WaitForResult([&](std::chrono::milliseconds slice) {
        elapsed += slice;
        return false;
    }, [] { return false; });
    EXPECT_EQ(elapsed, std::chrono::seconds(30));
}

TEST(ArtworkReadPath, NormalizesOnlyTheSchemeAndPreservesTheSubsong) {
    const std::string input = R"(FILE-RELATIVE://..\音乐\MiXeD.cue|subsong:2)";
    const auto path = artwork_internal::PrepareReadPath(input, [](const std::string& relative, std::string& native) {
        EXPECT_EQ(relative, R"(file-relative://..\音乐\MiXeD.cue|subsong:2)");
        native = R"(E:\音乐\MiXeD.cue|subsong:2)";
        return true;
    });
    ASSERT_TRUE(path.has_value());
    EXPECT_EQ(*path, R"(E:\音乐\MiXeD.cue|subsong:2)");
    EXPECT_EQ(input, R"(FILE-RELATIVE://..\音乐\MiXeD.cue|subsong:2)");
}

TEST(ArtworkReadPath, FailedResolutionDoesNotReadTheOriginalOrAPartialPath) {
    const auto path = artwork_internal::PrepareReadPath(
        "file-relative://song.flac", [](const std::string&, std::string& native) {
            native = R"(E:\partial.flac)";
            return false;
        });
    EXPECT_FALSE(path.has_value());
}

TEST(ArtworkReadPath, LeavesNonPortableTracksAndArchiveEntriesIntact) {
    const std::vector<std::string> paths{
        R"(E:\音乐\a.flac)", R"(file://E:\音乐\a.flac|subsong:1)", R"(\\nas\music\a.flac)",
        "https://example.com/a.flac", "archive://file-relative://album.zip|a.flac",
        Unpack("file-relative://..\\album.zip") + "|subsong:3",
    };
    for (const auto& input : paths) {
        const auto path = artwork_internal::PrepareReadPath(input, NoNativeResolution());
        ASSERT_TRUE(path.has_value());
        EXPECT_EQ(*path, input);
    }
}

TEST(MediaReadPath, PortableArchiveUsesItsPhysicalContainerWithoutChangingTrackIdentity) {
    const std::string container = "file-relative://..\\..\\OST\\专辑.zip";
    const std::string input = Unpack(container, "disc/02.flac") + "|subsong:3";
    const auto before = input;
    unsigned calls = 0;
    const auto result = media_read_path::Resolve(input, [&](const std::string& path, std::string& native) {
        ++calls;
        EXPECT_EQ(path, container);
        native = "E:\\OST\\专辑.zip";
        return true;
    });
    ASSERT_EQ(result.error, nullptr);
    EXPECT_EQ(result.path, "E:\\OST\\专辑.zip|subsong:3");
    EXPECT_EQ(calls, 1u);
    EXPECT_EQ(input, before);
    const auto track = fb2k_paths::SplitSubsongPath(input);
    EXPECT_EQ(track.path, Unpack(container, "disc/02.flac"));
    EXPECT_EQ(track.subsong, 3u);
}

TEST(MediaReadPath, NakedAndNestedPortablePathsShareTheResolver) {
    const std::string relative = "file-relative://..\\Music\\album.zip";
    for (const auto& input : {relative, Unpack(relative), Unpack(Unpack(relative, "inner.zip"))}) {
        unsigned calls = 0;
        const auto result = media_read_path::Resolve(input, [&](const std::string& path, std::string& native) {
            ++calls;
            EXPECT_EQ(path, relative);
            native = "E:\\Music\\album.zip";
            return true;
        });
        ASSERT_EQ(result.error, nullptr) << input;
        EXPECT_EQ(result.path, "E:\\Music\\album.zip");
        EXPECT_EQ(calls, 1u);
    }
}

TEST(MediaReadPath, NativeContainersKeepTraversalAndDeviceTextForTheSafetyPipeline) {
    for (const auto& physical : {"E:\\Music\\a.zip", "C:\\Windows\\a.zip", "E:\\..\\a.zip",
                                 "\\\\nas\\music\\a.zip", "Z:\\a.zip", "\\\\?\\C:\\Windows\\a.zip"}) {
        const auto result = media_read_path::Resolve(Unpack(std::string("file://") + physical), NoNativeResolution());
        ASSERT_EQ(result.error, nullptr);
        EXPECT_EQ(result.path, physical);
    }
    const auto result = media_read_path::Resolve(Unpack("file://E:\\..\\a.zip"), NoNativeResolution());
    EXPECT_TRUE(media_read_path::HasTraversal(result.path));
}

TEST(MediaReadPath, ArchiveEntriesAreNotLocalDirectories) {
    const auto result = media_read_path::Resolve(Unpack("file://E:\\a.zip", "../disc/../../song.flac"), NoNativeResolution());
    ASSERT_EQ(result.error, nullptr);
    EXPECT_EQ(result.path, "E:\\a.zip");
    EXPECT_FALSE(media_read_path::HasTraversal(result.path));
    EXPECT_EQ(media_read_path::Resolve("archive://E:\\a.zip|/song.flac", NoNativeResolution()).path, "E:\\a.zip");
}

TEST(MediaReadPath, MissingFailedThrownOrNonNativeResolutionIsRejected) {
    const std::string input = Unpack("file-relative://..\\a.zip");
    for (const auto* native : {"", "relative\\a.zip", "E:a.zip", "file-relative://a.zip", "https://example.com/a.zip"}) {
        const auto result = media_read_path::Resolve(input, [&](const std::string&, std::string& out) {
            out = native;
            return true;
        });
        ASSERT_NE(result.error, nullptr) << native;
        EXPECT_TRUE(result.path.empty());
    }
    EXPECT_NE(media_read_path::Resolve(input, [](const std::string&, std::string& out) {
        out = "E:\\a.zip";
        return false;
    }).error, nullptr);
    EXPECT_NE(media_read_path::Resolve(input, [](const std::string&, std::string&) -> bool {
        throw std::runtime_error("unavailable");
    }).error, nullptr);
}

TEST(MediaReadPath, MalformedContainersDoNotReachTheNativeResolver) {
    for (const auto* input : {"", "unpack://zip", "unpack://zip|0||a", "unpack://zip|999|x|a",
                              "unpack://zip|-1|x|a", "unpack://zip|999999999999999999999999|x|a"}) {
        const auto result = media_read_path::Resolve(input, NoNativeResolution());
        EXPECT_NE(result.error, nullptr) << input;
    }
    EXPECT_NE(media_read_path::Resolve(Unpack("https://example.com/a.zip"), NoNativeResolution()).error, nullptr);
    EXPECT_NE(media_read_path::Resolve(std::string("E:\\a\0b", 6), NoNativeResolution()).error, nullptr);
}

TEST(MediaReadPath, SubsongTraversalCannotDisappearDuringPortableResolution) {
    for (const auto& input : {std::string("file-relative://..\\a.flac|subsong:..\\..\\Windows"),
                              Unpack("file-relative://..\\a.zip") + "|subsong:2/../Windows"}) {
        const auto result = media_read_path::Resolve(input, NoNativeResolution());
        ASSERT_NE(result.error, nullptr);
        EXPECT_STREQ(result.error, "Path traversal detected");
    }
}

TEST(MediaReadPath, UnreadableSubsongStillUsesTheExistingFallback) {
    const std::string input = "file-relative://..\\a.flac|subsong:abc";
    const auto result = media_read_path::Resolve(input, [](const std::string& path, std::string& out) {
        EXPECT_EQ(path, "file-relative://..\\a.flac");
        out = "E:\\a.flac";
        return true;
    });
    ASSERT_EQ(result.error, nullptr);
    EXPECT_EQ(result.path, "E:\\a.flac|subsong:abc");
    EXPECT_EQ(fb2k_paths::SplitSubsongPath(input).subsong, 0u);
}

TEST(MediaReadPath, ProtocolCaseDoesNotChangeThePhysicalFileName) {
    const auto result = media_read_path::Resolve("FILE-RELATIVE://..\\Music\\MiXeD.flac", [](const std::string& path, std::string& out) {
        EXPECT_EQ(path, "file-relative://..\\Music\\MiXeD.flac");
        out = "E:\\Music\\MiXeD.flac";
        return true;
    });
    ASSERT_EQ(result.error, nullptr);
    EXPECT_EQ(result.path, "E:\\Music\\MiXeD.flac");
    // 其它权限入口继续使用原分类，不跟随媒体读取入口改策略。
    EXPECT_TRUE(path_protocol::IsVirtualOrNetworkProtocol(L"file-relative://..\\Music\\MiXeD.flac"));
}

TEST(MediaReadPath, ResolvedLandingStillCarriesItsSecurityRelevantText) {
    for (const auto* native : {"C:\\Windows\\a.flac", "\\\\localhost\\C$\\Windows\\a.flac",
                               "\\\\?\\C:\\Windows\\a.flac", "E:\\Music\\..\\a.flac"}) {
        const auto result = media_read_path::Resolve("file-relative://..\\a.flac", [&](const std::string&, std::string& out) {
            out = native;
            return true;
        });
        ASSERT_EQ(result.error, nullptr);
        EXPECT_EQ(result.path, native);
    }
}
