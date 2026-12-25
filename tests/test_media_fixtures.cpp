#include "pch.h"
#include "compat/fb2k_types.h"
#include "media/ContainerInfo.h"
#include "media/ContainerReader.h"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <map>
#include <memory>
#include <sstream>

TEST(MediaFixtures, EncodedMp4AndMatroskaMatchFfprobeMetadata) {
    for (const auto* extension : {"mp4", "mkv"}) {
        const auto path = std::filesystem::path(__FILE__).parent_path() / "fixtures" / "media" /
            (std::string("av-subtitle.") + extension);
        std::ifstream input(path, std::ios::binary);
        ASSERT_TRUE(input.good()) << path.string();
        const std::vector<std::uint8_t> data((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
        const auto info = media::InspectContainer(data.size(), [&](std::uint64_t offset, std::size_t length) {
            return std::vector<std::uint8_t>(data.begin() + static_cast<std::size_t>(offset), data.begin() + static_cast<std::size_t>(offset) + length);
        });
        SCOPED_TRACE(extension);
        ASSERT_TRUE(info.recognized);
        ASSERT_EQ(info.tracks.size(), 3u);
        EXPECT_EQ(info.tracks[0].type, "video");
        EXPECT_EQ(info.tracks[0].width, 32);
        EXPECT_EQ(info.tracks[0].height, 24);
        EXPECT_EQ(info.tracks[0].frameRate, 25);
        EXPECT_TRUE(info.tracks[0].codecs.has_value());
        EXPECT_EQ(info.tracks[1].type, "audio");
        EXPECT_EQ(info.tracks[1].channels, 2);
        EXPECT_EQ(info.tracks[1].sampleRate, 48000);
        EXPECT_EQ(info.tracks[1].language, "jpn");
        EXPECT_EQ(info.tracks[1].codecs, "mp4a.40.2");
        EXPECT_EQ(info.tracks[2].type, "subtitle");
        if (std::string_view(extension) == "mkv") {
            EXPECT_NEAR(*info.duration, 0.421, 0.00001);
            ASSERT_EQ(info.attachments.size(), 1u);
            EXPECT_EQ(info.attachments[0].name, "fixture.txt");
            EXPECT_EQ(info.attachments[0].mimeType, "text/plain");
        } else EXPECT_NEAR(*info.duration, 0.4, 0.00001);
    }
}

TEST(MediaFixtures, EncodedChaptersMatchFfprobe) {
    for (const auto* extension : {"m4a", "mka"}) {
        const auto path = std::filesystem::path(__FILE__).parent_path() / "fixtures" / "media" /
            (std::string("chapters.") + extension);
        std::ifstream input(path, std::ios::binary);
        ASSERT_TRUE(input.good()) << path.string();
        const std::vector<std::uint8_t> data((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
        const auto info = media::InspectContainer(data.size(), [&](std::uint64_t offset, std::size_t length) {
            return std::vector<std::uint8_t>(data.begin() + static_cast<std::size_t>(offset), data.begin() + static_cast<std::size_t>(offset) + length);
        });
        SCOPED_TRACE(extension);
        ASSERT_TRUE(info.recognized);
        ASSERT_TRUE(info.chapters.has_value());
        ASSERT_EQ(info.chapters->size(), 3u);
        const char* titles[] = {"Alpha", "Beta", "第三章"};
        for (std::size_t i = 0; i < 3; ++i) {
            const auto& chapter = (*info.chapters)[i];
            EXPECT_NEAR(chapter.start, i * 0.5, 0.000001);
            ASSERT_TRUE(chapter.end.has_value());
            EXPECT_NEAR(*chapter.end, i * 0.5 + 0.5, 0.000001);
            EXPECT_EQ(chapter.title, titles[i]);
            EXPECT_FALSE(chapter.edition.has_value());
        }
        // MP4 的章节文本轨不是字幕；ffprobe 同样把它归为 data。
        if (std::string_view(extension) == "m4a") {
            ASSERT_EQ(info.tracks.size(), 2u);
            EXPECT_EQ(info.tracks[1].type, "other");
        } else ASSERT_EQ(info.tracks.size(), 1u);
    }
}

// 两份样本只在码流 VUI 里标色彩，没有 colr；btrt 平均码率为 0。期望值取自 ffprobe
TEST(MediaFixtures, EncodedVuiColourAndSampleSizeBitrateMatchFfprobe) {
    struct Expected { const char* name; std::int64_t primaries, transfer, matrix, bitrate; };
    for (const auto& expected : {Expected{"vui-avc.mp4", 1, 1, 1, 16840}, Expected{"vui-hevc.mp4", 9, 16, 9, 3260}}) {
        const auto path = std::filesystem::path(__FILE__).parent_path() / "fixtures" / "media" / expected.name;
        std::ifstream input(path, std::ios::binary);
        ASSERT_TRUE(input.good()) << path.string();
        const std::vector<std::uint8_t> data((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
        const auto info = media::InspectContainer(data.size(), [&](std::uint64_t offset, std::size_t length) {
            return std::vector<std::uint8_t>(data.begin() + static_cast<std::size_t>(offset), data.begin() + static_cast<std::size_t>(offset) + length);
        });
        SCOPED_TRACE(expected.name);
        ASSERT_TRUE(info.recognized);
        ASSERT_EQ(info.tracks.size(), 1u);
        const auto& track = info.tracks[0];
        EXPECT_EQ(track.colorPrimaries, expected.primaries);
        EXPECT_EQ(track.colorTransfer, expected.transfer);
        EXPECT_EQ(track.colorMatrix, expected.matrix);
        EXPECT_EQ(track.fullRange, false);
        EXPECT_EQ(track.bitrate, expected.bitrate);
    }
}

// subtitles-*.srt 与 .ass 是 ffmpeg 用 -c:s copy（MP4 转 srt）从样本导出的结果，宿主的输出应与之逐字节相同
TEST(MediaFixtures, EmbeddedSubtitlesMatchFfmpegExports) {
    const auto directory = std::filesystem::path(__FILE__).parent_path() / "fixtures" / "media";
    const auto load = [&directory](const char* name) {
        std::ifstream input(directory / name, std::ios::binary);
        EXPECT_TRUE(input.good()) << name;
        return std::vector<std::uint8_t>((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
    };
    struct Expected { const char* file; const char* track; const char* format; const char* exported; };
    for (const auto& expected : {Expected{"subtitles.mkv", "2", "srt", "subtitles-mkv.srt"}, Expected{"subtitles.mkv", "3", "ass", "subtitles-mkv.ass"},
                                 Expected{"subtitles.mp4", "2", "srt", "subtitles-mp4.srt"}}) {
        SCOPED_TRACE(expected.exported);
        const auto data = load(expected.file);
        const auto exported = load(expected.exported);
        const auto tracks = media::ReadSubtitleTracks(data.size(), [&data](std::uint64_t offset, std::size_t length) {
            return std::vector<std::uint8_t>(data.begin() + static_cast<std::ptrdiff_t>(offset), data.begin() + static_cast<std::ptrdiff_t>(offset + length));
        }, expected.track);
        ASSERT_TRUE(tracks.contains(expected.track));
        EXPECT_EQ(tracks.at(expected.track).format, expected.format);
        EXPECT_EQ(tracks.at(expected.track).text, std::string(exported.begin(), exported.end()));
    }
}

namespace {
std::uint32_t Crc32(const std::uint8_t* data, std::size_t size) {
    std::uint32_t crc = 0xffffffffu;
    for (std::size_t i = 0; i < size; ++i) {
        crc ^= data[i];
        for (int bit = 0; bit < 8; ++bit) crc = (crc >> 1) ^ (0xedb88320u & (0u - (crc & 1u)));
    }
    return ~crc;
}

std::vector<std::uint8_t> LoadFixture(const char* name) {
    std::ifstream input(std::filesystem::path(__FILE__).parent_path() / "fixtures" / "media" / name, std::ios::binary);
    EXPECT_TRUE(input.good()) << name;
    return std::vector<std::uint8_t>((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
}

media::ContainerRead ReadFrom(const std::vector<std::uint8_t>& data) {
    return [&data](std::uint64_t offset, std::size_t length) {
        return std::vector<std::uint8_t>(data.begin() + static_cast<std::ptrdiff_t>(offset), data.begin() + static_cast<std::ptrdiff_t>(offset + length));
    };
}

std::string KeyframeFailure(const char* file, std::string_view trackId) {
    const auto data = LoadFixture(file);
    try {
        media::ReadKeyframes(data.size(), ReadFrom(data), trackId);
    } catch (const media::TrackUnavailable& error) {
        return error.code;
    }
    return "available";
}
}

// 期望值是 ffprobe 列出的带 K 标志的包：显示时间、字节数与包数据的 CRC32，见 fixtures/media/README.md。
// 覆盖 MP4 的 B 帧与编辑列表、Matroska 的 Cues 与无 Cues 扫描、WebM 的 VP9
TEST(MediaFixtures, KeyframesMatchFfprobePackets) {
    std::map<std::string, std::string> descriptions;
    for (const auto* file : {"keyframes.mp4", "keyframes.mkv", "keyframes-nocues.mkv", "keyframes.webm"}) {
        SCOPED_TRACE(file);
        const auto data = LoadFixture(file);
        const auto result = media::ReadKeyframes(data.size(), ReadFrom(data), {});
        const auto csv = LoadFixture((std::string(file) + ".keyframes.csv").c_str());
        std::istringstream lines(std::string(csv.begin(), csv.end()));
        std::size_t index = 0;
        for (std::string line; std::getline(lines, line);) {
            if (line.empty()) continue;
            double time = 0;
            std::size_t size = 0;
            unsigned crc = 0;
            ASSERT_EQ(sscanf_s(line.c_str(), "%lf,%zu,%x", &time, &size, &crc), 3) << line;
            ASSERT_LT(index, result.keyframes.size());
            const auto& frame = result.keyframes[index++];
            EXPECT_NEAR(frame.time, time, 1e-6);
            ASSERT_EQ(static_cast<std::size_t>(frame.size), size);
            ASSERT_LE(static_cast<std::size_t>(frame.offset + frame.size), data.size());
            EXPECT_EQ(Crc32(data.data() + frame.offset, size), crc);
        }
        EXPECT_EQ(index, result.keyframes.size());
        EXPECT_EQ(result.trackId, "1");
        descriptions[file] = result.description.value_or("");
        if (std::string_view(file) == "keyframes.webm") EXPECT_EQ(result.codec, "vp09.00.10.08");
        else EXPECT_TRUE(result.codec.starts_with("avc1.64")) << result.codec;
    }
    EXPECT_FALSE(descriptions["keyframes.mp4"].empty());
    EXPECT_EQ(descriptions["keyframes.mkv"], descriptions["keyframes.mp4"]);
    EXPECT_EQ(descriptions["keyframes-nocues.mkv"], descriptions["keyframes.mp4"]);
    EXPECT_TRUE(descriptions["keyframes.webm"].empty());
}

// 两万个以上的关键帧按时长等分抽稀，每份保留最早的一个
TEST(MediaFixtures, KeyframeIndexIsThinnedToTheLimit) {
    std::vector<api::media::VideoKeyframe> keyframes;
    for (int i = 29999; i >= 0; --i) keyframes.push_back({i * 0.5, i, 1});
    media::detail::FinishKeyframes(keyframes);
    ASSERT_LE(keyframes.size(), media::detail::kKeyframeLimit);
    EXPECT_GT(keyframes.size(), media::detail::kKeyframeLimit * 9 / 10);
    EXPECT_EQ(keyframes.front().time, 0);
    EXPECT_TRUE(std::ranges::is_sorted(keyframes, {}, &api::media::VideoKeyframe::time));
    EXPECT_GT(keyframes.back().time, 14998.0);
}

TEST(MediaFixtures, UnavailableKeyframesReportTheirOwnCode) {
    EXPECT_EQ(KeyframeFailure("keyframes.mp4", "99"), "NOT_FOUND");
    EXPECT_EQ(KeyframeFailure("keyframes.mkv", "99"), "NOT_FOUND");
    EXPECT_EQ(KeyframeFailure("av-subtitle.mkv", "2"), "NOT_FOUND");
    EXPECT_EQ(KeyframeFailure("keyframes-fragmented.mp4", ""), "NOT_SUPPORTED");
    EXPECT_EQ(KeyframeFailure("chapters.ffmeta", ""), "NOT_SUPPORTED");
}

// 对拍真实样本：设置 FB2K_SUBTITLE_SAMPLES 为目录时，把其中每个 .mkv 的关键帧（时间、字节数、CRC32）与全部字幕轨写到该目录的 extracted 子目录，
// 文件名为「样本名.轨道号.格式」，并在输出里报告扫描耗时；不设置时直接通过
TEST(MediaFixtures, ExtractSubtitleSamplesFromDirectory) {
    char* value = nullptr;
    std::size_t length = 0;
    if (_dupenv_s(&value, &length, "FB2K_SUBTITLE_SAMPLES") != 0 || !value) return;
    const std::filesystem::path directory = std::unique_ptr<char, decltype(&std::free)>(value, &std::free).get();
    const auto output = directory / "extracted";
    std::filesystem::create_directories(output);
    for (const auto& entry : std::filesystem::directory_iterator(directory)) {
        if (entry.path().extension() != ".mkv") continue;
        std::ifstream input(entry.path(), std::ios::binary);
        const auto read = [&input](std::uint64_t offset, std::size_t length) {
            std::vector<std::uint8_t> data(length);
            input.seekg(static_cast<std::streamoff>(offset));
            input.read(reinterpret_cast<char*>(data.data()), static_cast<std::streamsize>(length));
            if (static_cast<std::size_t>(input.gcount()) != length) throw std::runtime_error("short read");
            return data;
        };
        const auto info = media::InspectContainer(std::filesystem::file_size(entry.path()), read);
        {
            std::ofstream keyframes(output / (entry.path().stem().string() + ".keyframes.csv"), std::ios::binary);
            try {
                const auto started = std::chrono::steady_clock::now();
                const auto index = media::ReadKeyframes(std::filesystem::file_size(entry.path()), read, {});
                for (const auto& frame : index.keyframes) {
                    const auto bytes = read(static_cast<std::uint64_t>(frame.offset), static_cast<std::size_t>(frame.size));
                    char line[96];
                    std::snprintf(line, sizeof line, "%.6f,%lld,%08x\n", frame.time, static_cast<long long>(frame.size), Crc32(bytes.data(), bytes.size()));
                    keyframes << line;
                }
                std::cout << entry.path().filename().string() << " keyframes " << index.codec << ": " << index.keyframes.size() << ", "
                          << std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - started).count() << " ms\n";
            } catch (const media::TrackUnavailable& error) {
                std::cout << entry.path().filename().string() << " keyframes: " << error.code << "\n";
            }
        }
        for (const auto& track : info.tracks) {
            if (track.type != "subtitle") continue;
            const auto started = std::chrono::steady_clock::now();
            try {
                const auto tracks = media::ReadSubtitleTracks(std::filesystem::file_size(entry.path()), read, track.id);
                const auto& result = tracks.at(track.id);
                std::ofstream(output / (entry.path().stem().string() + "." + track.id + "." + result.format), std::ios::binary) << result.text;
                std::cout << entry.path().filename().string() << " track " << track.id << " " << track.codec << ": " << result.format << ", "
                          << result.text.size() << " bytes, " << std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - started).count() << " ms\n";
            } catch (const media::TrackUnavailable& error) {
                std::cout << entry.path().filename().string() << " track " << track.id << " " << track.codec << ": " << error.code << "\n";
            }
        }
    }
}
