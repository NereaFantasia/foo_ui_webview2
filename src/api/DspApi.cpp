// DspApi.cpp - DSP Chain Management API
// Provides control over foobar2000's DSP processing chain

#include "pch.h"
#include "api/DspApi.h"
#include "api/TypedApi.h"
#include "api/generated/DspSchema.h"

#include <foobar2000/SDK/dsp.h>
#include <foobar2000/SDK/dsp_manager.h>
#include "api/EqualizerPreset.h"
#include "api/SplicePlan.h"
#include "utils/GuidUtils.h"

namespace {
    namespace dsp = api::dsp;
    using GuidUtils::GuidToString;
    using GuidUtils::StringToGuid;

    // 内置均衡器 foo_dsp_eq 的 DSP GUID {82AEF845-DCC3-4DA5-9D80-E9A972B2140D}
    constexpr GUID kEqualizerGuid = {0x82aef845, 0xdcc3, 0x4da5, {0x9d, 0x80, 0xe9, 0xa9, 0x72, 0xb2, 0x14, 0x0d}};

    // 增益写入持续到达期间持有实时编辑范围（foobar2000 2.25 起），最后一次写入 5 秒后释放。
    // 取得范围约 1 秒后生效延迟才会降低，释放过早会使拖动停顿之后的改动重新变慢。只在主线程访问
    class LiveEditScope {
    public:
        void Touch() {
            if (scope_.is_empty()) {
                auto manager = dsp_config_manager_v3::tryGet();
                if (manager.is_empty()) return;
                scope_ = manager->acquire_live_edit_scope();
            }
            // 传入已有的计时器 id 时重设该计时器
            timer_ = SetTimer(nullptr, timer_, kIdleReleaseMs, &LiveEditScope::OnTimer);
        }

        void Release() {
            if (timer_ != 0) {
                KillTimer(nullptr, timer_);
                timer_ = 0;
            }
            scope_.release();
        }

    private:
        static constexpr UINT kIdleReleaseMs = 5000;
        static void CALLBACK OnTimer(HWND, UINT, UINT_PTR, DWORD);

        service_ptr scope_;
        UINT_PTR timer_ = 0;
    };

    LiveEditScope g_liveEditScope;

    void CALLBACK LiveEditScope::OnTimer(HWND, UINT, UINT_PTR, DWORD) {
        g_liveEditScope.Release();
    }

    class DspApiShutdownInitQuit : public initquit {
    public:
        void on_quit() override { g_liveEditScope.Release(); }
    };
    initquit_factory_t<DspApiShutdownInitQuit> g_dspApiShutdownInitQuit;

    // 以缺省数据的长度核对格式。均衡器换用其他格式时视为不可用，避免写入 18 字节的数据
    bool EqualizerAvailable() {
        dsp_preset_impl preset;
        return dsp_entry::g_get_default_preset(preset, kEqualizerGuid)
            && preset.get_data_size() == equalizer_preset::kBandCount;
    }

    template <typename State>
    State ReadEqualizerState() {
        State state;
        state.frequencies.assign(equalizer_preset::kBandFrequenciesHz.begin(),
                                 equalizer_preset::kBandFrequenciesHz.end());
        state.available = EqualizerAvailable();
        dsp_preset_impl preset;
        state.enabled = dsp_config_manager::get()->core_query_dsp(kEqualizerGuid, preset);
        if (state.available && state.enabled) {
            state.gains = equalizer_preset::DecodeGains(preset.get_data(), preset.get_data_size());
        }
        return state;
    }

    dsp_preset_impl MakeEqualizerPreset(const std::vector<std::int64_t>& gains) {
        const auto bytes = equalizer_preset::EncodeGains(gains);
        dsp_preset_impl preset;
        preset.set_owner(kEqualizerGuid);
        preset.set_data(bytes.data(), bytes.size());
        return preset;
    }

    // 把设置对话框的每次改动写回链中原位置的项。
    // 该位置的 GUID 改变时视为该项已被移走，此后的改动全部丢弃，因为数据写进其他 DSP 可能使其崩溃。
    // v3 对话框只经 dsp_dialog_done 报告取消，不自行恢复，因此取消时由宿主写回打开前的设置
    class ConfigDialogSession : public dsp_preset_edit_callback_v2 {
    public:
        ConfigDialogSession(size_t index, const dsp_preset& initial, HWND owner) : index_(index), owner_(owner) {
            initial_.copy(initial);
            last_.copy(initial);
        }

        void get_preset(dsp_preset& out) override { out.copy(last_); }

        void set_preset(const dsp_preset& preset) override { Write(preset); }

        void dsp_dialog_done(bool ok) override {
            if (!ok) Write(initial_);
            done_ = true;
            // SDK 的对话框助手在本回调之后才销毁对话框。此时重新启用所有者窗口，
            // 激活状态会回到所有者，而不是转到其他程序的窗口
            EnableOwner();
        }

        void EnableOwner() {
            if (owner_ != nullptr) EnableWindow(owner_, TRUE);
            owner_ = nullptr;
        }

        bool Done() const { return done_; }
        bool Gone() const { return gone_; }
        bool Changed() const { return last_ != initial_; }

    private:
        void Write(const dsp_preset& preset) {
            if (gone_ || preset.get_owner() != last_.get_owner()) return;
            auto manager = dsp_config_manager::get();
            dsp_chain_config_impl chain;
            manager->get_core_settings(chain);
            if (index_ >= chain.get_count() || chain.get_item(index_).get_owner() != last_.get_owner()) {
                gone_ = true;
                return;
            }
            last_.copy(preset);
            if (chain.get_item(index_) == preset) return;
            chain.replace_item(preset, index_);
            manager->set_core_settings(chain);
        }

        size_t index_;
        HWND owner_;
        dsp_preset_impl initial_;
        dsp_preset_impl last_;
        bool gone_ = false;
        bool done_ = false;
    };

    // 非模态的设置对话框打开期间在主线程派发消息，直到对话框报告关闭，效果同模态对话框。
    // 收到 WM_QUIT 时重新投递并提前返回
    void RunMessageLoopUntil(const ConfigDialogSession& session) {
        MSG msg;
        while (!session.Done()) {
            const BOOL got = GetMessageW(&msg, nullptr, 0, 0);
            if (got == 0) {
                PostQuitMessage(static_cast<int>(msg.wParam));
                return;
            }
            if (got == -1) return;
            // 只对对话框调用 IsDialogMessage。用在其他窗口上，它会截获页面收到的 Tab 与回车键
            const HWND root = msg.hwnd != nullptr ? GetAncestor(msg.hwnd, GA_ROOT) : nullptr;
            wchar_t className[16] = {};
            if (root != nullptr && GetClassNameW(root, className, 16) > 0 &&
                wcscmp(className, L"#32770") == 0 && IsDialogMessageW(root, &msg)) {
                continue;
            }
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }

    bool g_configDialogOpen = false;


    //==========================================================================
    // dsp.getChain - Get current DSP chain configuration
    //==========================================================================
    api::Result<dsp::GetChainResult> DspGetChain(const dsp::GetChainParams& /*params*/) {
        try {
            auto dsp_mgr = dsp_config_manager::get();
            dsp_chain_config_impl chain;
            dsp_mgr->get_core_settings(chain);

            dsp::GetChainResult result;
            for (size_t i = 0; i < chain.get_count(); i++) {
                const dsp_preset& preset = chain.get_item(i);
                GUID owner = preset.get_owner();

                pfc::string8 name;
                dsp_entry::g_name_from_guid(name, owner);

                dsp::DspChainEntry entry;
                entry.index = static_cast<std::int64_t>(i);
                entry.guid = GuidToString(owner);
                entry.name = name.get_ptr();
                result.dsps.push_back(std::move(entry));
            }

            // Both keys are always present so callers never have to probe for
            // them: null / -1 means "no preset selected" or "presets not
            // supported by this host".
            result.activePreset = std::nullopt;
            result.activePresetIndex = -1;

            try {
                auto dsp_mgr_v2 = dsp_config_manager_v2::get();
                const size_t selected = SelectedDspPreset();
                if (selected != pfc::infinite_size) {
                    pfc::string8 presetName;
                    dsp_mgr_v2->get_preset_name(selected, presetName);
                    result.activePreset = std::string(presetName.get_ptr());
                    result.activePresetIndex = static_cast<std::int64_t>(selected);
                }
            } catch (...) {
                // Host without dsp_config_manager_v2: keep the null / -1 defaults.
            }

            return result;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    //==========================================================================
    // dsp.getPresets - Get available DSP presets
    //==========================================================================
    api::Result<dsp::GetPresetsResult> DspGetPresets(const dsp::GetPresetsParams& /*params*/) {
        try {
            auto dsp_mgr_v2 = dsp_config_manager_v2::get();

            size_t count = dsp_mgr_v2->get_preset_count();
            const size_t selected = SelectedDspPreset();

            dsp::GetPresetsResult result;
            for (size_t i = 0; i < count; i++) {
                pfc::string8 name;
                dsp_mgr_v2->get_preset_name(i, name);
                dsp::DspPresetEntry entry;
                entry.index = static_cast<std::int64_t>(i);
                entry.name = name.get_ptr();
                entry.active = (i == selected);
                result.presets.push_back(std::move(entry));
            }

            // pfc::infinite_size is not representable as a JS number, so it is
            // normalized to -1 instead of overflowing into an unusable float.
            result.count = static_cast<std::int64_t>(count);
            result.selectedIndex = selected == pfc::infinite_size
                ? -1
                : static_cast<std::int64_t>(selected);
            return result;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    //==========================================================================
    // dsp.applyPreset - Apply a DSP preset by name or index
    //==========================================================================
    api::Result<dsp::ApplyPresetResult> DspApplyPreset(const dsp::ApplyPresetParams& params) {
        try {
            auto dsp_mgr_v2 = dsp_config_manager_v2::get();

            size_t targetIndex = pfc::infinite_size;

            // Find by index
            if (params.index) {
                targetIndex = static_cast<size_t>(*params.index);
            }
            // Find by name
            else if (params.name) {
                const std::string& targetName = *params.name;
                size_t count = dsp_mgr_v2->get_preset_count();

                for (size_t i = 0; i < count; i++) {
                    pfc::string8 name;
                    dsp_mgr_v2->get_preset_name(i, name);
                    if (targetName == name.get_ptr()) {
                        targetIndex = i;
                        break;
                    }
                }

                if (targetIndex == pfc::infinite_size) {
                    return api::Fail("Preset not found: " + targetName, ApiErrorCode::NOT_FOUND);
                }
            } else {
                return api::Fail("name or index parameter required", ApiErrorCode::INVALID_PARAMS);
            }

            if (targetIndex >= dsp_mgr_v2->get_preset_count()) {
                return api::Fail("Invalid preset index", ApiErrorCode::INVALID_INDEX);
            }

            // Apply preset
            dsp_mgr_v2->select_preset(targetIndex);

            pfc::string8 appliedName;
            dsp_mgr_v2->get_preset_name(targetIndex, appliedName);

            dsp::ApplyPresetResult result;
            result.appliedPreset = appliedName.get_ptr();
            result.appliedIndex = static_cast<std::int64_t>(targetIndex);
            return result;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    //==========================================================================
    // dsp.getAvailable - Get list of available DSP processors
    //==========================================================================
    api::Result<dsp::GetAvailableResult> DspGetAvailable(const dsp::GetAvailableParams& /*params*/) {
        try {
            dsp::GetAvailableResult result;

            service_enum_t<dsp_entry> e;
            dsp_entry::ptr ptr;
            dsp_chain_config_impl presets;

            while (e.next(ptr)) {
                if (ptr->enumerate_default_presets_(presets) && !presets.get_count()) continue;
                pfc::string8 name;
                ptr->get_name(name);

                dsp::DspAvailableEntry entry;
                entry.guid = GuidToString(ptr->get_guid());
                entry.name = name.get_ptr();
                entry.hasConfig = ptr->have_config_popup();
                result.dsps.push_back(std::move(entry));
            }

            result.count = static_cast<std::int64_t>(result.dsps.size());
            return result;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    //==========================================================================
    // dsp.addDsp - Add a DSP to the chain
    //==========================================================================
    api::Result<dsp::AddDspResult> DspAddDsp(const dsp::AddDspParams& params) {
        const std::int64_t position = params.position;

        GUID guid;
        if (!StringToGuid(params.guid, guid)) {
            return api::Fail("Invalid GUID format", ApiErrorCode::INVALID_PARAMS);
        }

        try {
            // Get default preset for this DSP
            dsp_preset_impl preset;
            if (!dsp_entry::g_get_default_preset(preset, guid)) {
                return api::Fail("DSP not found or no default preset", ApiErrorCode::NOT_FOUND);
            }

            // Get current chain
            auto dsp_mgr = dsp_config_manager::get();
            dsp_chain_config_impl chain;
            dsp_mgr->get_core_settings(chain);

            // Insert at position; -1 or past the end appends.
            std::int64_t landed;
            if (position < 0 || position >= static_cast<std::int64_t>(chain.get_count())) {
                landed = static_cast<std::int64_t>(chain.get_count());
                chain.insert_item(preset, chain.get_count());
            } else {
                landed = position;
                chain.insert_item(preset, static_cast<size_t>(position));
            }

            // Apply new chain
            dsp_mgr->set_core_settings(chain);

            pfc::string8 name;
            dsp_entry::g_name_from_guid(name, guid);

            dsp::AddDspResult result;
            result.addedDsp = name.get_ptr();
            result.position = landed;
            return result;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    //==========================================================================
    // dsp.removeDsp - Remove a DSP from the chain
    //==========================================================================
    api::Result<dsp::RemoveDspResult> DspRemoveDsp(const dsp::RemoveDspParams& params) {
        const size_t index = static_cast<size_t>(params.index);

        try {
            auto dsp_mgr = dsp_config_manager::get();
            dsp_chain_config_impl chain;
            dsp_mgr->get_core_settings(chain);

            if (index >= chain.get_count()) {
                return api::Fail("Index out of range", ApiErrorCode::INVALID_INDEX);
            }

            // Get name before removing
            const dsp_preset& preset = chain.get_item(index);
            pfc::string8 name;
            dsp_entry::g_name_from_guid(name, preset.get_owner());

            // Remove
            chain.remove_item(index);

            // Apply
            dsp_mgr->set_core_settings(chain);

            dsp::RemoveDspResult result;
            result.removedDsp = name.get_ptr();
            result.removedIndex = static_cast<std::int64_t>(index);
            return result;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    //==========================================================================
    // dsp.moveDsp - Move a DSP within the chain
    //==========================================================================
    api::Result<dsp::MoveDspResult> DspMoveDsp(const dsp::MoveDspParams& params) {
        const size_t from = static_cast<size_t>(params.from);
        const size_t to = static_cast<size_t>(params.to);

        try {
            auto dsp_mgr = dsp_config_manager::get();
            dsp_chain_config_impl chain;
            dsp_mgr->get_core_settings(chain);

            if (from >= chain.get_count() || to >= chain.get_count()) {
                return api::Fail("Index out of range", ApiErrorCode::INVALID_INDEX);
            }

            dsp::MoveDspResult result;
            result.from = params.from;
            result.to = params.to;

            if (from == to) {
                result.message = "No change needed";
                return result;
            }

            // Get the preset to move
            dsp_preset_impl preset;
            preset.copy(chain.get_item(from));
            pfc::string8 name;
            dsp_entry::g_name_from_guid(name, preset.get_owner());

            // Remove from original position. The chain is now one shorter, so
            // inserting at `to` already yields final index `to` — subtracting 1
            // for upward moves would over-correct (a 1-slot upward move would
            // become a no-op, and nothing could reach the tail).
            chain.remove_item(from);
            chain.insert_item(preset, to);

            // Apply
            dsp_mgr->set_core_settings(chain);

            result.movedDsp = std::string(name.get_ptr());
            return result;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    //==========================================================================
    // dsp.setChain - Set complete DSP chain (advanced)
    //==========================================================================
    api::Result<dsp::SetChainResult> DspSetChain(const dsp::SetChainParams& params) {
        try {
            dsp_chain_config_impl newChain;

            // Every entry must resolve to an installed DSP. Skipping bad entries
            // silently would apply a shorter chain than the caller asked for while
            // still reporting success, so each failure mode rejects the whole call
            // with an index-tagged reason instead. Shape and empty-guid errors are
            // the generated parser's, under the same dsps[i] prefix.
            for (size_t i = 0; i < params.dsps.size(); i++) {
                const std::string& guidStr = params.dsps[i].guid;
                const std::string at = "dsps[" + std::to_string(i) + "]";

                GUID guid;
                if (!StringToGuid(guidStr, guid)) {
                    return api::Fail(at + ": Invalid GUID format: " + guidStr, ApiErrorCode::INVALID_PARAMS);
                }

                // A well-formed GUID for a DSP that is not installed (component
                // removed, typo in a hand-built GUID) lands here.
                dsp_preset_impl preset;
                if (!dsp_entry::g_get_default_preset(preset, guid)) {
                    return api::Fail(at + ": DSP not found or no default preset: " + guidStr, ApiErrorCode::NOT_FOUND);
                }

                newChain.insert_item(preset, newChain.get_count());
            }

            auto dsp_mgr = dsp_config_manager::get();
            dsp_mgr->set_core_settings(newChain);

            dsp::SetChainResult result;
            result.count = static_cast<std::int64_t>(newChain.get_count());
            return result;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    //==========================================================================
    // dsp.getEqualizer / dsp.setEqualizer - Built-in equalizer
    //==========================================================================
    api::Result<dsp::GetEqualizerResult> DspGetEqualizer(const dsp::GetEqualizerParams& /*params*/) {
        try {
            return ReadEqualizerState<dsp::GetEqualizerResult>();
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    api::Result<dsp::SetEqualizerResult> DspSetEqualizer(const dsp::SetEqualizerParams& params) {
        if (!params.gains.has_value() && !params.enabled.has_value()) {
            return api::Fail("gains or enabled is required", ApiErrorCode::INVALID_PARAMS);
        }
        // 停用会移除链中的均衡器，宿主无处保存这组增益
        if (params.gains && params.enabled == false) {
            return api::Fail("gains cannot be combined with enabled: false", ApiErrorCode::INVALID_PARAMS);
        }
        if (params.gains) {
            if (auto error = equalizer_preset::ValidateGains(*params.gains)) {
                return api::Fail(*error, ApiErrorCode::INVALID_PARAMS);
            }
        }

        try {
            if (!EqualizerAvailable()) {
                return api::Fail("The built-in equalizer is not available", ApiErrorCode::NOT_SUPPORTED);
            }
            auto manager = dsp_config_manager::get();
            if (params.enabled == false) {
                manager->core_disable_dsp(kEqualizerGuid);
            } else {
                dsp_preset_impl current;
                const bool present = manager->core_query_dsp(kEqualizerGuid, current);
                // 只传 gains 时不启用均衡器。其他界面刚停用均衡器时，延迟到达的写入因此不会撤销这次停用
                if (!present && !params.enabled.has_value()) {
                    return api::Fail("The equalizer is not in the DSP chain", ApiErrorCode::NOT_FOUND);
                }
                if (params.gains) {
                    g_liveEditScope.Touch();
                    manager->core_enable_dsp(MakeEqualizerPreset(*params.gains));
                } else if (!present) {
                    manager->core_enable_dsp(
                        MakeEqualizerPreset(std::vector<std::int64_t>(equalizer_preset::kBandCount, 0)));
                }
            }
            return ReadEqualizerState<dsp::SetEqualizerResult>();
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

    //==========================================================================
    // dsp.showConfig - Open a chain entry's native settings dialog
    //==========================================================================
    api::Result<dsp::ShowConfigResult> DspShowConfig(const dsp::ShowConfigParams& params,
                                                      const CallerContext& caller) {
        // 对话框的消息循环会派发桥接消息，页面可能在对话框打开期间再次调用本方法
        if (g_configDialogOpen) {
            return api::Fail("Another DSP settings dialog is open", ApiErrorCode::BUSY);
        }

        try {
            dsp_chain_config_impl chain;
            dsp_config_manager::get()->get_core_settings(chain);
            const auto index = static_cast<size_t>(params.index);
            if (index >= chain.get_count()) {
                return api::Fail("Index out of range", ApiErrorCode::INVALID_INDEX);
            }
            dsp_preset_impl initial;
            initial.copy(chain.get_item(index));
            const GUID owner = initial.get_owner();

            if (params.guid) {
                GUID expected;
                if (!StringToGuid(*params.guid, expected)) {
                    return api::Fail("Invalid GUID format", ApiErrorCode::INVALID_PARAMS);
                }
                if (expected != owner) {
                    return api::Fail("The entry at index is " + GuidToString(owner), ApiErrorCode::STALE_TARGET);
                }
            }

            const auto entry = dsp_entry::g_get_interface(owner);
            if (entry.is_empty() || !entry->have_config_popup()) {
                return api::Fail("This DSP has no settings dialog", ApiErrorCode::NOT_SUPPORTED);
            }

            HWND parent = caller.callerHwnd ? GetAncestor(caller.callerHwnd, GA_ROOT) : nullptr;
            if (parent == nullptr) parent = core_api::get_main_window();

            auto session = fb2k::service_new<ConfigDialogSession>(index, initial, parent);
            {
                pfc::vartoggle_t<bool> dialogOpen(g_configDialogOpen, true);
                // 返回非空对象时对话框是非模态的。须持有该对象到对话框关闭，释放它会请求关闭对话框。
                // DSP 不支持 v3 时，SDK 改用阻塞的旧接口，返回空对象时对话框已经关闭
                service_ptr dialog = entry->show_config_popup_v3_(parent, session);
                if (dialog.is_valid() && !session->Done()) {
                    EnableWindow(parent, FALSE);
                    RunMessageLoopUntil(*session);
                }
                session->EnableOwner();
            }

            dsp::ShowConfigResult result;
            result.changed = session->Changed();
            result.targetGone = session->Gone();
            return result;
        } catch (const std::exception& e) {
            return api::Fail(e.what(), ApiErrorCode::OPERATION_FAILED);
        }
    }

} // anonymous namespace

//==========================================================================
// Register DSP API
//==========================================================================
size_t SelectedDspPreset() {
    auto manager = dsp_config_manager_v2::get();
    const size_t count = manager->get_preset_count();
    if (const size_t selected = manager->get_selected_preset(); selected < count) return selected;

    // 核心按整条链的内容判断选中的预设。过渡 DSP 在链里时，去掉它再比对
    dsp_chain_config_impl chain;
    manager->get_core_settings(chain);
    if (!chain.disable_dsp(splice_pcm::DspId)) return pfc::infinite_size;
    for (size_t i = 0; i < count; i++) {
        dsp_chain_config_impl preset;
        manager->get_preset_data(i, preset);
        if (preset == chain) return i;
    }
    return pfc::infinite_size;
}

void RegisterDspApi() {
    api::RegisterApi("dsp.getChain", DspGetChain);
    api::RegisterApi("dsp.getPresets", DspGetPresets);
    api::RegisterApi("dsp.applyPreset", DspApplyPreset);
    api::RegisterApi("dsp.getAvailable", DspGetAvailable);
    api::RegisterApi("dsp.addDsp", DspAddDsp);
    api::RegisterApi("dsp.removeDsp", DspRemoveDsp);
    api::RegisterApi("dsp.moveDsp", DspMoveDsp);
    api::RegisterApi("dsp.setChain", DspSetChain);
    api::RegisterApi("dsp.getEqualizer", DspGetEqualizer);
    api::RegisterApi("dsp.setEqualizer", DspSetEqualizer);
    api::RegisterApi("dsp.showConfig", DspShowConfig);

    LOG("DSP API registered (11 APIs)");
}
