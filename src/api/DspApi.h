#pragma once

#include "BridgeCore.h"

// ============================================
// DSP Chain Management API
// ============================================
// dsp.getChain     - Get current DSP chain configuration
// dsp.setChain     - Set DSP chain configuration
// dsp.getPresets   - Get available DSP presets
// dsp.applyPreset  - Apply a DSP preset
// dsp.getAvailable - Get list of available DSP processors
// dsp.addDsp       - Add a DSP to the chain
// dsp.removeDsp    - Remove a DSP from the chain
// dsp.moveDsp      - Move a DSP within the chain

/** @brief Register the dsp.* API handlers. */
void RegisterDspApi();

/** @brief 当前选中的 DSP 预设序号，没有时为 pfc::infinite_size。宿主临时加入的过渡 DSP 不算用户改动。只在主线程调用 */
size_t SelectedDspPreset();
