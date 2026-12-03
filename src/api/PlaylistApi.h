#pragma once
#include "pch.h"
#include <nlohmann/json.hpp>

using json = nlohmann::json;

class IPlaylistService;
class IPlaybackService;

// Register all playlist-related APIs with BridgeCore
/** @brief Register the playlist.* API handlers and playlist:* events. */
void RegisterPlaylistApi();

// Service injection for testability
// Set/get the IPlaylistService used by interfaced handlers.
// Default is Fb2kPlaylistService (production). Pass nullptr to reset to default.
void SetPlaylistService(IPlaylistService* service);
IPlaylistService* GetPlaylistService();

// Playback service injection (used by replaceAllAndPlay)
void SetPlaylistApiPlaybackService(IPlaybackService* service);
IPlaybackService* GetPlaylistApiPlaybackService();

// Helper: Get playlist info as JSON
json GetPlaylistInfo(size_t index, bool includeDuration = false);

