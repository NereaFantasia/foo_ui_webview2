#pragma once

#include "prefs/PreferencesStore.h"

void RegisterPrefsApi();

// 在主线程收集同一次“应用”中各页已成功写入的字段
void NotifyPreferencesChanged(prefs_store::Section section, std::span<const size_t> written);
