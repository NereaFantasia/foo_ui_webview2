#pragma once

#include "prefs/PreferencesDraft.h"

#include <array>
#include <span>

namespace prefs_store {

enum class Section { Overview, Window, Performance, Developer };

inline constexpr std::array kSections{Section::Overview, Section::Window, Section::Performance, Section::Developer};

// 字段下标只在所属的组内有效。读取的是持久化偏好，窗口临时覆盖的值不参与比较
const prefs_draft::FieldTable& Fields(Section section);
prefs_draft::Snapshot Read(Section section);

// 界面初始化前记录的重启判定基线。无需重启的字段保留默认值
const prefs_draft::Snapshot& Startup(Section section);

// 调用方先校验整份草稿。单项写入后立即读回核对，失败时保留之前已写成的项
bool WriteField(Section section, size_t field, const prefs_draft::Snapshot& value);

// 在主线程按组刷新已写成的项。导航异步完成，未创建的窗口在创建时读取偏好
void AfterWrite(Section section, std::span<const size_t> written);

}  // namespace prefs_store
