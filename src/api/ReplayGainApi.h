#pragma once

#include "BridgeCore.h"
#include <foobar2000/SDK/replaygain.h>
#include <optional>

// ============================================
// ReplayGain Settings API
// ============================================
// replaygain.getSettings - Get all ReplayGain settings
// replaygain.getMode     - Get current mode
// replaygain.setMode     - Set processing mode
// replaygain.getPreamp   - Get preamp values
// replaygain.setPreamp   - Set preamp values

/** @brief Register the replaygain.* API handlers. */
void RegisterReplayGainApi();

struct PlaybackGainSettings {
    t_replaygain_config config;
    std::optional<int> playbackOrder;
};

// 在主线程按当前播放顺序确定增益来源。异步任务使用这份配置，不再读取播放设置
PlaybackGainSettings GetPlaybackGainSettings();
