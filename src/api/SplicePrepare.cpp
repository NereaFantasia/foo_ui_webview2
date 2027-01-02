#include "pch.h"
#include "api/SplicePrepare.h"
#include "utils/SubsongUtils.h"
#include <foobar2000/SDK/input.h>
#include <cstring>
#include <format>
#include <limits>
#include <tuple>

namespace splice_pcm {
namespace {

constexpr size_t BatchSamples = 65536;

Frame Seconds(double seconds, const std::string& field, unsigned rate, Frame maximum, Frame minimum = 0) {
    const auto frame = At(seconds, rate);
    if (!frame || *frame < minimum || *frame > maximum) {
        throw Failure{End::Invalid, std::format("{} is {} s. Expected {:.6f} to {:.6f} s.", field, seconds,
            static_cast<double>(minimum) / rate, static_cast<double>(maximum) / rate)};
    }
    return *frame;
}

// 解码器只接收从播放实例和下一项取得的句柄。两个接缝与定位参考共用提交时的增益设置
// rate 为 0 时采用曲目自己的采样率
class TrackReader {
public:
    TrackReader(const metadb_handle_ptr& track, const char* field, unsigned rate,
                const t_replaygain_config& gain, abort_callback& abort)
        : field_(field), rate_(rate), abort_(abort) {
        if (!filesystem::g_is_recognized_path(track->get_path())) {
            throw Failure{End::UnsupportedSource, std::format("{}.path uses an unsupported protocol.", field_)};
        }
        // DSD 解码器的 get_info 会报告转换后的 PCM 采样率。用曲目句柄读取源采样率
        reportedRate_ = track->get_full_info_ref(abort_)->info().info_get_int("samplerate");
        file::ptr source;
        if (filesystem::g_is_recognized_and_remote(track->get_path())) {
            filesystem::g_open_read(source, track->get_path(), abort_);
        }
        const bool seekable = !source.is_valid() || SupportsRanges(*source);
        input_entry::g_open_for_decoding(decoder_, source, track->get_path(), abort_);
        if (!decoder_.is_valid()) throw Failure{End::PrepareFailed, std::format("Cannot open {}.path.", field_)};
        const auto index = track->get_subsong_index();
        file_info_impl info;
        decoder_->get_info(index, info, abort_);
        if (!rate_) rate_ = static_cast<unsigned>(reportedRate_);
        length = At(info.get_length(), rate_).value_or(0);
        if (!length) throw Failure{End::UnsupportedSource, std::format("{}.path has no known duration.", field_)};
        scale_ = gain.query_scale(info);
        decoder_->initialize(index, input_flag_no_looping, abort_);
        if (!seekable || !decoder_->can_seek()) CannotSeek();
    }

    std::vector<audio_sample> Read(Frame start, Frame frames) {
        try {
            decoder_->seek(static_cast<double>(start) / rate_, abort_);
        } catch (const exception_io_object_not_seekable&) {
            CannotSeek();
        }
        audio_chunk_impl_temporary chunk;
        std::vector<audio_sample> samples;
        samples.reserve(static_cast<size_t>(frames) * 2);
        while (frames > 0 && decoder_->run(chunk, abort_)) {
            CheckFormat(chunk.get_srate(), chunk.get_channels());
            const Frame count = std::min(frames, static_cast<Frame>(chunk.get_sample_count()));
            if (!count) break;
            if (scale_ != 1) chunk.scale(scale_);
            samples.insert(samples.end(), chunk.get_data(), chunk.get_data() + count * 2);
            frames -= count;
        }
        if (frames) throw Failure{End::PrepareFailed, std::format("{}.path ended {} frames early.", field_, frames)};
        return samples;
    }

    unsigned Rate() const { return rate_; }

    Frame length = 0;

private:
    file_metadata_http::ptr HttpMetadata(file& source) const {
        file_metadata_http::ptr http;
        http &= source.get_metadata_(abort_);
        return http;
    }

    bool SupportsRanges(file& source) const {
        // 服务器忽略 Range 时，解码器仍可能报告可跳转并把文件头当成接缝样本
        if (source.is_in_memory()) return true;
        const auto http = HttpMetadata(source);
        if (!http) return true;
        pfc::string8 ranges;
        if (http->get_http_header("Accept-Ranges", ranges)) return pfc::stricmp_ascii(ranges.c_str(), "bytes") == 0;
        // 未声明范围能力时，用同一文件请求末字节。读取长度可能由客户端截断，须核对实际响应
        const auto size = source.get_size(abort_);
        if (!source.can_seek() || size == filesize_invalid || size < 2) return false;
        try {
            source.seek(size - 1, abort_);
            char last;
            source.read_object(&last, 1, abort_);
            const auto response = HttpMetadata(source);
            if (!response || !response->get_http_header("Content-Range", ranges)) CannotSeek();
            source.reopen(abort_);
            return true;
        } catch (const exception_io_object_not_seekable&) {
            return false;
        }
    }

    [[noreturn]] void CannotSeek() const {
        throw Failure{End::UnsupportedSource, std::format("{}.path cannot seek.", field_)};
    }

    void CheckFormat(unsigned rate, unsigned channels) const {
        const auto result = SourceFormat(reportedRate_, rate, channels, rate_);
        if (result == End::UnsupportedSource) {
            throw Failure{result, std::format("{}.path reports {} Hz but decodes at {} Hz. Both rates must match.",
                field_, reportedRate_, rate)};
        }
        if (result == End::Mismatch) {
            throw Failure{result, std::format("{}.path decoded to {} channel(s) at {} Hz. Expected stereo at {} Hz.",
                field_, channels, rate, rate_)};
        }
    }

    const char* field_;
    unsigned rate_;
    std::int64_t reportedRate_;
    abort_callback& abort_;
    input_decoder::ptr decoder_;
    audio_sample scale_ = 1;
};

void SetTiming(Plan& p, const api::audio::CommitSpliceParams& options, Frame lengthB) {
    p.leave = Seconds(options.from.leaveAt, "from.leaveAt", p.rate, p.length - 1);
    p.enter = Seconds(options.to.enterAt, "to.enterAt", p.nextRate, lengthB - 1);
    p.mark = options.switchAt ? Seconds(*options.switchAt, "switchAt", p.rate, p.total - p.seam, p.seam)
                             : (p.total + 1) / 2;
    if (p.leave + p.mark > p.length) {
        throw Failure{End::Invalid, std::format("from.leaveAt + switchAt is {:.6f} s. Expected at most {:.6f} s.",
            static_cast<double>(p.leave + p.mark) / p.rate, static_cast<double>(p.length) / p.rate)};
    }
    if (p.StartOfB() < 0) {
        throw Failure{End::Invalid, std::format("to.enterAt is {} s. Expected at least {:.6f} s.",
            options.to.enterAt, static_cast<double>(p.total - p.mark) / p.rate)};
    }
}

// 接回点之前的 B 原声，转换成片段的采样率，只用于片段末尾的渐变
std::vector<audio_sample> ReadBeforeReturn(const Plan& p, TrackReader& b) {
    if (p.nextRate == p.rate) return b.Read(p.enter - p.seam, p.seam);
    const auto margin = static_cast<Frame>(SincReach(p.nextRate, p.rate)) + 1;
    const auto first = std::max<Frame>(0, p.enter - Rescale(p.seam, p.rate, p.nextRate) - margin);
    const auto source = b.Read(first, std::min(b.length, p.enter + margin) - first);
    std::vector<audio_sample> converted;
    converted.reserve(static_cast<size_t>(p.seam) * 2);
    for (Frame i = -p.seam; i < 0; ++i) {
        const auto position = static_cast<double>(p.enter - first) + static_cast<double>(i) * p.nextRate / p.rate;
        for (size_t ch = 0; ch < 2; ++ch) {
            converted.push_back(static_cast<audio_sample>(SampleAt(source, position, ch, p.nextRate, p.rate)));
        }
    }
    return converted;
}

bool Blend(Plan& p, TrackReader& track, bool start) {
    const auto original = start ? track.Read(p.leave, p.seam) : ReadBeforeReturn(p, track);
    const auto offset = start ? size_t{0} : static_cast<size_t>(p.total - p.seam) * 2;
    const auto frames = static_cast<size_t>(p.seam);
    double error = 0, energy = 0;
    for (size_t i = 0; i < frames; ++i) {
        const auto ratio = static_cast<double>(i) / static_cast<double>(frames - 1);
        const auto gain = start ? ratio : 1.0 - ratio;
        for (size_t ch = 0; ch < 2; ++ch) {
            const auto index = 2 * i + ch;
            auto& mixed = p.samples[offset + index];
            const double source = original[index];
            error += (mixed - source) * (mixed - source);
            energy += source * source;
            mixed = static_cast<float>(mixed * gain + source * (1.0 - gain));
        }
    }
    // 只提示明显偏差。差值的均方根须同时超过原声的 20% 和 -40 dBFS
    return error > std::max(.04 * energy, .0001 * static_cast<double>(2 * p.seam));
}

// 大块内存的最后一个引用可能触发数万页的回收。显式在工作线程释放内容，
// 避免调度器保留的函数副本把析构推迟到主线程。退出时不再提交新任务
template <class T>
void ReleaseSamples(T storage) noexcept {
    try {
        if (!core_api::are_services_available() || core_api::is_shutting_down() || !core_api::is_main_thread()) return;
        auto pending = std::make_shared<std::optional<T>>(std::move(storage));
        fb2k::inCpuWorkerThread([pending] { pending->reset(); });
    } catch (...) {
        // 派发失败时由当前线程回收
    }
}

void CopySamples(Plan& p, const UploadView& view, abort_callback& abort) {
    // 页面在提交后仍能改写自己的视图。只校验和播放这一份私有副本
    const auto samples = static_cast<size_t>(p.total) * 2;
    p.samples.resize(samples);
    const auto bytes = samples * sizeof(float);
    std::memcpy(p.samples.data(), view.samples.get(), bytes);
    for (size_t i = 0; i < samples; ++i) {
        if (i % BatchSamples == 0) abort.check();
        if (!std::isfinite(p.samples[i])) {
            throw Failure{End::Invalid, std::format("PCM frame {}, channel {} is {}. Expected a finite float32 sample.",
                i / 2, i % 2, p.samples[i])};
        }
    }
}

}  // namespace

Plan::~Plan() {
    if (!samples.empty() || !reference.empty()) {
        ReleaseSamples(std::make_tuple(std::move(samples), std::move(reference), std::move(fade)));
    }
}

UploadView::~UploadView() {
    if (samples) ReleaseSamples(std::move(samples));
}

void UploadView::Fill(HANDLE mapping, size_t bytes, abort_callback& abort) {
    abort.check();
    samples.reset(static_cast<float*>(MapViewOfFile(mapping, FILE_MAP_WRITE, 0, 0, bytes)));
    if (!samples) throw Failure{End::PrepareFailed, std::format("Cannot map {} bytes of uploaded audio.", bytes)};
    // 静音是合法输入。以 NaN 标记页面没有写满的声道和尾部
    const auto count = bytes / sizeof(float);
    for (size_t i = 0; i < count; i += BatchSamples) {
        abort.check();
        std::fill_n(samples.get() + i, std::min(BatchSamples, count - i),
                    std::numeric_limits<float>::quiet_NaN());
    }
}

void Prepare(Plan& p, const Preparation& request, const UploadView& view, abort_callback& abort) {
    abort.check();
    // 路径规范化可能访问存储。主线程只捕获实际播放项，在此核对身份后再读音频
    if (p.from != SubsongUtils::CreateTrackHandle(request.options.from.path)) {
        throw Failure{End::SourceMismatch, "from.path must identify the currently playing track, including its subsong."};
    }
    if (p.to != SubsongUtils::CreateTrackHandle(request.options.to.path)) {
        throw Failure{End::NextMismatch, "to.path must identify the next track, including its subsong."};
    }
    abort.check();
    CopySamples(p, view, abort);
    TrackReader a(p.from, "from", p.rate, request.gain, abort);
    TrackReader b(p.to, "to", request.options.allowRateChange ? 0 : p.rate, request.gain, abort);
    p.nextRate = b.Rate();
    if (p.nextRate != p.rate && !request.gapless) {
        throw Failure{End::Mismatch, std::format("to.path is {} Hz and from.path is {} Hz. allowRateChange requires the "
            "Default output in shared mode, because other outputs pause when the rate changes.", p.nextRate, p.rate)};
    }
    p.length = a.length;
    SetTiming(p, request.options, b.length);
    if (request.locate) {
        const auto position = p.position.load();
        p.referenceStart = At(std::max(0.0, position - .2), p.rate).value_or(0);
        const auto end = std::min(p.length, At(position + std::min(5.0, request.bufferSeconds + 1.5), p.rate).value_or(0));
        if (end <= p.referenceStart) throw Failure{End::Position, "No decoded frames remain near the playback position."};
        p.reference = a.Read(p.referenceStart, end - p.referenceStart);
    }
    p.startMismatch = Blend(p, a, true);
    p.endMismatch = Blend(p, b, false);

    // 换曲前用户移走下一项时，音频线程可直接使用预先淡出的片段
    const auto mark = static_cast<size_t>(p.mark);
    const auto count = static_cast<size_t>(std::min<Frame>(p.total - p.mark, std::llround(.020 * p.rate)));
    p.fade.resize(count * 2);
    for (size_t i = 0; i < count; ++i) {
        const auto gain = static_cast<float>(count - i - 1) / static_cast<float>(std::max<size_t>(1, count - 1));
        p.fade[2 * i] = p.samples[2 * (mark + i)] * gain;
        p.fade[2 * i + 1] = p.samples[2 * (mark + i) + 1] * gain;
    }
}

}  // namespace splice_pcm
