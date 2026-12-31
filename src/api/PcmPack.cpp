#include "pch.h"
#include "api/PcmPack.h"

#include <algorithm>
#include <utility>

namespace fb2k_pcm {

template <class Sample>
void ConvertSamples(const Sample* src, std::size_t count, float* dst) {
    for (std::size_t i = 0; i < count; ++i) dst[i] = static_cast<float>(src[i]);
}

RangeClipper::RangeClipper(std::uint64_t startFrame, std::optional<std::uint64_t> endFrame, std::uint64_t firstFrame)
    : start_(startFrame), end_(endFrame), position_(firstFrame) {}

RangeClipper::Span RangeClipper::Next(std::uint64_t chunkFrames) {
    Span span;
    const std::uint64_t chunkStart = position_;
    const std::uint64_t chunkEnd = position_ + chunkFrames;
    position_ = chunkEnd;

    const std::uint64_t from = std::max(chunkStart, start_);
    const std::uint64_t to = end_ ? std::min(chunkEnd, *end_) : chunkEnd;
    if (from < to) {
        span.skip = from - chunkStart;
        span.take = to - from;
    } else {
        // Nothing of this chunk is inside the range: all of it lies before the
        // start, or the range already ended.
        span.skip = chunkFrames;
    }
    span.done = end_.has_value() && chunkEnd >= *end_;
    return span;
}

// Even a stream of single frames must leave a complete block after each split.
constexpr std::size_t kBatchFrames = 4096;
constexpr std::size_t kBufferFrames = kBatchFrames + kMinResamplerFrames;

template <class Sample>
ResamplerInput<Sample>::ResamplerInput(std::uint32_t channels, Sink sink)
    : channels_(channels), sink_(std::move(sink)), pending_(kBufferFrames * channels_) {}

template <class Sample>
bool ResamplerInput<Sample>::Append(const Sample* data, std::size_t frames) {
    if (stopped_) return false;
    if (buffered_ >= kMinResamplerFrames && frames >= kMinResamplerFrames && !Send(buffered_)) return false;

    while (frames > 0) {
        const auto take = std::min(frames, kBufferFrames - buffered_);
        std::copy_n(data, take * channels_, pending_.data() + buffered_ * channels_);
        buffered_ += take;
        data += take * channels_;
        frames -= take;
        if (buffered_ == kBufferFrames && !Send(kBatchFrames)) return false;
    }
    return true;
}

template <class Sample>
bool ResamplerInput<Sample>::Send(std::size_t frames) {
    if (!sink_(pending_.data(), frames)) {
        stopped_ = true;
        return false;
    }
    buffered_ -= frames;
    if (buffered_ > 0) std::copy_n(pending_.data() + frames * channels_, buffered_ * channels_, pending_.data());
    return true;
}

template <class Sample>
bool ResamplerInput<Sample>::Finish() {
    return !stopped_ && (buffered_ == 0 || Send(buffered_));
}

template <class Sample>
PlanarPacker<Sample>::PlanarPacker(float* data, std::uint32_t capacityFrames, std::uint32_t inputChannels, bool mono)
    : data_(data), capacity_(capacityFrames), inputChannels_(inputChannels), mono_(mono) {}

template <class Sample>
bool PlanarPacker<Sample>::Append(const Sample* interleaved, std::uint64_t frames) {
    const std::uint32_t room = capacity_ - written_;
    if (frames > room) truncated_ = true;
    const auto count = static_cast<std::uint32_t>(std::min<std::uint64_t>(frames, room));
    const std::uint32_t channels = inputChannels_;
    if (mono_) {
        float* out = data_ + written_;
        const double scale = channels > 0 ? 1.0 / channels : 0.0;
        for (std::uint32_t i = 0; i < count; ++i) {
            const Sample* frame = interleaved + static_cast<std::size_t>(i) * channels;
            double sum = 0.0;
            for (std::uint32_t c = 0; c < channels; ++c) sum += frame[c];
            out[i] = static_cast<float>(sum * scale);
        }
    } else {
        for (std::uint32_t c = 0; c < channels; ++c) {
            float* out = data_ + static_cast<std::size_t>(c) * capacity_ + written_;
            for (std::uint32_t i = 0; i < count; ++i) {
                out[i] = static_cast<float>(interleaved[static_cast<std::size_t>(i) * channels + c]);
            }
        }
    }
    written_ += count;
    return !truncated_;
}

template void ConvertSamples<float>(const float*, std::size_t, float*);
template void ConvertSamples<double>(const double*, std::size_t, float*);
template class ResamplerInput<float>;
template class ResamplerInput<double>;
template class PlanarPacker<float>;
template class PlanarPacker<double>;

}  // namespace fb2k_pcm
