// ============================================
// I18n.cpp - 界面语言判定：偏好设置里的覆盖优先，否则跟随 Windows 界面语言
// ============================================

#include "pch.h"
#include "utils/I18n.h"

#include <mutex>

namespace i18n {

namespace {

// 语言覆盖设置 GUID
// {A9C3F1E4-7B62-4D58-9E0A-3F5B8C1D2E70}
constexpr GUID guid_cfg_language_override =
    { 0xa9c3f1e4, 0x7b62, 0x4d58, { 0x9e, 0x0a, 0x3f, 0x5b, 0x8c, 0x1d, 0x2e, 0x70 } };

cfg_var_modern::cfg_int cfg_language_override(
    guid_cfg_language_override,
    static_cast<int>(LanguageOverride::Auto));

std::mutex g_mutex;
bool g_resolved = false;         // 判定是否已缓存
bool g_isChinese = false;        // 缓存的判定结果
LanguageSource g_source = LanguageSource::Unresolved;

const char* SourceName(LanguageSource source) {
    switch (source) {
        case LanguageSource::Override:  return "override";
        case LanguageSource::OsUi:      return "os";
        default:                        return "unresolved";
    }
}

} // namespace

bool IsChineseLocale() {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_resolved) return g_isChinese;

    const auto overrideMode = static_cast<LanguageOverride>(cfg_language_override.get());
    if (overrideMode == LanguageOverride::English || overrideMode == LanguageOverride::Chinese) {
        g_isChinese = (overrideMode == LanguageOverride::Chinese);
        g_source = LanguageSource::Override;
    } else {
        // 安装英文版 foobar2000 不代表用户需要英文界面，因此取 Windows 界面语言
        g_isChinese = PRIMARYLANGID(GetUserDefaultUILanguage()) == LANG_CHINESE;
        g_source = LanguageSource::OsUi;
    }
    g_resolved = true;

    console_log::printf("[WebView2 UI] i18n: language=%s source=%s",
                    g_isChinese ? "zh" : "en", SourceName(g_source));
    return g_isChinese;
}

LanguageSource GetLanguageSource() {
    std::lock_guard<std::mutex> lock(g_mutex);
    return g_source;
}

LanguageOverride GetLanguageOverride() {
    const int raw = static_cast<int>(cfg_language_override.get());
    switch (raw) {
        case static_cast<int>(LanguageOverride::English): return LanguageOverride::English;
        case static_cast<int>(LanguageOverride::Chinese): return LanguageOverride::Chinese;
        default: return LanguageOverride::Auto;
    }
}

void SetLanguageOverride(LanguageOverride value) {
    cfg_language_override.set(static_cast<int>(value));
    InvalidateLanguageCache();
}

void InvalidateLanguageCache() {
    std::lock_guard<std::mutex> lock(g_mutex);
    g_resolved = false;
    g_source = LanguageSource::Unresolved;
}

} // namespace i18n
