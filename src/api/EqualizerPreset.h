#pragma once

// 内置均衡器（foo_dsp_eq）的设置格式：18 个字节，第 n 字节为 v 时第 n 段增益为 (20 − v) dB。
// 原生滑块与 .feq 预设文件的取值都是 −20 到 +20 的整数 dB。
// 格式依据官方 LGPL 源码 v1.1 的行为，本文件按格式独立实现换算

#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <vector>

namespace equalizer_preset {

inline constexpr std::size_t kBandCount = 18;
inline constexpr std::int64_t kMinGainDb = -20;
inline constexpr std::int64_t kMaxGainDb = 20;
inline constexpr std::array<std::int64_t, kBandCount> kBandFrequenciesHz{
    55, 77, 110, 156, 220, 311, 440, 622, 880,
    1200, 1800, 2500, 3500, 5000, 7000, 10000, 14000, 20000};

// 0 dB 对应的字节值
inline constexpr std::int64_t kZeroDbByte = 20;

// 解码出均衡器实际生效的增益。数据长度不是 18 时，均衡器按全部 0 dB 处理，本函数同样返回全部 0 dB。
// 字节按有符号 char 解释，与均衡器一致。0–40 以外的值同样按 20 − v 换算
inline std::vector<std::int64_t> DecodeGains(const void* data, std::size_t size) {
    std::vector<std::int64_t> gains(kBandCount, 0);
    if (data == nullptr || size != kBandCount) return gains;
    const auto* bytes = static_cast<const signed char*>(data);
    for (std::size_t i = 0; i < kBandCount; ++i) gains[i] = kZeroDbByte - bytes[i];
    return gains;
}

// 合法时返回 std::nullopt，否则返回错误信息
inline std::optional<std::string> ValidateGains(const std::vector<std::int64_t>& gains) {
    if (gains.size() != kBandCount) {
        return "gains must have exactly " + std::to_string(kBandCount) + " values";
    }
    for (std::size_t i = 0; i < gains.size(); ++i) {
        if (gains[i] < kMinGainDb || gains[i] > kMaxGainDb) {
            return "gains[" + std::to_string(i) + "] is out of range";
        }
    }
    return std::nullopt;
}

// 调用方须先用 ValidateGains 校验 gains
inline std::array<signed char, kBandCount> EncodeGains(const std::vector<std::int64_t>& gains) {
    std::array<signed char, kBandCount> bytes{};
    for (std::size_t i = 0; i < kBandCount; ++i) {
        bytes[i] = static_cast<signed char>(kZeroDbByte - gains[i]);
    }
    return bytes;
}

} // namespace equalizer_preset
