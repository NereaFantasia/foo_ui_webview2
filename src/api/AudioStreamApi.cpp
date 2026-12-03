#include "pch.h"
#include "api/AudioStreamApi.h"
#include "api/EventEmit.h"
#include "api/MediaReadQueue.h"
#include "api/TypedApi.h"
#include "api/generated/AudioSchema.h"
#include "callbacks/PlaybackCallback.h"
#include "utils/SubsongUtils.h"

#include <foobar2000/SDK/input.h>

#include <map>
#include <mutex>
#include <optional>
#include <string>

// 多音频流文件的流选择：列出流、读写用户偏好。偏好由 foobar2000 核心按（输入的 GUID，规范化路径）保存，
// 自带的流选择器读写同一份。
namespace {

namespace audio = api::audio;

constexpr uint32_t kNoPreference = 0xFFFFFFFF;
constexpr size_t kCacheLimit = 256;

// 偏好的键是 filesystem::g_get_canonical_path 的结果，与播放列表条目的路径同一形态；
// 用别的拼写写入，解码器读不到。
std::string CanonicalPath(const std::string& path) {
    const std::string base = SubsongUtils::ParseSubsongPath(path).first;
    pfc::string8 canonical;
    filesystem::g_get_canonical_path(base.c_str(), canonical);
    return canonical.c_str();
}

// 一个文件的输入与流布局。输入的 GUID 要打开文件才能确定，轮询读取选择时靠它免去重复打开。
struct Layout {
    GUID guid{};
    uint32_t count = 0;
    uint32_t defaultIndex = 0;
};

class LayoutCache {
public:
    static LayoutCache& Instance() {
        static LayoutCache cache;
        return cache;
    }

    std::optional<Layout> Find(const std::string& canonical) {
        std::lock_guard lock(mutex_);
        const auto it = entries_.find(canonical);
        if (it == entries_.end()) return std::nullopt;
        return it->second;
    }

    void Put(const std::string& canonical, const Layout& layout) {
        std::lock_guard lock(mutex_);
        if (entries_.size() >= kCacheLimit) entries_.clear();
        entries_[canonical] = layout;
    }

private:
    std::mutex mutex_;
    std::map<std::string, Layout> entries_;
};

struct Source {
    Layout layout;
    input_stream_info_reader::ptr reader;
};

// 打开 foobar2000 会用来播放该路径的输入的流信息。输入不提供流信息时返回空；
// 文件不存在等 IO 错误向上抛。
std::optional<Source> OpenSource(const std::string& canonical) {
    try {
        Source source;
        service_ptr opened = input_entry::g_open(input_stream_info_reader::class_guid, nullptr, canonical.c_str(),
                                                 nullptr, fb2k::noAbort, false, &source.layout.guid);
        source.reader ^= opened;
        source.layout.count = source.reader->get_stream_count();
        source.layout.defaultIndex = source.reader->get_default_stream();
        if (source.layout.count == 0) return std::nullopt;
        LayoutCache::Instance().Put(canonical, source.layout);
        return source;
    } catch (const exception_io_unsupported_format&) {
        return std::nullopt;
    } catch (const pfc::exception_not_implemented&) {
        return std::nullopt;
    }
}

// 核心把越界的偏好当作没有偏好，解码默认流。
uint32_t EffectiveIndex(const std::string& canonical, const Layout& layout) {
    input_stream_selector::ptr selector;
    if (!input_stream_selector::tryGet(selector)) return layout.defaultIndex;
    const uint32_t saved = selector->select_stream(layout.guid, canonical.c_str());
    return saved < layout.count ? saved : layout.defaultIndex;
}

std::optional<std::string> InfoField(const file_info& info, const char* name) {
    const char* value = info.info_get(name);
    if (!value) return std::nullopt;
    return std::string(value);
}

audio::AudioStreamInfo DescribeStream(uint32_t index, const file_info& info, const Layout& layout, uint32_t selected) {
    audio::AudioStreamInfo stream;
    stream.index = index;
    stream.default_ = index == layout.defaultIndex;
    stream.selected = index == selected;
    stream.codec = InfoField(info, "codec");
    stream.language = InfoField(info, "stream_language");
    if (info.info_get("bitrate")) stream.bitrate = info.info_get_int("bitrate");
    if (info.info_get("samplerate")) stream.sampleRate = info.info_get_int("samplerate");
    if (info.info_get("channels")) stream.channels = info.info_get_int("channels");
    for (t_size i = 0; i < info.info_get_count(); ++i) stream.info[info.info_enum_name(i)] = info.info_enum_value(i);
    return stream;
}

// foobar2000 的异常类按类型捕获：对它们做 dynamic_cast 会因没有 RTTI 而抛 __non_rtti_object。
template <class R, class F>
api::Result<R> Guarded(F&& work) {
    try {
        return work();
    } catch (const exception_io_not_found&) {
        return api::Fail("File not found", ApiErrorCode::NOT_FOUND);
    } catch (const std::exception& e) {
        return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
    }
}

api::Result<audio::GetAudioStreamsResult> GetAudioStreams(const audio::GetAudioStreamsParams& p) {
    return Guarded<audio::GetAudioStreamsResult>([&]() -> api::Result<audio::GetAudioStreamsResult> {
        audio::GetAudioStreamsResult result;
        result.path = p.path;
        const std::string canonical = CanonicalPath(p.path);
        const auto source = OpenSource(canonical);
        if (!source) return result;
        const uint32_t selected = EffectiveIndex(canonical, source->layout);
        for (uint32_t i = 0; i < source->layout.count; ++i) {
            file_info_impl info;
            source->reader->get_stream_info(i, info, fb2k::noAbort);
            result.streams.push_back(DescribeStream(i, info, source->layout, selected));
        }
        return result;
    });
}

api::Result<audio::GetAudioStreamSelectionResult> GetAudioStreamSelection(
    const audio::GetAudioStreamSelectionParams& p) {
    return Guarded<audio::GetAudioStreamSelectionResult>([&]() -> api::Result<audio::GetAudioStreamSelectionResult> {
        audio::GetAudioStreamSelectionResult result;
        result.path = p.path;
        const std::string canonical = CanonicalPath(p.path);
        std::optional<Layout> layout = LayoutCache::Instance().Find(canonical);
        if (!layout) {
            const auto source = OpenSource(canonical);
            if (!source) return result;
            layout = source->layout;
        }
        result.selectedIndex = EffectiveIndex(canonical, *layout);
        return result;
    });
}

// 文件正是正在播放的曲目时，在当前位置重新起播。偏好只在文件重新打开时生效，正在播放的流不会换。
bool RestartPlaying(const std::string& canonical) {
    const auto playback = playback_control::get();
    metadb_handle_ptr playing;
    if (!playback->is_playing() || !playback->get_now_playing(playing) || playing.is_empty()) return false;
    if (canonical != playing->get_path()) return false;

    t_size playlist = 0;
    t_size item = 0;
    const auto playlists = playlist_manager::get();
    if (!playlists->get_playing_item_location(&playlist, &item)) return false;

    playback_resume::Arm(playback->playback_get_position(), playback->is_paused());
    playlists->playlist_execute_default_action(playlist, item);
    return true;
}

// 在主线程写入偏好：核心没有说明 set_user_preference 的线程要求，按界面线程调用。
api::Result<audio::SetAudioStreamResult> ApplyPreference(const audio::SetAudioStreamParams& p,
                                                         const std::string& canonical, const Layout& layout) {
    input_stream_selector_v2::ptr selector;
    if (!input_stream_selector_v2::tryGet(selector)) {
        return api::Fail("Audio stream selection needs foobar2000 2.0 or newer", ApiErrorCode::NOT_SUPPORTED);
    }
    const uint32_t before = EffectiveIndex(canonical, layout);
    const uint32_t chosen = p.index ? static_cast<uint32_t>(*p.index) : kNoPreference;
    selector->set_user_preference(layout.guid, canonical.c_str(), chosen);
    const uint32_t after = p.index ? chosen : layout.defaultIndex;

    audio::SetAudioStreamResult result;
    result.path = p.path;
    result.selectedIndex = after;
    if (before == after) return result;

    result.restarted = p.restart && RestartPlaying(canonical);
    api::emit::Broadcast<audio::events::AudioStreamChanged>({p.path, after});
    return result;
}

void SetAudioStream(const audio::SetAudioStreamParams& p, const DeferredResponder& responder) {
    api::RunOnMediaRead(
        responder,
        [p, responder] {
            using R = audio::SetAudioStreamResult;
            std::string canonical;
            Layout layout;
            try {
                canonical = CanonicalPath(p.path);
                const auto source = OpenSource(canonical);
                if (!source) {
                    api::Send<R>(responder, api::Fail("The file has no selectable audio streams", ApiErrorCode::NOT_SUPPORTED));
                    return;
                }
                layout = source->layout;
            } catch (const exception_io_not_found&) {
                api::Send<R>(responder, api::Fail("File not found", ApiErrorCode::NOT_FOUND));
                return;
            } catch (const std::exception& e) {
                api::Send<R>(responder, api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED));
                return;
            }
            if (p.index && static_cast<uint32_t>(*p.index) >= layout.count) {
                api::Send<R>(responder, api::Fail("Audio stream index is out of range", ApiErrorCode::INVALID_PARAMS));
                return;
            }
            api::ContinueOnMainThread(responder, [p, responder, canonical, layout] {
                api::Send(responder, ApplyPreference(p, canonical, layout));
            });
        },
        {p.path});
}

}  // namespace

void RegisterAudioStreamApi() {
    api::RegisterApiDeferred("audio.getAudioStreams",
        api::OnMediaRead<audio::GetAudioStreamsParams, audio::GetAudioStreamsResult, GetAudioStreams>);
    api::RegisterApiDeferred("audio.getAudioStreamSelection",
        api::OnMediaRead<audio::GetAudioStreamSelectionParams, audio::GetAudioStreamSelectionResult, GetAudioStreamSelection>);
    api::RegisterApiDeferred("audio.setAudioStream", SetAudioStream);
}
