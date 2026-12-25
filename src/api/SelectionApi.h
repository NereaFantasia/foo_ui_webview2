#pragma once
#include "pch.h"

// ============================================
// Selection API Registration
// ============================================

// Register all selection-related APIs with BridgeCore
/** @brief Register the selection.* API handlers. */
void RegisterSelectionApi();

/** @brief Wire name of a ui_selection_manager selection type, "unknown" for unlisted GUIDs. */
std::string GetSelectionTypeString(const GUID& type);
