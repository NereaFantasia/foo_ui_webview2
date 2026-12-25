#pragma once
#include "pch.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

class IPlaybackService;

// Register all playback-related APIs with BridgeCore
/** @brief Register the playback.* API handlers and playback:* events. */
void RegisterPlaybackApi();

// Service injection for testability
// Set/get the IPlaybackService used by interfaced handlers.
// Default is Fb2kPlaybackService (production). Pass nullptr to reset to default.
void SetPlaybackService(IPlaybackService* service);
IPlaybackService* GetPlaybackService();
