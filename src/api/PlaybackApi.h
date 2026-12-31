#pragma once
#include "pch.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

class IPlaybackService;

namespace playback_order {
enum Index {
    ORDER_DEFAULT = 0,
    ORDER_REPEAT_PLAYLIST = 1,
    ORDER_REPEAT_TRACK = 2,
    ORDER_RANDOM = 3,
    ORDER_SHUFFLE_TRACKS = 4,
    ORDER_SHUFFLE_ALBUMS = 5,
    ORDER_SHUFFLE_FOLDERS = 6,
};
} // namespace playback_order

// 自动模式下，单曲循环也使用单曲增益，未知的播放顺序按专辑处理
constexpr bool PlaybackOrderUsesTrackGain(int order) {
    using enum playback_order::Index;
    return order == ORDER_REPEAT_TRACK || order == ORDER_RANDOM || order == ORDER_SHUFFLE_TRACKS;
}

// Register all playback-related APIs with BridgeCore
/** @brief Register the playback.* API handlers and playback:* events. */
void RegisterPlaybackApi();

// Service injection for testability
// Set/get the IPlaybackService used by interfaced handlers.
// Default is Fb2kPlaybackService (production). Pass nullptr to reset to default.
void SetPlaybackService(IPlaybackService* service);
IPlaybackService* GetPlaybackService();
