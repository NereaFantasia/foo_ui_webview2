#pragma once
#include "pch.h"

// ============================================
// Playback Callback Registration
// ============================================

// Initialize playback callbacks
// This will create a play_callback that sends events to JavaScript via Bridge
void InitPlaybackCallbacks();

// 重新起播的曲目打开后回到原来的位置。起播之后立即 seek 会被核心忽略，所以先登记，
// 等 on_playback_new_track 到达时再 seek。只在主线程调用。
namespace playback_resume {
// 登记下一首打开的曲目要回到的位置；paused 为真时 seek 之后暂停。10 秒内没有曲目打开就作废。
void Arm(double position, bool paused);
}

