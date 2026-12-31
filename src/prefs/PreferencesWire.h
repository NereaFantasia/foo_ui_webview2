#pragma once

#include "prefs/PreferencesFields.h"

#include <array>
#include <optional>
#include <string_view>

namespace prefs_wire {

// 数组下标与 BackdropEffect、LanguageOverride 的存储值一致
inline constexpr std::array<std::string_view, prefs_fields::overview::kBackdropCount> kBackdropNames{
    "none", "mica", "mica-alt", "acrylic", "tabbed"};
inline constexpr std::array<std::string_view, prefs_fields::overview::kLanguageCount> kLanguageNames{
    "auto", "en", "zh"};

template <size_t N>
std::optional<int> IndexOf(const std::array<std::string_view, N>& names, std::string_view name) {
    for (size_t i = 0; i < N; ++i) {
        if (names[i] == name) return static_cast<int>(i);
    }
    return std::nullopt;
}

inline std::string_view BackdropName(int index) {
    using namespace prefs_fields::overview;
    return kBackdropNames.at(prefs_draft::SanitizeEnum(index, kBackdropCount, kDefaultBackdrop));
}

inline std::string_view LanguageName(int index) {
    using namespace prefs_fields::overview;
    return kLanguageNames.at(prefs_draft::SanitizeEnum(index, kLanguageCount, kDefaultLanguage));
}

inline std::optional<int> BackdropIndex(std::string_view name) { return IndexOf(kBackdropNames, name); }
inline std::optional<int> LanguageIndex(std::string_view name) { return IndexOf(kLanguageNames, name); }

}  // namespace prefs_wire
