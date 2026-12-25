#include "pch.h"
#if __has_include("compat/fb2k_types.h")
#include "compat/fb2k_types.h"
#endif
#include "media/MediaCodecs.h"
#include "utils/Base64.h"

#include <algorithm>
#include <charconv>
#include <map>
#include <set>

namespace media::detail {
namespace {

struct Element {
    std::uint32_t id;
    std::uint64_t payload;
    std::uint64_t end;
    bool unknown;
    std::uint64_t Size() const { return end - payload; }
};

struct Vint {
    std::uint64_t value;
    unsigned length;
    bool unknown;
};

Vint ReadVint(Reader& reader, std::uint64_t offset, std::uint64_t end, bool identifier) {
    Require(offset < end, "Truncated EBML integer");
    const auto first = reader.Read(offset, 1)[0];
    unsigned length = 1;
    unsigned marker = 128;
    while (marker && !(first & marker)) { marker >>= 1; ++length; }
    Require(marker && length <= (identifier ? 4u : 8u), "Invalid EBML integer width");
    Require(length <= end - offset, "Truncated EBML integer bytes");
    // ID 的长度标记属于标识本身；长度值须去掉标记，其有效位全 1 表示未知长度。
    auto value = static_cast<std::uint64_t>(identifier ? first : first & (marker - 1));
    if (length > 1) value = (value << ((length - 1) * 8)) | Unsigned(reader.Read(offset + 1, length - 1), 0, length - 1);
    const auto allOnes = (std::uint64_t{1} << (length * 7)) - 1;
    return {value, length, !identifier && value == allOnes};
}

Element NextElement(Reader& reader, std::uint64_t offset, std::uint64_t end, unsigned depth) {
    reader.Element(depth);
    const auto id = ReadVint(reader, offset, end, true);
    const auto size = ReadVint(reader, offset + id.length, end, false);
    const auto payload = offset + id.length + size.length;
    const auto identifier = static_cast<std::uint32_t>(id.value);
    Require(!size.unknown || identifier == 0x18538067 || identifier == 0x1f43b675, "Unknown EBML size is not allowed for this element");
    Require(size.unknown || size.value <= end - payload, "EBML element escapes parent");
    return {identifier, payload, size.unknown ? end : payload + size.value, size.unknown};
}

template<class Callback>
void Children(Reader& reader, const Element& parent, unsigned depth, Callback callback) {
    auto offset = parent.payload;
    while (offset < parent.end) {
        const auto element = NextElement(reader, offset, parent.end, depth);
        Require(!element.unknown, "Unexpected unknown-size EBML child");
        callback(element);
        offset = element.end;
    }
}

std::uint64_t UInt(Reader& reader, const Element& element, std::uint64_t defaultValue = 0) {
    if (element.Size() == 0) return defaultValue;
    Require(element.Size() <= 8, "Oversized EBML unsigned integer");
    const auto data = reader.Read(element.payload, static_cast<std::size_t>(element.Size()));
    return Unsigned(data, 0, data.size());
}

double Real(Reader& reader, const Element& element, double defaultValue = 0) {
    if (element.Size() == 0) return defaultValue;
    Require(element.Size() == 4 || element.Size() == 8, "Invalid EBML floating point size");
    return Float(reader.Read(element.payload, static_cast<std::size_t>(element.Size())));
}

std::string Text(Reader& reader, const Element& element, const char* defaultValue = "") {
    if (element.Size() == 0) return defaultValue;
    const auto data = reader.Metadata(element.payload, element.Size());
    // EBML 文本在首个 NUL 终止；此规则不适用于 MP4 的 FourCC 字节标识。
    const auto end = std::ranges::find(data, 0);
    return std::string(data.begin(), end);
}

bool Flag(Reader& reader, const Element& element, bool defaultValue = false) {
    const auto value = UInt(reader, element, defaultValue ? 1 : 0);
    Require(value <= 1, "Invalid Matroska boolean");
    return value != 0;
}

void Color(Reader& reader, const Element& parent, api::media::ContainerTrack& track, unsigned depth) {
    Children(reader, parent, depth, [&reader, &track](const Element& element) {
        if (element.id == 0x55b1) track.colorMatrix = SignedSize(UInt(reader, element, 2));
        else if (element.id == 0x55b2) {
            const auto bits = UInt(reader, element);
            if (bits) track.bitDepth = SignedSize(bits);
        } else if (element.id == 0x55ba) track.colorTransfer = SignedSize(UInt(reader, element, 2));
        else if (element.id == 0x55bb) track.colorPrimaries = SignedSize(UInt(reader, element, 2));
        else if (element.id == 0x55b9) {
            const auto range = UInt(reader, element);
            if (range == 1 || range == 2) track.fullRange = range == 2;
        }
    });
}

void Video(Reader& reader, const Element& parent, api::media::ContainerTrack& track, unsigned depth) {
    std::optional<std::uint64_t> displayWidth, displayHeight;
    std::uint64_t unit = 0, left = 0, right = 0, top = 0, bottom = 0;
    Children(reader, parent, depth, [&reader, &track, depth, &displayWidth, &displayHeight, &unit, &left, &right, &top, &bottom](const Element& element) {
        switch (element.id) {
        case 0xb0: track.width = SignedSize(UInt(reader, element)); break;
        case 0xba: track.height = SignedSize(UInt(reader, element)); break;
        case 0x54b0: if (element.Size()) displayWidth = UInt(reader, element); break;
        case 0x54ba: if (element.Size()) displayHeight = UInt(reader, element); break;
        case 0x54b2: unit = UInt(reader, element); break;
        case 0x54cc: left = UInt(reader, element); break;
        case 0x54dd: right = UInt(reader, element); break;
        case 0x54bb: top = UInt(reader, element); break;
        case 0x54aa: bottom = UInt(reader, element); break;
        case 0x55b0: Color(reader, element, track, depth + 1); break;
        default: break;
        }
    });
    Require(track.width.has_value() && *track.width > 0 && track.height.has_value() && *track.height > 0, "Missing Matroska video dimensions");
    const auto width = static_cast<std::uint64_t>(*track.width), height = static_cast<std::uint64_t>(*track.height);
    Require(left < width && right < width - left && top < height && bottom < height - top, "Invalid Matroska pixel crop");
    if (unit == 0) {
        if (!displayWidth.has_value()) displayWidth = width - left - right;
        if (!displayHeight.has_value()) displayHeight = height - top - bottom;
    }
    if (displayWidth.has_value() && displayHeight.has_value()) {
        Require(*displayWidth && *displayHeight, "Invalid Matroska display dimensions");
        if (unit <= 3) track.displayAspectRatio = static_cast<double>(*displayWidth) / static_cast<double>(*displayHeight);
    }
}

void Audio(Reader& reader, const Element& parent, api::media::ContainerTrack& track, unsigned depth) {
    // 8000 Hz 与单声道是 Matroska 缺省值；不同于 MP4 压缩音频头中的占位值。
    track.sampleRate = 8000;
    track.channels = 1;
    std::optional<double> outputFrequency;
    Children(reader, parent, depth, [&reader, &track, &outputFrequency](const Element& element) {
        if (element.id == 0xb5) track.sampleRate = Real(reader, element, 8000);
        else if (element.id == 0x78b5) { if (element.Size()) outputFrequency = Real(reader, element); }
        else if (element.id == 0x9f) track.channels = SignedSize(UInt(reader, element, 1));
        else if (element.id == 0x6264) track.bitDepth = SignedSize(UInt(reader, element));
    });
    if (outputFrequency.has_value()) track.sampleRate = outputFrequency;
    Require(*track.sampleRate > 0 && *track.channels > 0 && (!track.bitDepth.has_value() || *track.bitDepth > 0), "Invalid Matroska audio format");
}

std::string TrackType(std::uint64_t type) {
    Require(type != 0, "Matroska track type is zero");
    if (type == 1) return "video";
    if (type == 2) return "audio";
    if (type == 0x11) return "subtitle";
    return "other";
}

struct TrackMetadata {
    api::media::ContainerTrack track;
    Bytes privateData;
};

TrackMetadata Track(Reader& reader, const Element& parent, unsigned depth) {
    TrackMetadata metadata;
    auto& track = metadata.track;
    // 缺省标记与语言来自 Matroska 定义；LanguageIETF 存在时优先于旧语言字段。
    track.default_ = true; track.forced = false;
    track.language = "eng";
    std::optional<std::string> languageIetf;
    std::optional<double> frameRate;
    auto& privateData = metadata.privateData;
    Children(reader, parent, depth, [&reader, &track, &privateData, &languageIetf, &frameRate, depth](const Element& element) {
        switch (element.id) {
        case 0xd7: {
            const auto number = UInt(reader, element);
            Require(number > 0, "Matroska track number is zero");
            track.id = std::to_string(number); break;
        }
        case 0x83: track.type = TrackType(UInt(reader, element)); break;
        case 0x86: track.codec = Text(reader, element); break;
        case 0x63a2: privateData = reader.Metadata(element.payload, element.Size()); break;
        case 0x536e: track.name = OptionalText(Text(reader, element)); break;
        case 0x22b59c: track.language = OptionalText(Text(reader, element, "eng")); break;
        case 0x22b59d: languageIetf = OptionalText(Text(reader, element)); break;
        case 0x88: track.default_ = Flag(reader, element, true); break;
        case 0x55aa: track.forced = Flag(reader, element); break;
        case 0x23e383: {
            const auto duration = UInt(reader, element);
            Require(duration != 0, "Matroska default duration is zero");
            frameRate = 1000000000.0 / static_cast<double>(duration); break;
        }
        case 0xe0: Video(reader, element, track, depth + 1); break;
        case 0xe1: Audio(reader, element, track, depth + 1); break;
        default: break;
        }
    });
    Require(!track.id.empty() && !track.type.empty() && !track.codec.empty(), "Matroska track metadata is incomplete");
    if (languageIetf) track.language = std::move(languageIetf);
    if (track.type == "video") track.frameRate = frameRate;
    ReadMatroskaCodec(track, privateData);
    return metadata;
}

bool SegmentChild(std::uint32_t id) {
    return id == 0x114d9b74 || id == 0x1549a966 || id == 0x1654ae6b || id == 0x1f43b675
        || id == 0x1c53bb6b || id == 0x1941a469 || id == 0x1043a770 || id == 0x1254c367 || id == 0x18538067;
}

// 未知长度的 Cluster 在下一个 Segment 层元素前结束。按元素边界跳过，不能搜索媒体正文中的字节特征。
std::uint64_t SkipUnknownCluster(Reader& reader, const Element& cluster) {
    auto offset = cluster.payload;
    while (offset < cluster.end) {
        const auto child = NextElement(reader, offset, cluster.end, 2);
        if (SegmentChild(child.id)) return offset;
        Require(!child.unknown, "Unexpected unknown-size cluster child");
        offset = child.end;
    }
    return offset;
}

std::string MatroskaMimeType(std::string_view docType, bool video) {
    if (docType == "webm") return video ? "video/webm" : "audio/webm";
    return video ? "video/x-matroska" : "audio/x-matroska";
}

// EBML 头里的 DocType，同时核对 ID 与长度的最大宽度
std::string DocType(Reader& reader, const Element& header) {
    std::string docType;
    Children(reader, header, 1, [&reader, &docType](const Element& element) {
        if (element.id == 0x4282) docType = Text(reader, element);
        else if (element.id == 0x42f2) Require(UInt(reader, element, 4) >= 1 && UInt(reader, element, 4) <= 4, "Unsupported EBML ID width");
        else if (element.id == 0x42f3) Require(UInt(reader, element, 8) >= 1 && UInt(reader, element, 8) <= 8, "Unsupported EBML size width");
    });
    return docType;
}

class MatroskaParser {
public:
    explicit MatroskaParser(Reader& reader) : reader_(reader) {}
    api::media::GetContainerInfoResult Parse() {
        const auto header = NextElement(reader_, 0, reader_.Size(), 0);
        const auto docType = DocType(reader_, header);
        if (docType != "matroska" && docType != "webm") return {};
        result_.recognized = true;
        result_.container = docType;
        bool found = false;
        auto offset = header.end;
        while (offset < reader_.Size()) {
            const auto element = NextElement(reader_, offset, reader_.Size(), 0);
            if (element.id == 0x18538067) {
                Require(!found, "Multiple Matroska segments cannot share one metadata result");
                found = true; Segment(element);
            } else Require(element.id == 0xec || element.id == 0xbf, "Expected Matroska Segment");
            offset = element.end;
        }
        Require(found, "Matroska Segment is missing");
        const bool video = std::ranges::any_of(result_.tracks, [](const auto& track) { return track.type == "video"; });
        result_.mimeType = MatroskaMimeType(docType, video);
        for (auto& track : result_.tracks) {
            track.mimeType = MatroskaMimeType(docType, track.type != "audio");
        }
        return std::move(result_);
    }

private:
    std::pair<std::uint64_t, std::optional<double>> Info(const Element& parent) {
        std::uint64_t scale = 1000000;
        std::optional<double> duration;
        Children(reader_, parent, 2, [this, &scale, &duration](const Element& element) {
            if (element.id == 0x2ad7b1) scale = UInt(reader_, element, 1000000);
            else if (element.id == 0x4489) duration = Real(reader_, element);
        });
        Require(scale != 0 && (!duration.has_value() || *duration > 0), "Invalid Matroska duration or timestamp scale");
        if (duration.has_value()) {
            const double seconds = *duration * static_cast<double>(scale) / 1000000000;
            Require(std::isfinite(seconds), "Matroska duration overflows");
            // Info 的时长属于整个 Segment，不能据此推断各轨道的时长或起点。
            result_.duration = seconds;
        }
        return {scale, duration};
    }

    void Attachment(const Element& parent) {
        Require(result_.attachments.size() < Reader::kEntryLimit, "Too many Matroska attachments");
        api::media::ContainerAttachment attachment;
        Children(reader_, parent, 3, [this, &attachment](const Element& element) {
            if (element.id == 0x46ae) {
                const auto uid = UInt(reader_, element);
                Require(uid != 0, "Matroska attachment UID is zero");
                attachment.id = std::to_string(uid);
            }
            else if (element.id == 0x466e) attachment.name = Text(reader_, element);
            else if (element.id == 0x4660) attachment.mimeType = OptionalText(Text(reader_, element));
            // 只登记 FileData 的长度，不读取附件正文，避免大附件占用解析预算。
            else if (element.id == 0x465c) attachment.size = SignedSize(element.Size());
        });
        Require(!attachment.id.empty() && !attachment.name.empty() && attachment.size.has_value(), "Matroska attachment metadata is incomplete");
        result_.attachments.push_back(std::move(attachment));
    }

    void Segment(const Element& segment) {
        auto offset = segment.payload;
        std::optional<std::pair<std::uint64_t, std::optional<double>>> info;
        std::map<std::string, std::pair<std::size_t, Bytes>, std::less<>> identifiers;
        std::vector<Element> chapters;
        bool hasTracks = false;
        while (offset < segment.end) {
            const auto element = NextElement(reader_, offset, segment.end, 1);
            if (element.id == 0x1549a966) {
                const auto timing = Info(element);
                Require(!info || *info == timing, "Conflicting Matroska Info timing");
                info = timing;
            }
            else if (element.id == 0x1654ae6b) {
                std::set<std::string, std::less<>> currentIdentifiers;
                Children(reader_, element, 2, [this, &currentIdentifiers, &identifiers, hasTracks](const Element& entry) {
                    if (entry.id != 0xae) return;
                    auto metadata = Track(reader_, entry, 3);
                    auto& track = metadata.track;
                    Require(currentIdentifiers.insert(track.id).second, "Duplicate Matroska track number within Tracks");
                    const auto existing = identifiers.find(track.id);
                    if (hasTracks) {
                        // 重复 Tracks 可以调整排列，但轨道集合、已解析属性和 CodecPrivate 必须一致。
                        Require(existing != identifiers.end(), "Recurring Matroska Tracks changes track identifiers");
                        const auto& previous = result_.tracks[existing->second.first];
                        Require(api::media::ToJson(previous) == api::media::ToJson(track) && existing->second.second == metadata.privateData,
                            "Conflicting recurring Matroska track metadata");
                        return;
                    }
                    Require(result_.tracks.size() < Reader::kEntryLimit, "Too many Matroska tracks");
                    identifiers.try_emplace(track.id, result_.tracks.size(), std::move(metadata.privateData));
                    result_.tracks.push_back(std::move(track));
                });
                Require(currentIdentifiers.size() == identifiers.size(), "Recurring Matroska Tracks omits track identifiers");
                hasTracks = true;
            } else if (element.id == 0x1941a469) {
                Children(reader_, element, 2, [this](const Element& entry) { if (entry.id == 0x61a7) Attachment(entry); });
            } else if (element.id == 0x1043a770) {
                chapters.push_back(element);
            }
            // Tracks/Attachments 也可能位于 Cluster 之后，不能读到首个 Cluster 就结束解析。
            if (element.unknown) {
                Require(element.id == 0x1f43b675, "Unexpected nested unknown-size Segment");
                offset = SkipUnknownCluster(reader_, element);
            } else offset = element.end;
        }
        Require(info.has_value(), "Matroska Info element is missing");
        // 章节可能在 Cluster 之后；读完整个 Segment、拿到时长后再解析。
        result_.chapters = TryChapters([this, &chapters] {
            Require(chapters.size() <= 1, "Multiple Matroska Chapters elements");
            Chapters list;
            if (!chapters.empty()) list = ReadChapters(chapters.front());
            FillChapterEnds(list, result_.duration);
            return list;
        });
    }

    // foobar2000 把每套版本的顶层章节都拆成子曲目，按容器顺序，不看默认、隐藏、停用标记，也不展开嵌套章节。
    Chapters ReadChapters(const Element& parent) {
        Chapters chapters;
        std::int64_t editions = 0;
        Children(reader_, parent, 2, [this, &chapters, &editions](const Element& entry) {
            if (entry.id != 0x45b9) return;
            const auto edition = editions;
            ++editions;
            Children(reader_, entry, 3, [this, &chapters, edition](const Element& atom) {
                if (atom.id != 0xb6) return;
                Require(chapters.size() < Reader::kEntryLimit, "Too many Matroska chapters");
                auto chapter = ReadChapter(atom);
                chapter.edition = edition;
                chapters.push_back(std::move(chapter));
            });
        });
        if (editions <= 1) for (auto& chapter : chapters) chapter.edition.reset();
        return chapters;
    }

    api::media::ContainerChapter ReadChapter(const Element& atom) {
        api::media::ContainerChapter chapter;
        std::optional<std::uint64_t> start;
        std::optional<std::uint64_t> end;
        bool display = false;
        Children(reader_, atom, 4, [this, &chapter, &start, &end, &display](const Element& element) {
            switch (element.id) {
            // 章节时间以纳秒计，不受 TimestampScale 缩放。
            case 0x91: start = UInt(reader_, element); break;
            case 0x92: end = UInt(reader_, element); break;
            case 0x6e67: case 0x6ebc: throw ContainerError("Linked Matroska chapters are unsupported");
            case 0x80:
                if (!display) ReadChapterDisplay(element, chapter);
                display = true;
                break;
            default: break;
            }
        });
        Require(start.has_value(), "Matroska chapter start is missing");
        chapter.start = static_cast<double>(*start) / 1000000000;
        if (end.has_value()) {
            Require(*end >= *start, "Matroska chapter ends before it starts");
            chapter.end = static_cast<double>(*end) / 1000000000;
        }
        return chapter;
    }

    // 只取第一个显示项；ChapLanguage 缺省为 eng，ChapLanguageBCP47 存在时优先，与轨道语言的规则相同。
    void ReadChapterDisplay(const Element& parent, api::media::ContainerChapter& chapter) {
        std::optional<std::string> language = "eng";
        std::optional<std::string> languageBcp47;
        Children(reader_, parent, 5, [this, &chapter, &language, &languageBcp47](const Element& element) {
            if (element.id == 0x85) chapter.title = OptionalText(Text(reader_, element));
            else if (element.id == 0x437c) language = OptionalText(Text(reader_, element, "eng"));
            else if (element.id == 0x437d) languageBcp47 = OptionalText(Text(reader_, element));
        });
        chapter.language = languageBcp47 ? languageBcp47 : language;
    }

    Reader& reader_;
    api::media::GetContainerInfoResult result_;
};

std::optional<std::string> TextFormat(std::string_view codec) {
    if (codec == "S_TEXT/UTF8") return "srt";
    // S_ASS、S_SSA 是早期 mkvmerge 写的编码名，块格式与 S_TEXT/ASS 相同
    if (codec == "S_TEXT/ASS" || codec == "S_TEXT/SSA" || codec == "S_ASS" || codec == "S_SSA") return "ass";
    if (codec == "S_TEXT/WEBVTT" || codec.starts_with("D_WEBVTT/")) return "vtt";
    return std::nullopt;
}

// 块内容要补回的头部。只支持作用于块内容的单个头部剥离；zlib、其他压缩与加密返回 nullopt
std::optional<Bytes> StrippedHeader(Reader& reader, const Element& entry) {
    std::optional<Bytes> prefix = Bytes{};
    Children(reader, entry, 3, [&reader, &prefix](const Element& element) {
        if (element.id != 0x6d80) return;
        unsigned count = 0;
        Children(reader, element, 4, [&reader, &prefix, &count](const Element& encoding) {
            if (encoding.id != 0x6240) return;
            ++count;
            std::uint64_t scope = 1, type = 0;
            std::optional<std::uint64_t> algorithm;
            Bytes settings;
            Children(reader, encoding, 5, [&reader, &scope, &type, &algorithm, &settings](const Element& field) {
                if (field.id == 0x5032) scope = UInt(reader, field, 1);
                else if (field.id == 0x5033) type = UInt(reader, field);
                else if (field.id == 0x5034) {
                    algorithm = 0;
                    Children(reader, field, 6, [&reader, &algorithm, &settings](const Element& compression) {
                        if (compression.id == 0x4254) algorithm = UInt(reader, compression);
                        else if (compression.id == 0x4255) settings = reader.Metadata(compression.payload, compression.Size());
                    });
                }
            });
            if (count > 1 || type != 0 || scope != 1 || algorithm != 3) prefix.reset();
            else if (prefix) prefix = std::move(settings);
        });
    });
    return prefix;
}

std::string TrimmedEnd(std::string text) {
    while (!text.empty() && (text.back() == '\n' || text.back() == '\r' || text.back() == ' ')) text.pop_back();
    return text;
}

// CodecPrivate 里的文件头去掉开头的 UTF-8 BOM，CRLF 换成 LF，与事件行的换行一致
std::string Header(std::string text) {
    if (text.starts_with("\xEF\xBB\xBF")) text.erase(0, 3);
    std::string out;
    for (std::size_t i = 0; i < text.size(); ++i) {
        if (text[i] == '\r' && i + 1 < text.size() && text[i + 1] == '\n') continue;
        out.push_back(text[i]);
    }
    return TrimmedEnd(std::move(out));
}

// 块内容为 ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text。
// 补上起止时间写回 Dialogue 行，按 ReadOrder 恢复原文件的事件顺序。
// 与 ffmpeg 的导出一致：层号按整数写（早期 mkvmerge 留空的写 0），文件头没有 [V4+ Styles] 的 SSA 写成 Marked=N
std::string AssText(std::string header, std::vector<SubtitleCue> cues) {
    SortCues(cues);
    header = Header(std::move(header));
    const std::string marked = header.find("\n[V4+ Styles]") == std::string::npos ? "Marked=" : "";
    if (header.find("[Events]") == std::string::npos) header += "\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text";
    std::vector<std::pair<std::int64_t, std::string>> lines;
    for (const auto& cue : cues) {
        const auto first = cue.text.find(',');
        const auto second = first == std::string::npos ? std::string::npos : cue.text.find(',', first + 1);
        if (second == std::string::npos) continue;
        std::int64_t order = 0;
        if (std::from_chars(cue.text.data(), cue.text.data() + first, order).ec != std::errc()) order = 0;
        std::int64_t layer = 0;
        if (std::from_chars(cue.text.data() + first + 1, cue.text.data() + second, layer).ec != std::errc()) layer = 0;
        lines.emplace_back(order, "Dialogue: " + marked + std::to_string(layer) + "," + SubtitleTime(cue.start, 2, '.', 1)
            + "," + SubtitleTime(*cue.end, 2, '.', 1) + "," + TrimmedEnd(cue.text.substr(second + 1)) + "\n");
    }
    std::ranges::stable_sort(lines, {}, &std::pair<std::int64_t, std::string>::first);
    std::string out;
    AppendSubtitle(out, header);
    AppendSubtitle(out, "\n");
    for (const auto& line : lines) AppendSubtitle(out, line.second);
    return out;
}

// 字幕块与音视频块交错存放，这里逐个读 Cluster 的元素头，只取文本字幕轨的块。
// Cues 未必列出每个字幕块，不据此跳读
class MatroskaSubtitles {
public:
    explicit MatroskaSubtitles(Reader& reader) : reader_(reader) {}

    SubtitleTracks Read(std::string_view trackId) {
        const auto header = NextElement(reader_, 0, reader_.Size(), 0);
        const auto docType = DocType(reader_, header);
        if (docType != "matroska" && docType != "webm") throw TrackUnavailable("Subtitle track not found", "NOT_FOUND");
        auto offset = header.end;
        while (offset < reader_.Size()) {
            const auto element = NextElement(reader_, offset, reader_.Size(), 0);
            if (element.id == 0x18538067) { Segment(element); break; }
            Require(element.id == 0xec || element.id == 0xbf, "Expected Matroska Segment");
            offset = element.end;
        }
        Select(trackId);
        for (const auto& [payload, end] : clusters_) Cluster(payload, end);
        SubtitleTracks result;
        for (auto& [number, text] : texts_) {
            try {
                Require(!text.failure, text.failure ? text.failure : "");
                result.emplace(std::to_string(number), Write(text));
            } catch (const ContainerError&) {
                if (std::to_string(number) == trackId) throw;
            }
        }
        return result;
    }

private:
    struct TextTrack {
        std::string format;
        std::string header;
        Bytes prefix;
        std::vector<SubtitleCue> cues;
        std::size_t bytes = 0;
        const char* failure = nullptr;
    };

    void Segment(const Element& segment) {
        bool tracksRead = false;
        auto offset = segment.payload;
        while (offset < segment.end) {
            const auto element = NextElement(reader_, offset, segment.end, 1);
            if (element.unknown) Require(element.id == 0x1f43b675, "Unexpected nested unknown-size Segment");
            auto next = element.end;
            if (element.id == 0x1549a966) {
                Children(reader_, element, 2, [this](const Element& child) { if (child.id == 0x2ad7b1) scale_ = UInt(reader_, child, 1000000); });
                Require(scale_ != 0, "Matroska timestamp scale is zero");
            } else if (element.id == 0x1654ae6b && !tracksRead) {
                tracksRead = true;
                Children(reader_, element, 2, [this](const Element& entry) {
                    if (entry.id != 0xae) return;
                    Require(entries_.size() < Reader::kEntryLimit, "Too many Matroska tracks");
                    auto metadata = Track(reader_, entry, 3);
                    entries_.push_back({std::move(metadata.track), std::move(metadata.privateData), StrippedHeader(reader_, entry)});
                });
            } else if (element.id == 0x1f43b675) {
                if (element.unknown) next = SkipUnknownCluster(reader_, element);
                clusters_.emplace_back(element.payload, next);
            }
            offset = next;
        }
    }

    // 请求的轨道不可提取时在扫描前失败；同一文件的其他文本轨一并收集
    void Select(std::string_view trackId) {
        const auto requested = std::ranges::find_if(entries_, [trackId](const Entry& entry) { return entry.track.id == trackId; });
        if (requested == entries_.end() || requested->track.type != "subtitle") throw TrackUnavailable("Subtitle track not found", "NOT_FOUND");
        if (!TextFormat(requested->track.codec)) throw TrackUnavailable("Subtitle codec is not supported", "NOT_SUPPORTED");
        if (!requested->prefix) throw TrackUnavailable("Compressed or encrypted subtitle tracks are not supported", "NOT_SUPPORTED");
        for (const auto& entry : entries_) {
            const auto format = TextFormat(entry.track.codec);
            if (entry.track.type != "subtitle" || !format || !entry.prefix) continue;
            texts_[std::stoull(entry.track.id)] = TextTrack{*format, std::string(entry.privateData.begin(), entry.privateData.end()), *entry.prefix};
        }
    }

    void Cluster(std::uint64_t payload, std::uint64_t end) {
        std::optional<std::uint64_t> time;
        auto offset = payload;
        while (offset < end) {
            const auto element = NextElement(reader_, offset, end, 2);
            Require(!element.unknown, "Unexpected unknown-size cluster child");
            if (element.id == 0xe7) time = UInt(reader_, element);
            else if (element.id == 0xa3) Block(element, time, std::nullopt);
            else if (element.id == 0xa0) {
                std::optional<Element> block;
                std::optional<std::uint64_t> duration;
                Children(reader_, element, 3, [this, &block, &duration](const Element& child) {
                    if (child.id == 0xa1) block = child;
                    else if (child.id == 0x9b) duration = UInt(reader_, child);
                });
                if (block) Block(*block, time, duration);
            }
            offset = element.end;
        }
    }

    // 块头依次是轨道号（EBML 变长整数）、相对 Cluster 时间的 16 位有符号数与标志字节；时间单位为 TimestampScale 纳秒
    void Block(const Element& block, std::optional<std::uint64_t> clusterTime, std::optional<std::uint64_t> duration) {
        const auto number = ReadVint(reader_, block.payload, block.end, false);
        const auto found = texts_.find(number.value);
        if (found == texts_.end()) return;
        auto& text = found->second;
        if (text.failure) return;
        const auto body = block.payload + number.length + 3;
        Require(body <= block.end, "Truncated Matroska block header");
        Require(clusterTime.has_value(), "Matroska cluster timestamp is missing");
        const auto fields = reader_.Read(block.payload + number.length, 3);
        if (fields[2] & 0x06) { text.failure = "Laced Matroska subtitle blocks are unsupported"; return; }
        const auto relative = static_cast<std::int16_t>(static_cast<std::uint16_t>((fields[0] << 8) | fields[1]));
        const auto data = reader_.Metadata(body, block.end - body);
        std::string content(text.prefix.begin(), text.prefix.end());
        content.append(data.begin(), data.end());
        if (!IsUtf8(content)) return;
        text.bytes += content.size();
        if (text.bytes > kSubtitleTextLimit || text.cues.size() >= kSubtitleEntryLimit) { text.failure = "Subtitle text exceeds 16 MiB"; return; }
        const auto seconds = static_cast<double>(scale_) / 1000000000;
        const auto start = (static_cast<double>(*clusterTime) + relative) * seconds;
        std::optional<double> end;
        if (duration) end = start + static_cast<double>(*duration) * seconds;
        text.cues.push_back({start, end, std::move(content)});
    }

    api::media::ReadSubtitleTrackResult Write(TextTrack& text) {
        if (text.format == "ass") {
            Require(IsUtf8(text.header), "ASS header is not valid UTF-8");
            return {text.format, AssText(std::move(text.header), std::move(text.cues))};
        }
        if (text.format == "vtt") {
            auto header = Header(std::move(text.header));
            if (!header.starts_with("WEBVTT") || !IsUtf8(header)) header = "WEBVTT";
            return {text.format, WriteCues(std::move(text.cues), true, header)};
        }
        return {text.format, WriteCues(std::move(text.cues), false, {})};
    }

    struct Entry {
        api::media::ContainerTrack track;
        Bytes privateData;
        std::optional<Bytes> prefix;
    };

    Reader& reader_;
    std::uint64_t scale_ = 1000000;
    std::vector<Entry> entries_;
    std::vector<std::pair<std::uint64_t, std::uint64_t>> clusters_;
    std::map<std::uint64_t, TextTrack> texts_;
};

// 视频轨的关键帧。SeekHead 指明 Cues 的位置时读到第一个 Cluster 就停，按 Cues 定位各个块；
// 没有可用的 Cues 时逐个读 Cluster 的元素头，取带关键帧标志的 SimpleBlock 与没有 ReferenceBlock 的 BlockGroup
class MatroskaKeyframes {
public:
    explicit MatroskaKeyframes(Reader& reader) : reader_(reader) {}

    api::media::GetKeyframesResult Read(std::string_view trackId) {
        const auto header = NextElement(reader_, 0, reader_.Size(), 0);
        const auto docType = DocType(reader_, header);
        if (docType != "matroska" && docType != "webm") throw TrackUnavailable("Container is not supported", "NOT_SUPPORTED");
        auto offset = header.end;
        std::optional<Element> segment;
        while (offset < reader_.Size()) {
            const auto element = NextElement(reader_, offset, reader_.Size(), 0);
            if (element.id == 0x18538067) { segment = element; break; }
            Require(element.id == 0xec || element.id == 0xbf, "Expected Matroska Segment");
            offset = element.end;
        }
        if (!segment) throw ContainerError("Matroska Segment is missing");
        segment_ = *segment;
        Segment(true);
        const auto& entry = Select(trackId);
        std::vector<api::media::VideoKeyframe> keyframes;
        if (cues_) keyframes = CueFrames();
        if (keyframes.empty()) {
            if (cues_ || clusters_.empty()) { cues_.reset(); clusters_.clear(); Segment(false); }
            for (const auto& [payload, end] : clusters_) {
                Blocks(payload, end, [this, &keyframes](const Element& block, std::optional<std::uint64_t> time, std::optional<bool> key) {
                    if (auto frame = Frame(block, time, key)) keyframes.push_back(*frame);
                    return true;
                });
            }
        }
        std::ranges::sort(keyframes, {}, &api::media::VideoKeyframe::offset);
        const auto duplicates = std::ranges::unique(keyframes, {}, &api::media::VideoKeyframe::offset);
        keyframes.erase(duplicates.begin(), duplicates.end());
        api::media::GetKeyframesResult result;
        result.trackId = entry.track.id;
        const auto& codec = entry.track.codec;
        if (entry.track.codecs) result.codec = *entry.track.codecs;
        else if (codec == "V_VP8") result.codec = "vp8";
        else if (keyframes.empty()) throw TrackUnavailable("Video codec configuration is not supported", "NOT_SUPPORTED");
        else result.codec = Vp9Codec(keyframes.front());
        if (!entry.privateData.empty() && (codec == "V_MPEG4/ISO/AVC" || codec == "V_MPEGH/ISO/HEVC" || codec == "V_AV1")) {
            result.description = utils::Base64Encode(entry.privateData.data(), entry.privateData.size());
        }
        result.keyframes = std::move(keyframes);
        FinishKeyframes(result.keyframes);
        return result;
    }

private:
    struct Entry {
        api::media::ContainerTrack track;
        Bytes privateData;
        std::optional<Bytes> prefix;
    };

    // useCues 为真且 SeekHead 指明了 Cues 时，在第一个 Cluster 处读出 Cues 并停止；否则走完整个 Segment，记下全部 Cluster
    void Segment(bool useCues) {
        // 重走时保留已读的轨道，Select 返回的引用不能失效
        bool tracksRead = !entries_.empty();
        bool infoRead = false;
        std::optional<std::uint64_t> cuesAt;
        auto offset = segment_.payload;
        while (offset < segment_.end) {
            const auto element = NextElement(reader_, offset, segment_.end, 1);
            if (element.unknown) Require(element.id == 0x1f43b675, "Unexpected nested unknown-size Segment");
            auto next = element.end;
            if (element.id == 0x1549a966) {
                infoRead = true;
                Children(reader_, element, 2, [this](const Element& child) { if (child.id == 0x2ad7b1) scale_ = UInt(reader_, child, 1000000); });
                Require(scale_ != 0, "Matroska timestamp scale is zero");
            } else if (element.id == 0x1654ae6b && !tracksRead) {
                tracksRead = true;
                Children(reader_, element, 2, [this](const Element& entry) {
                    if (entry.id != 0xae) return;
                    Require(entries_.size() < Reader::kEntryLimit, "Too many Matroska tracks");
                    auto metadata = Track(reader_, entry, 3);
                    entries_.push_back({std::move(metadata.track), std::move(metadata.privateData), StrippedHeader(reader_, entry)});
                });
            } else if (element.id == 0x114d9b74 && !cuesAt) {
                cuesAt = SeekCues(element);
            } else if (element.id == 0x1c53bb6b && !cues_ && !element.unknown) {
                cues_ = element;
            } else if (element.id == 0x1f43b675) {
                if (useCues && tracksRead && infoRead) {
                    if (!cues_ && cuesAt) cues_ = CuesAt(*cuesAt);
                    if (cues_) return;
                }
                if (element.unknown) next = SkipUnknownCluster(reader_, element);
                clusters_.emplace_back(element.payload, next);
            }
            offset = next;
        }
    }

    // SeekHead 里 Cues 的位置，按 Segment 正文起点换算成文件偏移
    std::optional<std::uint64_t> SeekCues(const Element& seekHead) {
        std::optional<std::uint64_t> found;
        Children(reader_, seekHead, 2, [this, &found](const Element& seek) {
            if (seek.id != 0x4dbb) return;
            std::optional<std::uint64_t> id;
            std::optional<std::uint64_t> position;
            Children(reader_, seek, 3, [this, &id, &position](const Element& field) {
                if (field.id == 0x53ab) id = UInt(reader_, field);
                else if (field.id == 0x53ac) position = UInt(reader_, field);
            });
            if (id == 0x1c53bb6b && position && *position < segment_.end - segment_.payload) found = segment_.payload + *position;
        });
        return found;
    }

    // SeekHead 指向的位置不是完好的 Cues 时按没有 Cues 处理
    std::optional<Element> CuesAt(std::uint64_t at) {
        try {
            const auto element = NextElement(reader_, at, segment_.end, 1);
            if (element.id == 0x1c53bb6b && !element.unknown) return element;
        } catch (const ContainerError&) {
            return std::nullopt;
        }
        return std::nullopt;
    }

    const Entry& Select(std::string_view trackId) {
        const auto found = std::ranges::find_if(entries_, [trackId](const Entry& entry) {
            return trackId.empty() ? entry.track.type == "video" : entry.track.id == trackId;
        });
        if (found == entries_.end() || found->track.type != "video") throw TrackUnavailable("Video track not found", "NOT_FOUND");
        if (!found->prefix || !found->prefix->empty()) throw TrackUnavailable("Video tracks with content encoding are not supported", "NOT_SUPPORTED");
        const auto& codec = found->track.codec;
        if (!found->track.codecs && codec != "V_VP8" && codec != "V_VP9") throw TrackUnavailable("Video codec configuration is not supported", "NOT_SUPPORTED");
        track_ = std::stoull(found->track.id);
        return *found;
    }

    std::vector<api::media::VideoKeyframe> CueFrames() {
        std::vector<api::media::VideoKeyframe> keyframes;
        Children(reader_, *cues_, 2, [this, &keyframes](const Element& point) {
            if (point.id != 0xbb) return;
            std::optional<std::uint64_t> time;
            std::vector<std::pair<std::uint64_t, std::optional<std::uint64_t>>> positions;
            Children(reader_, point, 3, [this, &time, &positions](const Element& child) {
                if (child.id == 0xb3) time = UInt(reader_, child);
                else if (child.id == 0xb7) CuePosition(child, positions);
            });
            Require(time.has_value(), "Matroska cue time is missing");
            for (const auto& [cluster, relative] : positions) {
                if (auto frame = CueFrame(*time, cluster, relative)) keyframes.push_back(*frame);
            }
        });
        return keyframes;
    }

    void CuePosition(const Element& parent, std::vector<std::pair<std::uint64_t, std::optional<std::uint64_t>>>& positions) {
        std::uint64_t number = 0;
        std::optional<std::uint64_t> cluster;
        std::optional<std::uint64_t> relative;
        Children(reader_, parent, 4, [this, &number, &cluster, &relative](const Element& field) {
            if (field.id == 0xf7) number = UInt(reader_, field);
            else if (field.id == 0xf1) cluster = UInt(reader_, field);
            else if (field.id == 0xf0) relative = UInt(reader_, field);
        });
        if (number == track_ && cluster) positions.emplace_back(*cluster, relative);
    }

    // CueRelativePosition 从 Cluster 正文起点算起；它指向的不是本轨的关键帧时，在 Cluster 里找时间与 CueTime 相同的关键帧
    std::optional<api::media::VideoKeyframe> CueFrame(std::uint64_t time, std::uint64_t position, std::optional<std::uint64_t> relative) {
        Require(position < segment_.end - segment_.payload, "Matroska cue points outside the Segment");
        const auto cluster = NextElement(reader_, segment_.payload + position, segment_.end, 1);
        Require(cluster.id == 0x1f43b675, "Matroska cue does not point to a Cluster");
        const auto clusterTime = ClusterTime(cluster);
        if (relative && *relative < cluster.end - cluster.payload) {
            const auto element = NextElement(reader_, cluster.payload + *relative, cluster.end, 2);
            std::optional<api::media::VideoKeyframe> frame;
            if (element.id == 0xa3) frame = Frame(element, clusterTime, std::nullopt);
            else if (element.id == 0xa0) BlockGroup(element, [this, &frame, clusterTime](const Element& block, bool key) { frame = Frame(block, clusterTime, key); });
            if (frame) return frame;
        }
        std::optional<api::media::VideoKeyframe> match;
        const auto target = static_cast<double>(time) * static_cast<double>(scale_) / 1000000000;
        Blocks(cluster.payload, cluster.end, [this, &match, target](const Element& block, std::optional<std::uint64_t> blockTime, std::optional<bool> key) {
            const auto frame = Frame(block, blockTime, key);
            if (!frame || frame->time != target) return true;
            match = frame;
            return false;
        });
        return match;
    }

    // Timestamp 应在 Cluster 的块之前
    std::uint64_t ClusterTime(const Element& cluster) {
        auto offset = cluster.payload;
        while (offset < cluster.end) {
            const auto element = NextElement(reader_, offset, cluster.end, 2);
            Require(!element.unknown && !SegmentChild(element.id), "Matroska cluster timestamp is missing");
            if (element.id == 0xe7) return UInt(reader_, element);
            Require(element.id != 0xa3 && element.id != 0xa0, "Matroska cluster timestamp is missing");
            offset = element.end;
        }
        throw ContainerError("Matroska cluster timestamp is missing");
    }

    template<class Visit>
    void BlockGroup(const Element& group, Visit visit) {
        std::optional<Element> block;
        bool referenced = false;
        Children(reader_, group, 3, [&block, &referenced](const Element& child) {
            if (child.id == 0xa1) block = child;
            else if (child.id == 0xfb) referenced = true;
        });
        if (block) visit(*block, !referenced);
    }

    // 对每个块回调 visit(block, clusterTime, keyframe)，SimpleBlock 的 keyframe 为空，由标志字节决定；visit 返回 false 时停止。
    // 未知长度的 Cluster 在下一个 Segment 层元素前结束
    template<class Visit>
    void Blocks(std::uint64_t payload, std::uint64_t end, Visit visit) {
        std::optional<std::uint64_t> time;
        auto offset = payload;
        while (offset < end) {
            const auto element = NextElement(reader_, offset, end, 2);
            if (SegmentChild(element.id)) return;
            Require(!element.unknown, "Unexpected unknown-size cluster child");
            bool keepGoing = true;
            if (element.id == 0xe7) time = UInt(reader_, element);
            else if (element.id == 0xa3) keepGoing = visit(element, time, std::nullopt);
            else if (element.id == 0xa0) BlockGroup(element, [&visit, &keepGoing, time](const Element& block, bool key) { keepGoing = visit(block, time, key); });
            if (!keepGoing) return;
            offset = element.end;
        }
    }

    // Matroska 的 VP9 轨通常没有 CodecPrivate，档次与位深取自关键帧的未压缩帧头。
    // 级别写 1.0：解码器不按级别限制尺寸，codecs 字符串只需格式有效
    std::string Vp9Codec(const api::media::VideoKeyframe& frame) {
        const auto data = reader_.Read(static_cast<std::uint64_t>(frame.offset), static_cast<std::size_t>(std::min<std::int64_t>(frame.size, 8)));
        std::size_t position = 0;
        const auto bit = [&data, &position]() -> unsigned {
            Require(position / 8 < data.size(), "Truncated VP9 frame header");
            const auto value = (data[position / 8] >> (7 - position % 8)) & 1u;
            ++position;
            return value;
        };
        Require(bit() == 1 && bit() == 0, "Invalid VP9 frame marker");
        const auto low = bit();
        const auto profile = (bit() << 1) | low;
        if (profile == 3) bit();
        Require(bit() == 0 && bit() == 0, "VP9 keyframe expected");
        bit(); bit();
        for (const unsigned sync : {0x49u, 0x83u, 0x42u}) {
            unsigned value = 0;
            for (int i = 0; i < 8; ++i) value = (value << 1) | bit();
            Require(value == sync, "Invalid VP9 sync code");
        }
        const unsigned depth = profile >= 2 ? (bit() ? 12 : 10) : 8;
        char codec[24];
        std::snprintf(codec, sizeof codec, "vp09.%02u.10.%02u", profile, depth);
        return codec;
    }

    // 本轨的关键帧块，范围不含块头；时间单位为 TimestampScale 纳秒
    std::optional<api::media::VideoKeyframe> Frame(const Element& block, std::optional<std::uint64_t> clusterTime, std::optional<bool> keyframe) {
        const auto number = ReadVint(reader_, block.payload, block.end, false);
        if (number.value != track_) return std::nullopt;
        const auto body = block.payload + number.length + 3;
        Require(body <= block.end, "Truncated Matroska block header");
        Require(clusterTime.has_value(), "Matroska cluster timestamp is missing");
        const auto fields = reader_.Read(block.payload + number.length, 3);
        if (!keyframe.value_or((fields[2] & 0x80) != 0)) return std::nullopt;
        if (fields[2] & 0x06) throw TrackUnavailable("Laced Matroska video blocks are not supported", "NOT_SUPPORTED");
        const auto relative = static_cast<std::int16_t>(static_cast<std::uint16_t>((fields[0] << 8) | fields[1]));
        const auto ticks = static_cast<double>(*clusterTime) + relative;
        return api::media::VideoKeyframe{ticks * static_cast<double>(scale_) / 1000000000, SignedSize(body), SignedSize(block.end - body)};
    }

    Reader& reader_;
    Element segment_{};
    std::uint64_t scale_ = 1000000;
    std::uint64_t track_ = 0;
    std::vector<Entry> entries_;
    std::optional<Element> cues_;
    std::vector<std::pair<std::uint64_t, std::uint64_t>> clusters_;
};

} // namespace

api::media::GetContainerInfoResult ReadMatroska(Reader& reader) { return MatroskaParser(reader).Parse(); }
SubtitleTracks ReadMatroskaSubtitles(Reader& reader, std::string_view trackId) { return MatroskaSubtitles(reader).Read(trackId); }
api::media::GetKeyframesResult ReadMatroskaKeyframes(Reader& reader, std::string_view trackId) { return MatroskaKeyframes(reader).Read(trackId); }

} // namespace media::detail
