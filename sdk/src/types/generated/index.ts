// ─────────────────────────────────────────────────────────────
// GENERATED FILE — DO NOT EDIT
// File: sdk/src/types/generated/index.ts
// Source: src/api/schema/*.ts
// Emitter: scripts/gen_sdk_types.mjs
// Regenerate: npm run gen:types (in sdk/) or `node scripts/gen_sdk_types.mjs --all`
// ─────────────────────────────────────────────────────────────

/* eslint-disable */

// ── Barrel re-export ─────────────────────────────────────────────────────
export * from './schema-types.js';
export * from './params.js';
export * from './responses.js';
export * from './events.js';
// ── API-method map (tuple of [Params, Response] per handler) ──────────────
/**
 * The master `api_name` → `[Params, Response]` tuple map.
 *
 * Consumed by the typed `call(method, params)` entry in `bridge/call.ts`:
 * the method name selects the params and response types. The public
 * `bridge.invoke` stays untyped for dynamic dispatch.
 */
import type {
    ArtworkGetAvailableArtworkParams,
    ArtworkGetAvailableTypesParams,
    ArtworkGetBatchParams,
    ArtworkGetByPathParams,
    ArtworkGetByPlaylistItemParams,
    ArtworkGetCurrentParams,
    ArtworkGetFb2kUrlParams,
    ArtworkGetFb2kUrlByPathParams,
    ArtworkGetFb2kUrlByPathBatchParams,
    ArtworkGetFolderImagesParams,
    ArtworkGetForTrackParams,
    ArtworkGetLyricsParams,
    ArtworkGetMetadataParams,
    AudioAnalyzeBPMParams,
    AudioBeginSpliceParams,
    AudioCancelDecodePcmParams,
    AudioCancelFullWaveformParams,
    AudioCancelSpliceParams,
    AudioCommitSpliceParams,
    AudioDecodePcmParams,
    AudioGenerateFullWaveformParams,
    AudioGetAudioStreamsParams,
    AudioGetAudioStreamSelectionParams,
    AudioGetOutputInfoParams,
    AudioGetPcmDebugStateParams,
    AudioGetSpectrumParams,
    AudioGetSpectrumDebugStateParams,
    AudioGetSpliceStateParams,
    AudioGetStreamInfoParams,
    AudioGetWaveformParams,
    AudioIsVisualizationAvailableParams,
    AudioSetAudioStreamParams,
    AudioSetChannelModeParams,
    AudioSubscribeSpectrumParams,
    AudioSubscribeStreamParams,
    AudioUnsubscribeSpectrumParams,
    AudioUnsubscribeStreamParams,
    ClipboardReadParams,
    ClipboardWriteParams,
    ClipboardWriteFilesParams,
    ClipboardWriteHTMLParams,
    ConfigExportParams,
    ConfigGetParams,
    ConfigGetActiveDspPresetParams,
    ConfigGetAdvancedConfigParams,
    ConfigGetAdvancedConfigValueParams,
    ConfigGetAllParams,
    ConfigGetComponentsParams,
    ConfigGetCursorFollowPlaybackParams,
    ConfigGetDspPresetsParams,
    ConfigGetLibraryFilePatternsParams,
    ConfigGetLibraryStatusParams,
    ConfigGetOutputConfigParams,
    ConfigGetOutputDevicesParams,
    ConfigGetPlaybackFollowCursorParams,
    ConfigGetPreferencesPagesParams,
    ConfigGetPreferencesStandardGuidsParams,
    ConfigGetReplaygainModeParams,
    ConfigGetVersionInfoParams,
    ConfigRemoveParams,
    ConfigResetAdvancedConfigParams,
    ConfigSetParams,
    ConfigSetActiveDspPresetParams,
    ConfigSetAdvancedConfigValueParams,
    ConfigSetCursorFollowPlaybackParams,
    ConfigSetOutputBufferParams,
    ConfigSetOutputDeviceParams,
    ConfigSetPlaybackFollowCursorParams,
    ConfigSetReplaygainModeParams,
    ConfigShowLibraryPreferencesParams,
    ConsoleErrorParams,
    ConsoleLogParams,
    ConsoleReadParams,
    ConsoleWarnParams,
    CredentialCreateParams,
    CredentialGetParams,
    CredentialListParams,
    CredentialRemoveParams,
    CredentialStoreParams,
    CursorIsHiddenParams,
    CursorSetHiddenParams,
    DialogConfirmParams,
    DialogOpenFileParams,
    DialogOpenFolderParams,
    DialogSaveFileParams,
    DiscoveryExecuteContextMenuByPathParams,
    DiscoveryExecuteContextMenuCommandParams,
    DiscoveryExecuteMainMenuCommandParams,
    DiscoveryGetAllServicesParams,
    DiscoveryGetComponentsParams,
    DiscoveryGetContextMenuCommandsParams,
    DiscoveryGetContextMenuTreeParams,
    DiscoveryGetDspEntriesParams,
    DiscoveryGetInputFormatsParams,
    DiscoveryGetMainMenuCommandsParams,
    DiscoveryGetMainMenuGroupsParams,
    DiscoveryGetOutputDevicesParams,
    DiscoveryGetPreferencePagesParams,
    DiscoveryGetUIElementsParams,
    DiscoverySearchCommandsParams,
    DndCancelCopyParams,
    DndCancelResolveParams,
    DndCommitCopyParams,
    DndGetCapabilitiesParams,
    DndGetCopyStateParams,
    DndGetHoverSummaryParams,
    DndGetPathsAsyncParams,
    DndGetPlaylistSnapshotParams,
    DndGetReceiveStateParams,
    DndGetResolvedItemsParams,
    DndGetResolveStateParams,
    DndPrepareCopyParams,
    DndPrepareDragParams,
    DndPrepareNewPlaylistCopyParams,
    DndReleaseCopyParams,
    DndReleaseResolvedParams,
    DndResolveAsyncParams,
    DndRevokeReceiveRegionParams,
    DndSetReceiveEnabledParams,
    DndSetReceiveRegionParams,
    DndStartDragParams,
    DndSuggestPlaylistNameParams,
    DspAddDspParams,
    DspApplyPresetParams,
    DspGetAvailableParams,
    DspGetChainParams,
    DspGetEqualizerParams,
    DspGetPresetsParams,
    DspMoveDspParams,
    DspRemoveDspParams,
    DspSetChainParams,
    DspSetEqualizerParams,
    DspShowConfigParams,
    EventEmitParams,
    EventEmitToParams,
    FileCancelOpParams,
    FileCopyParams,
    FileCopyAsyncParams,
    FileDeleteParams,
    FileDeleteAsyncParams,
    FileExistsParams,
    FileGetInfoParams,
    FileListParams,
    FileMkdirParams,
    FileMoveParams,
    FileMoveAsyncParams,
    FileReadParams,
    FileRenameParams,
    FileWriteParams,
    HttpAbortParams,
    HttpDeleteParams,
    HttpDownloadParams,
    HttpFetchParams,
    HttpGetParams,
    HttpHeadParams,
    HttpPatchParams,
    HttpPostParams,
    HttpPutParams,
    HttpRequestLocalAccessParams,
    JitQueueClearParams,
    JitQueueEnqueueNextParams,
    JitQueueGetStateParams,
    JitQueueNotifyEmptyParams,
    JitQueuePlayNowParams,
    JitQueuePreloadBatchParams,
    JitQueueSkipParams,
    JitQueueStopParams,
    JitSessionAdoptNativeParams,
    JitSessionClaimControlParams,
    JitSessionCreateParams,
    JitSessionDiscoverParams,
    JitSessionGetCapabilitiesParams,
    JitSessionGetNativeContextParams,
    JitSessionGetOperationParams,
    JitSessionGetStateParams,
    JitSessionPlayParams,
    JitSessionPlayNativeParams,
    JitSessionPrepareAdoptionParams,
    JitSessionReleaseParams,
    JitSessionSetNativeNextParams,
    JitSessionSetNativeQueueParams,
    JitSessionSetNextParams,
    JitSessionSkipParams,
    JitSessionStopParams,
    KeyboardGetRegisteredHotkeysParams,
    KeyboardRegisterHotkeyParams,
    KeyboardRegisterShortcutParams,
    KeyboardSetReservedKeysParams,
    KeyboardUnregisterHotkeyParams,
    LibraryAddListToPlaylistParams,
    LibraryAddToPlaylistParams,
    LibraryBrowseDirectoryParams,
    LibraryBrowseTreeParams,
    LibraryCreateListParams,
    LibraryGetAlbumsParams,
    LibraryGetAlbumTracksParams,
    LibraryGetAllParams,
    LibraryGetArtistAlbumsParams,
    LibraryGetArtistsParams,
    LibraryGetArtistTracksParams,
    LibraryGetByPathParams,
    LibraryGetCacheStatsParams,
    LibraryGetChangesParams,
    LibraryGetCountParams,
    LibraryGetFieldValuesParams,
    LibraryGetGenresParams,
    LibraryGetListTracksParams,
    LibraryGetRandomTracksParams,
    LibraryGetRecentlyAddedParams,
    LibraryGetRootsParams,
    LibraryGetStatsParams,
    LibraryGetStatusParams,
    LibraryGetTracksParams,
    LibraryInvalidateCacheParams,
    LibraryIsEnabledParams,
    LibraryQueryParams,
    LibraryRefreshParams,
    LibraryReleaseListParams,
    LibraryRescanParams,
    LibrarySearchParams,
    LogClearParams,
    LogReadParams,
    LogWriteParams,
    LyricsExistsParams,
    LyricsGetParams,
    LyricsSaveParams,
    MediaGetContainerInfoParams,
    MediaGetKeyframesParams,
    MediaGetStreamUrlParams,
    MediaReadSubtitleTrackParams,
    MenuCloseParams,
    MenuGetContextMenuParams,
    MenuGetMainMenuParams,
    MenuRunContextCommandParams,
    MenuRunContextCommandByIdParams,
    MenuRunMainMenuCommandParams,
    MenuShowParams,
    MenuShowNativePopupParams,
    MetadataCancelProbeParams,
    MetadataEmbedArtworkParams,
    MetadataProbeBatchAsyncParams,
    MetadataReadParams,
    MetadataReadBatchParams,
    MetadataReadByPathParams,
    MetadataReadRawParams,
    MetadataRemoveEmbeddedArtParams,
    MetadataRemoveFieldParams,
    MetadataRemoveTagParams,
    MetadataSetBrowseInfoParams,
    MetadataWriteParams,
    MetadataWriteBatchParams,
    MiscExitParams,
    MiscGetComponentPathParams,
    MiscGetFoobarPathParams,
    MiscGetProfilePathParams,
    MiscRestartParams,
    MiscShowConsoleParams,
    MiscShowLibrarySearchParams,
    MiscShowPopupMessageParams,
    MiscShowPreferencesParams,
    OutputGetDevicesParams,
    OutputGetEntriesParams,
    OutputGetSettingsParams,
    PanelGetColoursParams,
    PanelGetConfigParams,
    PanelSetConfigParams,
    PlaybackGetCurrentTrackParams,
    PlaybackGetCurrentTrackIndexParams,
    PlaybackGetPlaybackOrderParams,
    PlaybackGetPlayingPlaylistParams,
    PlaybackGetPositionParams,
    PlaybackGetStateParams,
    PlaybackGetStopAfterCurrentParams,
    PlaybackGetVolumeParams,
    PlaybackMuteParams,
    PlaybackNextParams,
    PlaybackPauseParams,
    PlaybackPlayParams,
    PlaybackPlayOrPauseParams,
    PlaybackPlayPathParams,
    PlaybackPlayPathsParams,
    PlaybackPlayPauseParams,
    PlaybackPreviousParams,
    PlaybackRandomParams,
    PlaybackSetPlaybackOrderParams,
    PlaybackSetPositionParams,
    PlaybackSetStopAfterCurrentParams,
    PlaybackSetVolumeParams,
    PlaybackStopParams,
    PlaybackToggleMuteParams,
    PlaybackToggleStopAfterCurrentParams,
    PlaybackVolumeDownParams,
    PlaybackVolumeUpParams,
    PlaycountGetParams,
    PlaycountGetBatchParams,
    PlaycountGetStatsParams,
    PlaycountSetParams,
    PlaylistAddHandlesParams,
    PlaylistAddPathsParams,
    PlaylistAddPathsAsyncParams,
    PlaylistAddPathsSequentialParams,
    PlaylistClearParams,
    PlaylistConvertToAutoplaylistParams,
    PlaylistCreateParams,
    PlaylistCreateAutoplaylistParams,
    PlaylistCreateManagedAutoplaylistParams,
    PlaylistDeselectAllParams,
    PlaylistDuplicateParams,
    PlaylistFocusTrackParams,
    PlaylistGetActiveParams,
    PlaylistGetAllParams,
    PlaylistGetAutoplaylistConfigParams,
    PlaylistGetAutoplaylistInfoParams,
    PlaylistGetAutoplaylistQueryParams,
    PlaylistGetAvailableColumnsParams,
    PlaylistGetCountParams,
    PlaylistGetFocusedTrackParams,
    PlaylistGetFocusTrackParams,
    PlaylistGetGroupRunsParams,
    PlaylistGetLockInfoParams,
    PlaylistGetMatchingRowsParams,
    PlaylistGetPlayingParams,
    PlaylistGetSelectedTracksParams,
    PlaylistGetSelectionParams,
    PlaylistGetTrackCountParams,
    PlaylistGetTracksParams,
    PlaylistGetTracksAtParams,
    PlaylistGetUndoStateParams,
    PlaylistInsertTracksParams,
    PlaylistIsAutoplaylistParams,
    PlaylistIsLockedParams,
    PlaylistLockParams,
    PlaylistMoveTracksParams,
    PlaylistPlayTrackParams,
    PlaylistRedoParams,
    PlaylistRemoveParams,
    PlaylistRemoveAutoplaylistParams,
    PlaylistRemoveSelectedTracksParams,
    PlaylistRemoveTracksParams,
    PlaylistRenameParams,
    PlaylistReorderParams,
    PlaylistReorderPlaylistsParams,
    PlaylistReplaceAllAndPlayParams,
    PlaylistReverseParams,
    PlaylistSelectAllParams,
    PlaylistSetActiveParams,
    PlaylistSetAutoplaylistConfigParams,
    PlaylistSetAutoplaylistQueryParams,
    PlaylistSetFocusedTrackParams,
    PlaylistSetSelectionParams,
    PlaylistShowAutoplaylistUIParams,
    PlaylistShuffleParams,
    PlaylistSortParams,
    PlaylistUndoParams,
    PlaylistUnlockParams,
    PortConnectParams,
    PortDisconnectParams,
    PortGetPortsParams,
    PortPostMessageParams,
    PortPostMessageToParams,
    PrefsGetParams,
    PrefsSetParams,
    QueueAddParams,
    QueueAddPathsParams,
    QueueClearParams,
    QueueFlushParams,
    QueueGetParams,
    QueueGetCountParams,
    QueueInsertNextParams,
    QueueMoveToTopParams,
    QueuePlayNowParams,
    QueueRemoveParams,
    QueueSetContentsParams,
    RatingGetParams,
    RatingSetParams,
    ReplaygainClearParams,
    ReplaygainGetParams,
    ReplaygainGetModeParams,
    ReplaygainGetPreampParams,
    ReplaygainGetSettingsParams,
    ReplaygainScanParams,
    ReplaygainSetModeParams,
    ReplaygainSetPreampParams,
    SelectionGetParams,
    SelectionGetTypeParams,
    SelectionGetViewerModeParams,
    SelectionGetViewingTrackParams,
    SelectionSetParams,
    SelectionSetPlaylistTrackingParams,
    ShellExecParams,
    ShellOpenExternalParams,
    ShellOpenWithParams,
    ShellShowInExplorerParams,
    ShellSpawnParams,
    StateDeleteParams,
    StateGetParams,
    StateKeysParams,
    StateSetParams,
    SystemGetApisByNamespaceParams,
    SystemGetApiStatsParams,
    SystemGetDPIParams,
    SystemGetLocaleParams,
    SystemGetRegisteredPluginsParams,
    SystemGetThemeParams,
    SystemIsPluginRegisteredParams,
    SystemListAvailableApisParams,
    SystemSearchApisParams,
    TaskbarFlashParams,
    TaskbarSetOverlayIconParams,
    TaskbarSetProgressParams,
    TaskbarSetThumbnailButtonsParams,
    TaskbarUpdateButtonParams,
    TitleformatEvalParams,
    TitleformatEvalBatchParams,
    TitleformatEvalFieldsParams,
    TitleformatEvalFieldsBatchParams,
    TitleformatGetBuiltinFieldsParams,
    TrayAppendMenuItemsParams,
    TrayClearMenuItemsParams,
    TrayCreateParams,
    TrayDestroyParams,
    TrayGetMenuItemsParams,
    TrayIsVisibleParams,
    TrayRemoveMenuItemsParams,
    TraySetClickActionParams,
    TraySetCloseToTrayParams,
    TraySetContextMenuParams,
    TraySetIconParams,
    TraySetMenuItemStateParams,
    TraySetMenuZonesParams,
    TraySetMinimizeToTrayParams,
    TraySetTooltipParams,
    TrayShowBalloonParams,
    UiGetModulesParams,
    UiHideNotificationParams,
    UiSetModuleParams,
    UiShowContextMenuParams,
    UiShowCustomMenuParams,
    UiShowNotificationParams,
    UiShowToastParams,
    WebviewGetSourceParams,
    WebviewGetTemplatesParams,
    WebviewSetTemplateParams,
    WindowBlurParams,
    WindowBroadcastParams,
    WindowCancelCloseParams,
    WindowCenterParams,
    WindowClearClickThroughExcludeRegionsParams,
    WindowClearDragRegionsParams,
    WindowClearNoDragRegionsParams,
    WindowCloseParams,
    WindowCloseAllPopupsParams,
    WindowClosePopupParams,
    WindowConfirmCloseParams,
    WindowCreatePopupParams,
    WindowEnterFullscreenParams,
    WindowExitFullscreenParams,
    WindowFlashParams,
    WindowFlashTaskbarParams,
    WindowFocusParams,
    WindowGetAllWindowsParams,
    WindowGetBackdropPolicyParams,
    WindowGetBoundsParams,
    WindowGetCaptionButtonsWidthParams,
    WindowGetCornerPreferenceParams,
    WindowGetCurrentWindowIdParams,
    WindowGetDevServerConfigParams,
    WindowGetDpiScaleParams,
    WindowGetMaxSizeParams,
    WindowGetMinSizeParams,
    WindowGetModeParams,
    WindowGetPopupBehaviorParams,
    WindowGetStateParams,
    WindowGetTitleParams,
    WindowGetTitlebarHeightParams,
    WindowGetTitlebarInfoParams,
    WindowGetZoomParams,
    WindowHasSavedBoundsParams,
    WindowIsAlwaysOnTopParams,
    WindowIsClickThroughParams,
    WindowIsFullscreenParams,
    WindowIsMaximizedParams,
    WindowIsMinimizedParams,
    WindowIsResizableParams,
    WindowMaximizeParams,
    WindowMinimizeParams,
    WindowRefreshWebViewParams,
    WindowReloadParams,
    WindowResetZoomParams,
    WindowRestoreParams,
    WindowSendMessageParams,
    WindowSetAcrylicParams,
    WindowSetAlwaysOnTopParams,
    WindowSetAspectRatioParams,
    WindowSetBackdropPolicyParams,
    WindowSetBackgroundTransparencyParams,
    WindowSetBlurParams,
    WindowSetBoundsParams,
    WindowSetClickThroughParams,
    WindowSetClickThroughExcludeRegionsParams,
    WindowSetCornerPreferenceParams,
    WindowSetDarkModeParams,
    WindowSetDevServerConfigParams,
    WindowSetDragRegionsParams,
    WindowSetFramelessParams,
    WindowSetFullscreenParams,
    WindowSetMaximizeButtonRegionParams,
    WindowSetMaxSizeParams,
    WindowSetMicaParams,
    WindowSetMicaEffectParams,
    WindowSetMinSizeParams,
    WindowSetNoDragRegionsParams,
    WindowSetPopupBehaviorParams,
    WindowSetPositionParams,
    WindowSetResizableParams,
    WindowSetSizeParams,
    WindowSetTitleParams,
    WindowSetTitlebarHeightParams,
    WindowSetZoomParams,
    WindowSetZoomForDpiParams,
    WindowShowSystemMenuParams,
    WindowStartDragParams,
    WindowStartResizeParams,
    WindowToggleAlwaysOnTopParams,
    WindowToggleFullscreenParams,
    WindowToggleMaximizeParams,
} from './params.js';
import type {
    ArtworkGetAvailableArtworkResponse,
    ArtworkGetAvailableTypesResponse,
    ArtworkGetBatchResponse,
    ArtworkGetByPathResponse,
    ArtworkGetByPlaylistItemResponse,
    ArtworkGetCurrentResponse,
    ArtworkGetFb2kUrlResponse,
    ArtworkGetFb2kUrlByPathResponse,
    ArtworkGetFb2kUrlByPathBatchResponse,
    ArtworkGetFolderImagesResponse,
    ArtworkGetForTrackResponse,
    ArtworkGetLyricsResponse,
    ArtworkGetMetadataResponse,
    AudioAnalyzeBPMResponse,
    AudioBeginSpliceResponse,
    AudioCancelDecodePcmResponse,
    AudioCancelFullWaveformResponse,
    AudioCancelSpliceResponse,
    AudioCommitSpliceResponse,
    AudioDecodePcmResponse,
    AudioGenerateFullWaveformResponse,
    AudioGetAudioStreamsResponse,
    AudioGetAudioStreamSelectionResponse,
    AudioGetOutputInfoResponse,
    AudioGetPcmDebugStateResponse,
    AudioGetSpectrumResponse,
    AudioGetSpectrumDebugStateResponse,
    AudioGetSpliceStateResponse,
    AudioGetStreamInfoResponse,
    AudioGetWaveformResponse,
    AudioIsVisualizationAvailableResponse,
    AudioSetAudioStreamResponse,
    AudioSetChannelModeResponse,
    AudioSubscribeSpectrumResponse,
    AudioSubscribeStreamResponse,
    AudioUnsubscribeSpectrumResponse,
    AudioUnsubscribeStreamResponse,
    ClipboardReadResponse,
    ClipboardWriteResponse,
    ClipboardWriteFilesResponse,
    ClipboardWriteHTMLResponse,
    ConfigExportResponse,
    ConfigGetResponse,
    ConfigGetActiveDspPresetResponse,
    ConfigGetAdvancedConfigResponse,
    ConfigGetAdvancedConfigValueResponse,
    ConfigGetAllResponse,
    ConfigGetComponentsResponse,
    ConfigGetCursorFollowPlaybackResponse,
    ConfigGetDspPresetsResponse,
    ConfigGetLibraryFilePatternsResponse,
    ConfigGetLibraryStatusResponse,
    ConfigGetOutputConfigResponse,
    ConfigGetOutputDevicesResponse,
    ConfigGetPlaybackFollowCursorResponse,
    ConfigGetPreferencesPagesResponse,
    ConfigGetPreferencesStandardGuidsResponse,
    ConfigGetReplaygainModeResponse,
    ConfigGetVersionInfoResponse,
    ConfigRemoveResponse,
    ConfigResetAdvancedConfigResponse,
    ConfigSetResponse,
    ConfigSetActiveDspPresetResponse,
    ConfigSetAdvancedConfigValueResponse,
    ConfigSetCursorFollowPlaybackResponse,
    ConfigSetOutputBufferResponse,
    ConfigSetOutputDeviceResponse,
    ConfigSetPlaybackFollowCursorResponse,
    ConfigSetReplaygainModeResponse,
    ConfigShowLibraryPreferencesResponse,
    ConsoleErrorResponse,
    ConsoleLogResponse,
    ConsoleReadResponse,
    ConsoleWarnResponse,
    CredentialCreateResponse,
    CredentialGetResponse,
    CredentialListResponse,
    CredentialRemoveResponse,
    CredentialStoreResponse,
    CursorIsHiddenResponse,
    CursorSetHiddenResponse,
    DialogConfirmResponse,
    DialogOpenFileResponse,
    DialogOpenFolderResponse,
    DialogSaveFileResponse,
    DiscoveryExecuteContextMenuByPathResponse,
    DiscoveryExecuteContextMenuCommandResponse,
    DiscoveryExecuteMainMenuCommandResponse,
    DiscoveryGetAllServicesResponse,
    DiscoveryGetComponentsResponse,
    DiscoveryGetContextMenuCommandsResponse,
    DiscoveryGetContextMenuTreeResponse,
    DiscoveryGetDspEntriesResponse,
    DiscoveryGetInputFormatsResponse,
    DiscoveryGetMainMenuCommandsResponse,
    DiscoveryGetMainMenuGroupsResponse,
    DiscoveryGetOutputDevicesResponse,
    DiscoveryGetPreferencePagesResponse,
    DiscoveryGetUIElementsResponse,
    DiscoverySearchCommandsResponse,
    DndCancelCopyResponse,
    DndCancelResolveResponse,
    DndCommitCopyResponse,
    DndGetCapabilitiesResponse,
    DndGetCopyStateResponse,
    DndGetHoverSummaryResponse,
    DndGetPathsAsyncResponse,
    DndGetPlaylistSnapshotResponse,
    DndGetReceiveStateResponse,
    DndGetResolvedItemsResponse,
    DndGetResolveStateResponse,
    DndPrepareCopyResponse,
    DndPrepareDragResponse,
    DndPrepareNewPlaylistCopyResponse,
    DndReleaseCopyResponse,
    DndReleaseResolvedResponse,
    DndResolveAsyncResponse,
    DndRevokeReceiveRegionResponse,
    DndSetReceiveEnabledResponse,
    DndSetReceiveRegionResponse,
    DndStartDragResponse,
    DndSuggestPlaylistNameResponse,
    DspAddDspResponse,
    DspApplyPresetResponse,
    DspGetAvailableResponse,
    DspGetChainResponse,
    DspGetEqualizerResponse,
    DspGetPresetsResponse,
    DspMoveDspResponse,
    DspRemoveDspResponse,
    DspSetChainResponse,
    DspSetEqualizerResponse,
    DspShowConfigResponse,
    EventEmitResponse,
    EventEmitToResponse,
    FileCancelOpResponse,
    FileCopyResponse,
    FileCopyAsyncResponse,
    FileDeleteResponse,
    FileDeleteAsyncResponse,
    FileExistsResponse,
    FileGetInfoResponse,
    FileListResponse,
    FileMkdirResponse,
    FileMoveResponse,
    FileMoveAsyncResponse,
    FileReadResponse,
    FileRenameResponse,
    FileWriteResponse,
    HttpAbortResponse,
    HttpDeleteResponse,
    HttpDownloadResponse,
    HttpFetchResponse,
    HttpGetResponse,
    HttpHeadResponse,
    HttpPatchResponse,
    HttpPostResponse,
    HttpPutResponse,
    HttpRequestLocalAccessResponse,
    JitQueueClearResponse,
    JitQueueEnqueueNextResponse,
    JitQueueGetStateResponse,
    JitQueueNotifyEmptyResponse,
    JitQueuePlayNowResponse,
    JitQueuePreloadBatchResponse,
    JitQueueSkipResponse,
    JitQueueStopResponse,
    JitSessionAdoptNativeResponse,
    JitSessionClaimControlResponse,
    JitSessionCreateResponse,
    JitSessionDiscoverResponse,
    JitSessionGetCapabilitiesResponse,
    JitSessionGetNativeContextResponse,
    JitSessionGetOperationResponse,
    JitSessionGetStateResponse,
    JitSessionPlayResponse,
    JitSessionPlayNativeResponse,
    JitSessionPrepareAdoptionResponse,
    JitSessionReleaseResponse,
    JitSessionSetNativeNextResponse,
    JitSessionSetNativeQueueResponse,
    JitSessionSetNextResponse,
    JitSessionSkipResponse,
    JitSessionStopResponse,
    KeyboardGetRegisteredHotkeysResponse,
    KeyboardRegisterHotkeyResponse,
    KeyboardRegisterShortcutResponse,
    KeyboardSetReservedKeysResponse,
    KeyboardUnregisterHotkeyResponse,
    LibraryAddListToPlaylistResponse,
    LibraryAddToPlaylistResponse,
    LibraryBrowseDirectoryResponse,
    LibraryBrowseTreeResponse,
    LibraryCreateListResponse,
    LibraryGetAlbumsResponse,
    LibraryGetAlbumTracksResponse,
    LibraryGetAllResponse,
    LibraryGetArtistAlbumsResponse,
    LibraryGetArtistsResponse,
    LibraryGetArtistTracksResponse,
    LibraryGetByPathResponse,
    LibraryGetCacheStatsResponse,
    LibraryGetChangesResponse,
    LibraryGetCountResponse,
    LibraryGetFieldValuesResponse,
    LibraryGetGenresResponse,
    LibraryGetListTracksResponse,
    LibraryGetRandomTracksResponse,
    LibraryGetRecentlyAddedResponse,
    LibraryGetRootsResponse,
    LibraryGetStatsResponse,
    LibraryGetStatusResponse,
    LibraryGetTracksResponse,
    LibraryInvalidateCacheResponse,
    LibraryIsEnabledResponse,
    LibraryQueryResponse,
    LibraryRefreshResponse,
    LibraryReleaseListResponse,
    LibraryRescanResponse,
    LibrarySearchResponse,
    LogClearResponse,
    LogReadResponse,
    LogWriteResponse,
    LyricsExistsResponse,
    LyricsGetResponse,
    LyricsSaveResponse,
    MediaGetContainerInfoResponse,
    MediaGetKeyframesResponse,
    MediaGetStreamUrlResponse,
    MediaReadSubtitleTrackResponse,
    MenuCloseResponse,
    MenuGetContextMenuResponse,
    MenuGetMainMenuResponse,
    MenuRunContextCommandResponse,
    MenuRunContextCommandByIdResponse,
    MenuRunMainMenuCommandResponse,
    MenuShowResponse,
    MenuShowNativePopupResponse,
    MetadataCancelProbeResponse,
    MetadataEmbedArtworkResponse,
    MetadataProbeBatchAsyncResponse,
    MetadataReadResponse,
    MetadataReadBatchResponse,
    MetadataReadByPathResponse,
    MetadataReadRawResponse,
    MetadataRemoveEmbeddedArtResponse,
    MetadataRemoveFieldResponse,
    MetadataRemoveTagResponse,
    MetadataSetBrowseInfoResponse,
    MetadataWriteResponse,
    MetadataWriteBatchResponse,
    MiscExitResponse,
    MiscGetComponentPathResponse,
    MiscGetFoobarPathResponse,
    MiscGetProfilePathResponse,
    MiscRestartResponse,
    MiscShowConsoleResponse,
    MiscShowLibrarySearchResponse,
    MiscShowPopupMessageResponse,
    MiscShowPreferencesResponse,
    OutputGetDevicesResponse,
    OutputGetEntriesResponse,
    OutputGetSettingsResponse,
    PanelGetColoursResponse,
    PanelGetConfigResponse,
    PanelSetConfigResponse,
    PlaybackGetCurrentTrackResponse,
    PlaybackGetCurrentTrackIndexResponse,
    PlaybackGetPlaybackOrderResponse,
    PlaybackGetPlayingPlaylistResponse,
    PlaybackGetPositionResponse,
    PlaybackGetStateResponse,
    PlaybackGetStopAfterCurrentResponse,
    PlaybackGetVolumeResponse,
    PlaybackMuteResponse,
    PlaybackNextResponse,
    PlaybackPauseResponse,
    PlaybackPlayResponse,
    PlaybackPlayOrPauseResponse,
    PlaybackPlayPathResponse,
    PlaybackPlayPathsResponse,
    PlaybackPlayPauseResponse,
    PlaybackPreviousResponse,
    PlaybackRandomResponse,
    PlaybackSetPlaybackOrderResponse,
    PlaybackSetPositionResponse,
    PlaybackSetStopAfterCurrentResponse,
    PlaybackSetVolumeResponse,
    PlaybackStopResponse,
    PlaybackToggleMuteResponse,
    PlaybackToggleStopAfterCurrentResponse,
    PlaybackVolumeDownResponse,
    PlaybackVolumeUpResponse,
    PlaycountGetResponse,
    PlaycountGetBatchResponse,
    PlaycountGetStatsResponse,
    PlaycountSetResponse,
    PlaylistAddHandlesResponse,
    PlaylistAddPathsResponse,
    PlaylistAddPathsAsyncResponse,
    PlaylistAddPathsSequentialResponse,
    PlaylistClearResponse,
    PlaylistConvertToAutoplaylistResponse,
    PlaylistCreateResponse,
    PlaylistCreateAutoplaylistResponse,
    PlaylistCreateManagedAutoplaylistResponse,
    PlaylistDeselectAllResponse,
    PlaylistDuplicateResponse,
    PlaylistFocusTrackResponse,
    PlaylistGetActiveResponse,
    PlaylistGetAllResponse,
    PlaylistGetAutoplaylistConfigResponse,
    PlaylistGetAutoplaylistInfoResponse,
    PlaylistGetAutoplaylistQueryResponse,
    PlaylistGetAvailableColumnsResponse,
    PlaylistGetCountResponse,
    PlaylistGetFocusedTrackResponse,
    PlaylistGetFocusTrackResponse,
    PlaylistGetGroupRunsResponse,
    PlaylistGetLockInfoResponse,
    PlaylistGetMatchingRowsResponse,
    PlaylistGetPlayingResponse,
    PlaylistGetSelectedTracksResponse,
    PlaylistGetSelectionResponse,
    PlaylistGetTrackCountResponse,
    PlaylistGetTracksResponse,
    PlaylistGetTracksAtResponse,
    PlaylistGetUndoStateResponse,
    PlaylistInsertTracksResponse,
    PlaylistIsAutoplaylistResponse,
    PlaylistIsLockedResponse,
    PlaylistLockResponse,
    PlaylistMoveTracksResponse,
    PlaylistPlayTrackResponse,
    PlaylistRedoResponse,
    PlaylistRemoveResponse,
    PlaylistRemoveAutoplaylistResponse,
    PlaylistRemoveSelectedTracksResponse,
    PlaylistRemoveTracksResponse,
    PlaylistRenameResponse,
    PlaylistReorderResponse,
    PlaylistReorderPlaylistsResponse,
    PlaylistReplaceAllAndPlayResponse,
    PlaylistReverseResponse,
    PlaylistSelectAllResponse,
    PlaylistSetActiveResponse,
    PlaylistSetAutoplaylistConfigResponse,
    PlaylistSetAutoplaylistQueryResponse,
    PlaylistSetFocusedTrackResponse,
    PlaylistSetSelectionResponse,
    PlaylistShowAutoplaylistUIResponse,
    PlaylistShuffleResponse,
    PlaylistSortResponse,
    PlaylistUndoResponse,
    PlaylistUnlockResponse,
    PortConnectResponse,
    PortDisconnectResponse,
    PortGetPortsResponse,
    PortPostMessageResponse,
    PortPostMessageToResponse,
    PrefsGetResponse,
    PrefsSetResponse,
    QueueAddResponse,
    QueueAddPathsResponse,
    QueueClearResponse,
    QueueFlushResponse,
    QueueGetResponse,
    QueueGetCountResponse,
    QueueInsertNextResponse,
    QueueMoveToTopResponse,
    QueuePlayNowResponse,
    QueueRemoveResponse,
    QueueSetContentsResponse,
    RatingGetResponse,
    RatingSetResponse,
    ReplaygainClearResponse,
    ReplaygainGetResponse,
    ReplaygainGetModeResponse,
    ReplaygainGetPreampResponse,
    ReplaygainGetSettingsResponse,
    ReplaygainScanResponse,
    ReplaygainSetModeResponse,
    ReplaygainSetPreampResponse,
    SelectionGetResponse,
    SelectionGetTypeResponse,
    SelectionGetViewerModeResponse,
    SelectionGetViewingTrackResponse,
    SelectionSetResponse,
    SelectionSetPlaylistTrackingResponse,
    ShellExecResponse,
    ShellOpenExternalResponse,
    ShellOpenWithResponse,
    ShellShowInExplorerResponse,
    ShellSpawnResponse,
    StateDeleteResponse,
    StateGetResponse,
    StateKeysResponse,
    StateSetResponse,
    SystemGetApisByNamespaceResponse,
    SystemGetApiStatsResponse,
    SystemGetDPIResponse,
    SystemGetLocaleResponse,
    SystemGetRegisteredPluginsResponse,
    SystemGetThemeResponse,
    SystemIsPluginRegisteredResponse,
    SystemListAvailableApisResponse,
    SystemSearchApisResponse,
    TaskbarFlashResponse,
    TaskbarSetOverlayIconResponse,
    TaskbarSetProgressResponse,
    TaskbarSetThumbnailButtonsResponse,
    TaskbarUpdateButtonResponse,
    TitleformatEvalResponse,
    TitleformatEvalBatchResponse,
    TitleformatEvalFieldsResponse,
    TitleformatEvalFieldsBatchResponse,
    TitleformatGetBuiltinFieldsResponse,
    TrayAppendMenuItemsResponse,
    TrayClearMenuItemsResponse,
    TrayCreateResponse,
    TrayDestroyResponse,
    TrayGetMenuItemsResponse,
    TrayIsVisibleResponse,
    TrayRemoveMenuItemsResponse,
    TraySetClickActionResponse,
    TraySetCloseToTrayResponse,
    TraySetContextMenuResponse,
    TraySetIconResponse,
    TraySetMenuItemStateResponse,
    TraySetMenuZonesResponse,
    TraySetMinimizeToTrayResponse,
    TraySetTooltipResponse,
    TrayShowBalloonResponse,
    UiGetModulesResponse,
    UiHideNotificationResponse,
    UiSetModuleResponse,
    UiShowContextMenuResponse,
    UiShowCustomMenuResponse,
    UiShowNotificationResponse,
    UiShowToastResponse,
    WebviewGetSourceResponse,
    WebviewGetTemplatesResponse,
    WebviewSetTemplateResponse,
    WindowBlurResponse,
    WindowBroadcastResponse,
    WindowCancelCloseResponse,
    WindowCenterResponse,
    WindowClearClickThroughExcludeRegionsResponse,
    WindowClearDragRegionsResponse,
    WindowClearNoDragRegionsResponse,
    WindowCloseResponse,
    WindowCloseAllPopupsResponse,
    WindowClosePopupResponse,
    WindowConfirmCloseResponse,
    WindowCreatePopupResponse,
    WindowEnterFullscreenResponse,
    WindowExitFullscreenResponse,
    WindowFlashResponse,
    WindowFlashTaskbarResponse,
    WindowFocusResponse,
    WindowGetAllWindowsResponse,
    WindowGetBackdropPolicyResponse,
    WindowGetBoundsResponse,
    WindowGetCaptionButtonsWidthResponse,
    WindowGetCornerPreferenceResponse,
    WindowGetCurrentWindowIdResponse,
    WindowGetDevServerConfigResponse,
    WindowGetDpiScaleResponse,
    WindowGetMaxSizeResponse,
    WindowGetMinSizeResponse,
    WindowGetModeResponse,
    WindowGetPopupBehaviorResponse,
    WindowGetStateResponse,
    WindowGetTitleResponse,
    WindowGetTitlebarHeightResponse,
    WindowGetTitlebarInfoResponse,
    WindowGetZoomResponse,
    WindowHasSavedBoundsResponse,
    WindowIsAlwaysOnTopResponse,
    WindowIsClickThroughResponse,
    WindowIsFullscreenResponse,
    WindowIsMaximizedResponse,
    WindowIsMinimizedResponse,
    WindowIsResizableResponse,
    WindowMaximizeResponse,
    WindowMinimizeResponse,
    WindowRefreshWebViewResponse,
    WindowReloadResponse,
    WindowResetZoomResponse,
    WindowRestoreResponse,
    WindowSendMessageResponse,
    WindowSetAcrylicResponse,
    WindowSetAlwaysOnTopResponse,
    WindowSetAspectRatioResponse,
    WindowSetBackdropPolicyResponse,
    WindowSetBackgroundTransparencyResponse,
    WindowSetBlurResponse,
    WindowSetBoundsResponse,
    WindowSetClickThroughResponse,
    WindowSetClickThroughExcludeRegionsResponse,
    WindowSetCornerPreferenceResponse,
    WindowSetDarkModeResponse,
    WindowSetDevServerConfigResponse,
    WindowSetDragRegionsResponse,
    WindowSetFramelessResponse,
    WindowSetFullscreenResponse,
    WindowSetMaximizeButtonRegionResponse,
    WindowSetMaxSizeResponse,
    WindowSetMicaResponse,
    WindowSetMicaEffectResponse,
    WindowSetMinSizeResponse,
    WindowSetNoDragRegionsResponse,
    WindowSetPopupBehaviorResponse,
    WindowSetPositionResponse,
    WindowSetResizableResponse,
    WindowSetSizeResponse,
    WindowSetTitleResponse,
    WindowSetTitlebarHeightResponse,
    WindowSetZoomResponse,
    WindowSetZoomForDpiResponse,
    WindowShowSystemMenuResponse,
    WindowStartDragResponse,
    WindowStartResizeResponse,
    WindowToggleAlwaysOnTopResponse,
    WindowToggleFullscreenResponse,
    WindowToggleMaximizeResponse,
} from './responses.js';
export interface ApiMethodMap {
    "artwork.getAvailableArtwork": [ArtworkGetAvailableArtworkParams, ArtworkGetAvailableArtworkResponse];
    "artwork.getAvailableTypes": [ArtworkGetAvailableTypesParams, ArtworkGetAvailableTypesResponse];
    "artwork.getBatch": [ArtworkGetBatchParams, ArtworkGetBatchResponse];
    "artwork.getByPath": [ArtworkGetByPathParams, ArtworkGetByPathResponse];
    "artwork.getByPlaylistItem": [ArtworkGetByPlaylistItemParams, ArtworkGetByPlaylistItemResponse];
    "artwork.getCurrent": [ArtworkGetCurrentParams, ArtworkGetCurrentResponse];
    "artwork.getFb2kUrl": [ArtworkGetFb2kUrlParams, ArtworkGetFb2kUrlResponse];
    "artwork.getFb2kUrlByPath": [ArtworkGetFb2kUrlByPathParams, ArtworkGetFb2kUrlByPathResponse];
    "artwork.getFb2kUrlByPathBatch": [ArtworkGetFb2kUrlByPathBatchParams, ArtworkGetFb2kUrlByPathBatchResponse];
    "artwork.getFolderImages": [ArtworkGetFolderImagesParams, ArtworkGetFolderImagesResponse];
    "artwork.getForTrack": [ArtworkGetForTrackParams, ArtworkGetForTrackResponse];
    "artwork.getLyrics": [ArtworkGetLyricsParams, ArtworkGetLyricsResponse];
    "artwork.getMetadata": [ArtworkGetMetadataParams, ArtworkGetMetadataResponse];
    "audio.analyzeBPM": [AudioAnalyzeBPMParams, AudioAnalyzeBPMResponse];
    /** @experimental */
    "audio.beginSplice": [AudioBeginSpliceParams, AudioBeginSpliceResponse];
    /** @experimental */
    "audio.cancelDecodePcm": [AudioCancelDecodePcmParams, AudioCancelDecodePcmResponse];
    "audio.cancelFullWaveform": [AudioCancelFullWaveformParams, AudioCancelFullWaveformResponse];
    /** @experimental */
    "audio.cancelSplice": [AudioCancelSpliceParams, AudioCancelSpliceResponse];
    /** @experimental */
    "audio.commitSplice": [AudioCommitSpliceParams, AudioCommitSpliceResponse];
    /** @experimental */
    "audio.decodePcm": [AudioDecodePcmParams, AudioDecodePcmResponse];
    "audio.generateFullWaveform": [AudioGenerateFullWaveformParams, AudioGenerateFullWaveformResponse];
    /** @experimental */
    "audio.getAudioStreams": [AudioGetAudioStreamsParams, AudioGetAudioStreamsResponse];
    /** @experimental */
    "audio.getAudioStreamSelection": [AudioGetAudioStreamSelectionParams, AudioGetAudioStreamSelectionResponse];
    "audio.getOutputInfo": [AudioGetOutputInfoParams, AudioGetOutputInfoResponse];
    /** @experimental */
    "audio.getPcmDebugState": [AudioGetPcmDebugStateParams, AudioGetPcmDebugStateResponse];
    "audio.getSpectrum": [AudioGetSpectrumParams, AudioGetSpectrumResponse];
    "audio.getSpectrumDebugState": [AudioGetSpectrumDebugStateParams, AudioGetSpectrumDebugStateResponse];
    /** @experimental */
    "audio.getSpliceState": [AudioGetSpliceStateParams, AudioGetSpliceStateResponse];
    "audio.getStreamInfo": [AudioGetStreamInfoParams, AudioGetStreamInfoResponse];
    "audio.getWaveform": [AudioGetWaveformParams, AudioGetWaveformResponse];
    "audio.isVisualizationAvailable": [AudioIsVisualizationAvailableParams, AudioIsVisualizationAvailableResponse];
    /** @experimental */
    "audio.setAudioStream": [AudioSetAudioStreamParams, AudioSetAudioStreamResponse];
    "audio.setChannelMode": [AudioSetChannelModeParams, AudioSetChannelModeResponse];
    "audio.subscribeSpectrum": [AudioSubscribeSpectrumParams, AudioSubscribeSpectrumResponse];
    /** @experimental */
    "audio.subscribeStream": [AudioSubscribeStreamParams, AudioSubscribeStreamResponse];
    "audio.unsubscribeSpectrum": [AudioUnsubscribeSpectrumParams, AudioUnsubscribeSpectrumResponse];
    /** @experimental */
    "audio.unsubscribeStream": [AudioUnsubscribeStreamParams, AudioUnsubscribeStreamResponse];
    "clipboard.read": [ClipboardReadParams, ClipboardReadResponse];
    "clipboard.write": [ClipboardWriteParams, ClipboardWriteResponse];
    "clipboard.writeFiles": [ClipboardWriteFilesParams, ClipboardWriteFilesResponse];
    "clipboard.writeHTML": [ClipboardWriteHTMLParams, ClipboardWriteHTMLResponse];
    "config.export": [ConfigExportParams, ConfigExportResponse];
    "config.get": [ConfigGetParams, ConfigGetResponse];
    "config.getActiveDspPreset": [ConfigGetActiveDspPresetParams, ConfigGetActiveDspPresetResponse];
    "config.getAdvancedConfig": [ConfigGetAdvancedConfigParams, ConfigGetAdvancedConfigResponse];
    "config.getAdvancedConfigValue": [ConfigGetAdvancedConfigValueParams, ConfigGetAdvancedConfigValueResponse];
    "config.getAll": [ConfigGetAllParams, ConfigGetAllResponse];
    "config.getComponents": [ConfigGetComponentsParams, ConfigGetComponentsResponse];
    "config.getCursorFollowPlayback": [ConfigGetCursorFollowPlaybackParams, ConfigGetCursorFollowPlaybackResponse];
    "config.getDspPresets": [ConfigGetDspPresetsParams, ConfigGetDspPresetsResponse];
    "config.getLibraryFilePatterns": [ConfigGetLibraryFilePatternsParams, ConfigGetLibraryFilePatternsResponse];
    "config.getLibraryStatus": [ConfigGetLibraryStatusParams, ConfigGetLibraryStatusResponse];
    "config.getOutputConfig": [ConfigGetOutputConfigParams, ConfigGetOutputConfigResponse];
    "config.getOutputDevices": [ConfigGetOutputDevicesParams, ConfigGetOutputDevicesResponse];
    "config.getPlaybackFollowCursor": [ConfigGetPlaybackFollowCursorParams, ConfigGetPlaybackFollowCursorResponse];
    "config.getPreferencesPages": [ConfigGetPreferencesPagesParams, ConfigGetPreferencesPagesResponse];
    "config.getPreferencesStandardGuids": [ConfigGetPreferencesStandardGuidsParams, ConfigGetPreferencesStandardGuidsResponse];
    "config.getReplaygainMode": [ConfigGetReplaygainModeParams, ConfigGetReplaygainModeResponse];
    "config.getVersionInfo": [ConfigGetVersionInfoParams, ConfigGetVersionInfoResponse];
    "config.remove": [ConfigRemoveParams, ConfigRemoveResponse];
    "config.resetAdvancedConfig": [ConfigResetAdvancedConfigParams, ConfigResetAdvancedConfigResponse];
    "config.set": [ConfigSetParams, ConfigSetResponse];
    "config.setActiveDspPreset": [ConfigSetActiveDspPresetParams, ConfigSetActiveDspPresetResponse];
    "config.setAdvancedConfigValue": [ConfigSetAdvancedConfigValueParams, ConfigSetAdvancedConfigValueResponse];
    "config.setCursorFollowPlayback": [ConfigSetCursorFollowPlaybackParams, ConfigSetCursorFollowPlaybackResponse];
    "config.setOutputBuffer": [ConfigSetOutputBufferParams, ConfigSetOutputBufferResponse];
    "config.setOutputDevice": [ConfigSetOutputDeviceParams, ConfigSetOutputDeviceResponse];
    "config.setPlaybackFollowCursor": [ConfigSetPlaybackFollowCursorParams, ConfigSetPlaybackFollowCursorResponse];
    "config.setReplaygainMode": [ConfigSetReplaygainModeParams, ConfigSetReplaygainModeResponse];
    "config.showLibraryPreferences": [ConfigShowLibraryPreferencesParams, ConfigShowLibraryPreferencesResponse];
    "console.error": [ConsoleErrorParams, ConsoleErrorResponse];
    "console.log": [ConsoleLogParams, ConsoleLogResponse];
    "console.read": [ConsoleReadParams, ConsoleReadResponse];
    "console.warn": [ConsoleWarnParams, ConsoleWarnResponse];
    "credential.create": [CredentialCreateParams, CredentialCreateResponse];
    "credential.get": [CredentialGetParams, CredentialGetResponse];
    "credential.list": [CredentialListParams, CredentialListResponse];
    "credential.remove": [CredentialRemoveParams, CredentialRemoveResponse];
    "credential.store": [CredentialStoreParams, CredentialStoreResponse];
    "cursor.isHidden": [CursorIsHiddenParams, CursorIsHiddenResponse];
    "cursor.setHidden": [CursorSetHiddenParams, CursorSetHiddenResponse];
    "dialog.confirm": [DialogConfirmParams, DialogConfirmResponse];
    "dialog.openFile": [DialogOpenFileParams, DialogOpenFileResponse];
    "dialog.openFolder": [DialogOpenFolderParams, DialogOpenFolderResponse];
    "dialog.saveFile": [DialogSaveFileParams, DialogSaveFileResponse];
    "discovery.executeContextMenuByPath": [DiscoveryExecuteContextMenuByPathParams, DiscoveryExecuteContextMenuByPathResponse];
    "discovery.executeContextMenuCommand": [DiscoveryExecuteContextMenuCommandParams, DiscoveryExecuteContextMenuCommandResponse];
    "discovery.executeMainMenuCommand": [DiscoveryExecuteMainMenuCommandParams, DiscoveryExecuteMainMenuCommandResponse];
    "discovery.getAllServices": [DiscoveryGetAllServicesParams, DiscoveryGetAllServicesResponse];
    "discovery.getComponents": [DiscoveryGetComponentsParams, DiscoveryGetComponentsResponse];
    "discovery.getContextMenuCommands": [DiscoveryGetContextMenuCommandsParams, DiscoveryGetContextMenuCommandsResponse];
    "discovery.getContextMenuTree": [DiscoveryGetContextMenuTreeParams, DiscoveryGetContextMenuTreeResponse];
    "discovery.getDspEntries": [DiscoveryGetDspEntriesParams, DiscoveryGetDspEntriesResponse];
    "discovery.getInputFormats": [DiscoveryGetInputFormatsParams, DiscoveryGetInputFormatsResponse];
    "discovery.getMainMenuCommands": [DiscoveryGetMainMenuCommandsParams, DiscoveryGetMainMenuCommandsResponse];
    "discovery.getMainMenuGroups": [DiscoveryGetMainMenuGroupsParams, DiscoveryGetMainMenuGroupsResponse];
    "discovery.getOutputDevices": [DiscoveryGetOutputDevicesParams, DiscoveryGetOutputDevicesResponse];
    "discovery.getPreferencePages": [DiscoveryGetPreferencePagesParams, DiscoveryGetPreferencePagesResponse];
    "discovery.getUIElements": [DiscoveryGetUIElementsParams, DiscoveryGetUIElementsResponse];
    "discovery.searchCommands": [DiscoverySearchCommandsParams, DiscoverySearchCommandsResponse];
    /** @experimental */
    "dnd.cancelCopy": [DndCancelCopyParams, DndCancelCopyResponse];
    /** @experimental */
    "dnd.cancelResolve": [DndCancelResolveParams, DndCancelResolveResponse];
    /** @experimental */
    "dnd.commitCopy": [DndCommitCopyParams, DndCommitCopyResponse];
    "dnd.getCapabilities": [DndGetCapabilitiesParams, DndGetCapabilitiesResponse];
    /** @experimental */
    "dnd.getCopyState": [DndGetCopyStateParams, DndGetCopyStateResponse];
    /** @experimental */
    "dnd.getHoverSummary": [DndGetHoverSummaryParams, DndGetHoverSummaryResponse];
    "dnd.getPathsAsync": [DndGetPathsAsyncParams, DndGetPathsAsyncResponse];
    /** @experimental */
    "dnd.getPlaylistSnapshot": [DndGetPlaylistSnapshotParams, DndGetPlaylistSnapshotResponse];
    /** @experimental */
    "dnd.getReceiveState": [DndGetReceiveStateParams, DndGetReceiveStateResponse];
    /** @experimental */
    "dnd.getResolvedItems": [DndGetResolvedItemsParams, DndGetResolvedItemsResponse];
    /** @experimental */
    "dnd.getResolveState": [DndGetResolveStateParams, DndGetResolveStateResponse];
    /** @experimental */
    "dnd.prepareCopy": [DndPrepareCopyParams, DndPrepareCopyResponse];
    "dnd.prepareDrag": [DndPrepareDragParams, DndPrepareDragResponse];
    /** @experimental */
    "dnd.prepareNewPlaylistCopy": [DndPrepareNewPlaylistCopyParams, DndPrepareNewPlaylistCopyResponse];
    /** @experimental */
    "dnd.releaseCopy": [DndReleaseCopyParams, DndReleaseCopyResponse];
    /** @experimental */
    "dnd.releaseResolved": [DndReleaseResolvedParams, DndReleaseResolvedResponse];
    /** @experimental */
    "dnd.resolveAsync": [DndResolveAsyncParams, DndResolveAsyncResponse];
    /** @experimental */
    "dnd.revokeReceiveRegion": [DndRevokeReceiveRegionParams, DndRevokeReceiveRegionResponse];
    /** @experimental */
    "dnd.setReceiveEnabled": [DndSetReceiveEnabledParams, DndSetReceiveEnabledResponse];
    /** @experimental */
    "dnd.setReceiveRegion": [DndSetReceiveRegionParams, DndSetReceiveRegionResponse];
    "dnd.startDrag": [DndStartDragParams, DndStartDragResponse];
    /** @experimental */
    "dnd.suggestPlaylistName": [DndSuggestPlaylistNameParams, DndSuggestPlaylistNameResponse];
    "dsp.addDsp": [DspAddDspParams, DspAddDspResponse];
    "dsp.applyPreset": [DspApplyPresetParams, DspApplyPresetResponse];
    "dsp.getAvailable": [DspGetAvailableParams, DspGetAvailableResponse];
    "dsp.getChain": [DspGetChainParams, DspGetChainResponse];
    "dsp.getEqualizer": [DspGetEqualizerParams, DspGetEqualizerResponse];
    "dsp.getPresets": [DspGetPresetsParams, DspGetPresetsResponse];
    "dsp.moveDsp": [DspMoveDspParams, DspMoveDspResponse];
    "dsp.removeDsp": [DspRemoveDspParams, DspRemoveDspResponse];
    "dsp.setChain": [DspSetChainParams, DspSetChainResponse];
    "dsp.setEqualizer": [DspSetEqualizerParams, DspSetEqualizerResponse];
    "dsp.showConfig": [DspShowConfigParams, DspShowConfigResponse];
    "event.emit": [EventEmitParams, EventEmitResponse];
    "event.emitTo": [EventEmitToParams, EventEmitToResponse];
    "file.cancelOp": [FileCancelOpParams, FileCancelOpResponse];
    "file.copy": [FileCopyParams, FileCopyResponse];
    "file.copyAsync": [FileCopyAsyncParams, FileCopyAsyncResponse];
    "file.delete": [FileDeleteParams, FileDeleteResponse];
    "file.deleteAsync": [FileDeleteAsyncParams, FileDeleteAsyncResponse];
    "file.exists": [FileExistsParams, FileExistsResponse];
    "file.getInfo": [FileGetInfoParams, FileGetInfoResponse];
    "file.list": [FileListParams, FileListResponse];
    "file.mkdir": [FileMkdirParams, FileMkdirResponse];
    "file.move": [FileMoveParams, FileMoveResponse];
    "file.moveAsync": [FileMoveAsyncParams, FileMoveAsyncResponse];
    "file.read": [FileReadParams, FileReadResponse];
    "file.rename": [FileRenameParams, FileRenameResponse];
    "file.write": [FileWriteParams, FileWriteResponse];
    "http.abort": [HttpAbortParams, HttpAbortResponse];
    "http.delete": [HttpDeleteParams, HttpDeleteResponse];
    "http.download": [HttpDownloadParams, HttpDownloadResponse];
    "http.fetch": [HttpFetchParams, HttpFetchResponse];
    "http.get": [HttpGetParams, HttpGetResponse];
    "http.head": [HttpHeadParams, HttpHeadResponse];
    "http.patch": [HttpPatchParams, HttpPatchResponse];
    "http.post": [HttpPostParams, HttpPostResponse];
    "http.put": [HttpPutParams, HttpPutResponse];
    "http.requestLocalAccess": [HttpRequestLocalAccessParams, HttpRequestLocalAccessResponse];
    "jitQueue.clear": [JitQueueClearParams, JitQueueClearResponse];
    "jitQueue.enqueueNext": [JitQueueEnqueueNextParams, JitQueueEnqueueNextResponse];
    "jitQueue.getState": [JitQueueGetStateParams, JitQueueGetStateResponse];
    "jitQueue.notifyEmpty": [JitQueueNotifyEmptyParams, JitQueueNotifyEmptyResponse];
    "jitQueue.playNow": [JitQueuePlayNowParams, JitQueuePlayNowResponse];
    "jitQueue.preloadBatch": [JitQueuePreloadBatchParams, JitQueuePreloadBatchResponse];
    "jitQueue.skip": [JitQueueSkipParams, JitQueueSkipResponse];
    "jitQueue.stop": [JitQueueStopParams, JitQueueStopResponse];
    /** @experimental */
    "jitSession.adoptNative": [JitSessionAdoptNativeParams, JitSessionAdoptNativeResponse];
    /** @experimental */
    "jitSession.claimControl": [JitSessionClaimControlParams, JitSessionClaimControlResponse];
    /** @experimental */
    "jitSession.create": [JitSessionCreateParams, JitSessionCreateResponse];
    /** @experimental */
    "jitSession.discover": [JitSessionDiscoverParams, JitSessionDiscoverResponse];
    /** @experimental */
    "jitSession.getCapabilities": [JitSessionGetCapabilitiesParams, JitSessionGetCapabilitiesResponse];
    /** @experimental */
    "jitSession.getNativeContext": [JitSessionGetNativeContextParams, JitSessionGetNativeContextResponse];
    /** @experimental */
    "jitSession.getOperation": [JitSessionGetOperationParams, JitSessionGetOperationResponse];
    /** @experimental */
    "jitSession.getState": [JitSessionGetStateParams, JitSessionGetStateResponse];
    /** @experimental */
    "jitSession.play": [JitSessionPlayParams, JitSessionPlayResponse];
    /** @experimental */
    "jitSession.playNative": [JitSessionPlayNativeParams, JitSessionPlayNativeResponse];
    /** @experimental */
    "jitSession.prepareAdoption": [JitSessionPrepareAdoptionParams, JitSessionPrepareAdoptionResponse];
    /** @experimental */
    "jitSession.release": [JitSessionReleaseParams, JitSessionReleaseResponse];
    /** @experimental */
    "jitSession.setNativeNext": [JitSessionSetNativeNextParams, JitSessionSetNativeNextResponse];
    /** @experimental */
    "jitSession.setNativeQueue": [JitSessionSetNativeQueueParams, JitSessionSetNativeQueueResponse];
    /** @experimental */
    "jitSession.setNext": [JitSessionSetNextParams, JitSessionSetNextResponse];
    /** @experimental */
    "jitSession.skip": [JitSessionSkipParams, JitSessionSkipResponse];
    /** @experimental */
    "jitSession.stop": [JitSessionStopParams, JitSessionStopResponse];
    "keyboard.getRegisteredHotkeys": [KeyboardGetRegisteredHotkeysParams, KeyboardGetRegisteredHotkeysResponse];
    "keyboard.registerHotkey": [KeyboardRegisterHotkeyParams, KeyboardRegisterHotkeyResponse];
    /** @deprecated Has no effect and will be removed in 3.0; listen for `keydown` in the page instead. */
    "keyboard.registerShortcut": [KeyboardRegisterShortcutParams, KeyboardRegisterShortcutResponse];
    "keyboard.setReservedKeys": [KeyboardSetReservedKeysParams, KeyboardSetReservedKeysResponse];
    "keyboard.unregisterHotkey": [KeyboardUnregisterHotkeyParams, KeyboardUnregisterHotkeyResponse];
    /** @experimental */
    "library.addListToPlaylist": [LibraryAddListToPlaylistParams, LibraryAddListToPlaylistResponse];
    "library.addToPlaylist": [LibraryAddToPlaylistParams, LibraryAddToPlaylistResponse];
    "library.browseDirectory": [LibraryBrowseDirectoryParams, LibraryBrowseDirectoryResponse];
    "library.browseTree": [LibraryBrowseTreeParams, LibraryBrowseTreeResponse];
    /** @experimental */
    "library.createList": [LibraryCreateListParams, LibraryCreateListResponse];
    "library.getAlbums": [LibraryGetAlbumsParams, LibraryGetAlbumsResponse];
    "library.getAlbumTracks": [LibraryGetAlbumTracksParams, LibraryGetAlbumTracksResponse];
    "library.getAll": [LibraryGetAllParams, LibraryGetAllResponse];
    "library.getArtistAlbums": [LibraryGetArtistAlbumsParams, LibraryGetArtistAlbumsResponse];
    "library.getArtists": [LibraryGetArtistsParams, LibraryGetArtistsResponse];
    "library.getArtistTracks": [LibraryGetArtistTracksParams, LibraryGetArtistTracksResponse];
    "library.getByPath": [LibraryGetByPathParams, LibraryGetByPathResponse];
    "library.getCacheStats": [LibraryGetCacheStatsParams, LibraryGetCacheStatsResponse];
    "library.getChanges": [LibraryGetChangesParams, LibraryGetChangesResponse];
    "library.getCount": [LibraryGetCountParams, LibraryGetCountResponse];
    "library.getFieldValues": [LibraryGetFieldValuesParams, LibraryGetFieldValuesResponse];
    "library.getGenres": [LibraryGetGenresParams, LibraryGetGenresResponse];
    /** @experimental */
    "library.getListTracks": [LibraryGetListTracksParams, LibraryGetListTracksResponse];
    "library.getRandomTracks": [LibraryGetRandomTracksParams, LibraryGetRandomTracksResponse];
    "library.getRecentlyAdded": [LibraryGetRecentlyAddedParams, LibraryGetRecentlyAddedResponse];
    "library.getRoots": [LibraryGetRootsParams, LibraryGetRootsResponse];
    "library.getStats": [LibraryGetStatsParams, LibraryGetStatsResponse];
    "library.getStatus": [LibraryGetStatusParams, LibraryGetStatusResponse];
    "library.getTracks": [LibraryGetTracksParams, LibraryGetTracksResponse];
    "library.invalidateCache": [LibraryInvalidateCacheParams, LibraryInvalidateCacheResponse];
    "library.isEnabled": [LibraryIsEnabledParams, LibraryIsEnabledResponse];
    "library.query": [LibraryQueryParams, LibraryQueryResponse];
    "library.refresh": [LibraryRefreshParams, LibraryRefreshResponse];
    /** @experimental */
    "library.releaseList": [LibraryReleaseListParams, LibraryReleaseListResponse];
    "library.rescan": [LibraryRescanParams, LibraryRescanResponse];
    "library.search": [LibrarySearchParams, LibrarySearchResponse];
    "log.clear": [LogClearParams, LogClearResponse];
    "log.read": [LogReadParams, LogReadResponse];
    "log.write": [LogWriteParams, LogWriteResponse];
    "lyrics.exists": [LyricsExistsParams, LyricsExistsResponse];
    "lyrics.get": [LyricsGetParams, LyricsGetResponse];
    "lyrics.save": [LyricsSaveParams, LyricsSaveResponse];
    /** @experimental */
    "media.getContainerInfo": [MediaGetContainerInfoParams, MediaGetContainerInfoResponse];
    /** @experimental */
    "media.getKeyframes": [MediaGetKeyframesParams, MediaGetKeyframesResponse];
    /** @experimental */
    "media.getStreamUrl": [MediaGetStreamUrlParams, MediaGetStreamUrlResponse];
    /** @experimental */
    "media.readSubtitleTrack": [MediaReadSubtitleTrackParams, MediaReadSubtitleTrackResponse];
    "menu.close": [MenuCloseParams, MenuCloseResponse];
    "menu.getContextMenu": [MenuGetContextMenuParams, MenuGetContextMenuResponse];
    "menu.getMainMenu": [MenuGetMainMenuParams, MenuGetMainMenuResponse];
    "menu.runContextCommand": [MenuRunContextCommandParams, MenuRunContextCommandResponse];
    "menu.runContextCommandById": [MenuRunContextCommandByIdParams, MenuRunContextCommandByIdResponse];
    "menu.runMainMenuCommand": [MenuRunMainMenuCommandParams, MenuRunMainMenuCommandResponse];
    "menu.show": [MenuShowParams, MenuShowResponse];
    "menu.showNativePopup": [MenuShowNativePopupParams, MenuShowNativePopupResponse];
    "metadata.cancelProbe": [MetadataCancelProbeParams, MetadataCancelProbeResponse];
    "metadata.embedArtwork": [MetadataEmbedArtworkParams, MetadataEmbedArtworkResponse];
    "metadata.probeBatchAsync": [MetadataProbeBatchAsyncParams, MetadataProbeBatchAsyncResponse];
    "metadata.read": [MetadataReadParams, MetadataReadResponse];
    "metadata.readBatch": [MetadataReadBatchParams, MetadataReadBatchResponse];
    "metadata.readByPath": [MetadataReadByPathParams, MetadataReadByPathResponse];
    "metadata.readRaw": [MetadataReadRawParams, MetadataReadRawResponse];
    "metadata.removeEmbeddedArt": [MetadataRemoveEmbeddedArtParams, MetadataRemoveEmbeddedArtResponse];
    "metadata.removeField": [MetadataRemoveFieldParams, MetadataRemoveFieldResponse];
    "metadata.removeTag": [MetadataRemoveTagParams, MetadataRemoveTagResponse];
    "metadata.setBrowseInfo": [MetadataSetBrowseInfoParams, MetadataSetBrowseInfoResponse];
    "metadata.write": [MetadataWriteParams, MetadataWriteResponse];
    "metadata.writeBatch": [MetadataWriteBatchParams, MetadataWriteBatchResponse];
    "misc.exit": [MiscExitParams, MiscExitResponse];
    "misc.getComponentPath": [MiscGetComponentPathParams, MiscGetComponentPathResponse];
    "misc.getFoobarPath": [MiscGetFoobarPathParams, MiscGetFoobarPathResponse];
    "misc.getProfilePath": [MiscGetProfilePathParams, MiscGetProfilePathResponse];
    "misc.restart": [MiscRestartParams, MiscRestartResponse];
    "misc.showConsole": [MiscShowConsoleParams, MiscShowConsoleResponse];
    "misc.showLibrarySearch": [MiscShowLibrarySearchParams, MiscShowLibrarySearchResponse];
    "misc.showPopupMessage": [MiscShowPopupMessageParams, MiscShowPopupMessageResponse];
    "misc.showPreferences": [MiscShowPreferencesParams, MiscShowPreferencesResponse];
    "output.getDevices": [OutputGetDevicesParams, OutputGetDevicesResponse];
    "output.getEntries": [OutputGetEntriesParams, OutputGetEntriesResponse];
    "output.getSettings": [OutputGetSettingsParams, OutputGetSettingsResponse];
    "panel.getColours": [PanelGetColoursParams, PanelGetColoursResponse];
    "panel.getConfig": [PanelGetConfigParams, PanelGetConfigResponse];
    "panel.setConfig": [PanelSetConfigParams, PanelSetConfigResponse];
    "playback.getCurrentTrack": [PlaybackGetCurrentTrackParams, PlaybackGetCurrentTrackResponse];
    "playback.getCurrentTrackIndex": [PlaybackGetCurrentTrackIndexParams, PlaybackGetCurrentTrackIndexResponse];
    "playback.getPlaybackOrder": [PlaybackGetPlaybackOrderParams, PlaybackGetPlaybackOrderResponse];
    "playback.getPlayingPlaylist": [PlaybackGetPlayingPlaylistParams, PlaybackGetPlayingPlaylistResponse];
    "playback.getPosition": [PlaybackGetPositionParams, PlaybackGetPositionResponse];
    "playback.getState": [PlaybackGetStateParams, PlaybackGetStateResponse];
    "playback.getStopAfterCurrent": [PlaybackGetStopAfterCurrentParams, PlaybackGetStopAfterCurrentResponse];
    "playback.getVolume": [PlaybackGetVolumeParams, PlaybackGetVolumeResponse];
    "playback.mute": [PlaybackMuteParams, PlaybackMuteResponse];
    "playback.next": [PlaybackNextParams, PlaybackNextResponse];
    "playback.pause": [PlaybackPauseParams, PlaybackPauseResponse];
    "playback.play": [PlaybackPlayParams, PlaybackPlayResponse];
    "playback.playOrPause": [PlaybackPlayOrPauseParams, PlaybackPlayOrPauseResponse];
    "playback.playPath": [PlaybackPlayPathParams, PlaybackPlayPathResponse];
    "playback.playPaths": [PlaybackPlayPathsParams, PlaybackPlayPathsResponse];
    "playback.playPause": [PlaybackPlayPauseParams, PlaybackPlayPauseResponse];
    "playback.previous": [PlaybackPreviousParams, PlaybackPreviousResponse];
    "playback.random": [PlaybackRandomParams, PlaybackRandomResponse];
    "playback.setPlaybackOrder": [PlaybackSetPlaybackOrderParams, PlaybackSetPlaybackOrderResponse];
    "playback.setPosition": [PlaybackSetPositionParams, PlaybackSetPositionResponse];
    "playback.setStopAfterCurrent": [PlaybackSetStopAfterCurrentParams, PlaybackSetStopAfterCurrentResponse];
    "playback.setVolume": [PlaybackSetVolumeParams, PlaybackSetVolumeResponse];
    "playback.stop": [PlaybackStopParams, PlaybackStopResponse];
    "playback.toggleMute": [PlaybackToggleMuteParams, PlaybackToggleMuteResponse];
    "playback.toggleStopAfterCurrent": [PlaybackToggleStopAfterCurrentParams, PlaybackToggleStopAfterCurrentResponse];
    "playback.volumeDown": [PlaybackVolumeDownParams, PlaybackVolumeDownResponse];
    "playback.volumeUp": [PlaybackVolumeUpParams, PlaybackVolumeUpResponse];
    "playcount.get": [PlaycountGetParams, PlaycountGetResponse];
    "playcount.getBatch": [PlaycountGetBatchParams, PlaycountGetBatchResponse];
    "playcount.getStats": [PlaycountGetStatsParams, PlaycountGetStatsResponse];
    "playcount.set": [PlaycountSetParams, PlaycountSetResponse];
    "playlist.addHandles": [PlaylistAddHandlesParams, PlaylistAddHandlesResponse];
    "playlist.addPaths": [PlaylistAddPathsParams, PlaylistAddPathsResponse];
    "playlist.addPathsAsync": [PlaylistAddPathsAsyncParams, PlaylistAddPathsAsyncResponse];
    "playlist.addPathsSequential": [PlaylistAddPathsSequentialParams, PlaylistAddPathsSequentialResponse];
    "playlist.clear": [PlaylistClearParams, PlaylistClearResponse];
    "playlist.convertToAutoplaylist": [PlaylistConvertToAutoplaylistParams, PlaylistConvertToAutoplaylistResponse];
    "playlist.create": [PlaylistCreateParams, PlaylistCreateResponse];
    "playlist.createAutoplaylist": [PlaylistCreateAutoplaylistParams, PlaylistCreateAutoplaylistResponse];
    "playlist.createManagedAutoplaylist": [PlaylistCreateManagedAutoplaylistParams, PlaylistCreateManagedAutoplaylistResponse];
    "playlist.deselectAll": [PlaylistDeselectAllParams, PlaylistDeselectAllResponse];
    "playlist.duplicate": [PlaylistDuplicateParams, PlaylistDuplicateResponse];
    "playlist.focusTrack": [PlaylistFocusTrackParams, PlaylistFocusTrackResponse];
    "playlist.getActive": [PlaylistGetActiveParams, PlaylistGetActiveResponse];
    "playlist.getAll": [PlaylistGetAllParams, PlaylistGetAllResponse];
    "playlist.getAutoplaylistConfig": [PlaylistGetAutoplaylistConfigParams, PlaylistGetAutoplaylistConfigResponse];
    "playlist.getAutoplaylistInfo": [PlaylistGetAutoplaylistInfoParams, PlaylistGetAutoplaylistInfoResponse];
    "playlist.getAutoplaylistQuery": [PlaylistGetAutoplaylistQueryParams, PlaylistGetAutoplaylistQueryResponse];
    "playlist.getAvailableColumns": [PlaylistGetAvailableColumnsParams, PlaylistGetAvailableColumnsResponse];
    "playlist.getCount": [PlaylistGetCountParams, PlaylistGetCountResponse];
    "playlist.getFocusedTrack": [PlaylistGetFocusedTrackParams, PlaylistGetFocusedTrackResponse];
    "playlist.getFocusTrack": [PlaylistGetFocusTrackParams, PlaylistGetFocusTrackResponse];
    "playlist.getGroupRuns": [PlaylistGetGroupRunsParams, PlaylistGetGroupRunsResponse];
    "playlist.getLockInfo": [PlaylistGetLockInfoParams, PlaylistGetLockInfoResponse];
    "playlist.getMatchingRows": [PlaylistGetMatchingRowsParams, PlaylistGetMatchingRowsResponse];
    "playlist.getPlaying": [PlaylistGetPlayingParams, PlaylistGetPlayingResponse];
    "playlist.getSelectedTracks": [PlaylistGetSelectedTracksParams, PlaylistGetSelectedTracksResponse];
    "playlist.getSelection": [PlaylistGetSelectionParams, PlaylistGetSelectionResponse];
    "playlist.getTrackCount": [PlaylistGetTrackCountParams, PlaylistGetTrackCountResponse];
    "playlist.getTracks": [PlaylistGetTracksParams, PlaylistGetTracksResponse];
    "playlist.getTracksAt": [PlaylistGetTracksAtParams, PlaylistGetTracksAtResponse];
    "playlist.getUndoState": [PlaylistGetUndoStateParams, PlaylistGetUndoStateResponse];
    "playlist.insertTracks": [PlaylistInsertTracksParams, PlaylistInsertTracksResponse];
    "playlist.isAutoplaylist": [PlaylistIsAutoplaylistParams, PlaylistIsAutoplaylistResponse];
    "playlist.isLocked": [PlaylistIsLockedParams, PlaylistIsLockedResponse];
    "playlist.lock": [PlaylistLockParams, PlaylistLockResponse];
    "playlist.moveTracks": [PlaylistMoveTracksParams, PlaylistMoveTracksResponse];
    "playlist.playTrack": [PlaylistPlayTrackParams, PlaylistPlayTrackResponse];
    "playlist.redo": [PlaylistRedoParams, PlaylistRedoResponse];
    "playlist.remove": [PlaylistRemoveParams, PlaylistRemoveResponse];
    "playlist.removeAutoplaylist": [PlaylistRemoveAutoplaylistParams, PlaylistRemoveAutoplaylistResponse];
    "playlist.removeSelectedTracks": [PlaylistRemoveSelectedTracksParams, PlaylistRemoveSelectedTracksResponse];
    "playlist.removeTracks": [PlaylistRemoveTracksParams, PlaylistRemoveTracksResponse];
    "playlist.rename": [PlaylistRenameParams, PlaylistRenameResponse];
    "playlist.reorder": [PlaylistReorderParams, PlaylistReorderResponse];
    "playlist.reorderPlaylists": [PlaylistReorderPlaylistsParams, PlaylistReorderPlaylistsResponse];
    "playlist.replaceAllAndPlay": [PlaylistReplaceAllAndPlayParams, PlaylistReplaceAllAndPlayResponse];
    "playlist.reverse": [PlaylistReverseParams, PlaylistReverseResponse];
    "playlist.selectAll": [PlaylistSelectAllParams, PlaylistSelectAllResponse];
    "playlist.setActive": [PlaylistSetActiveParams, PlaylistSetActiveResponse];
    "playlist.setAutoplaylistConfig": [PlaylistSetAutoplaylistConfigParams, PlaylistSetAutoplaylistConfigResponse];
    "playlist.setAutoplaylistQuery": [PlaylistSetAutoplaylistQueryParams, PlaylistSetAutoplaylistQueryResponse];
    "playlist.setFocusedTrack": [PlaylistSetFocusedTrackParams, PlaylistSetFocusedTrackResponse];
    "playlist.setSelection": [PlaylistSetSelectionParams, PlaylistSetSelectionResponse];
    "playlist.showAutoplaylistUI": [PlaylistShowAutoplaylistUIParams, PlaylistShowAutoplaylistUIResponse];
    "playlist.shuffle": [PlaylistShuffleParams, PlaylistShuffleResponse];
    "playlist.sort": [PlaylistSortParams, PlaylistSortResponse];
    "playlist.undo": [PlaylistUndoParams, PlaylistUndoResponse];
    "playlist.unlock": [PlaylistUnlockParams, PlaylistUnlockResponse];
    "port.connect": [PortConnectParams, PortConnectResponse];
    "port.disconnect": [PortDisconnectParams, PortDisconnectResponse];
    "port.getPorts": [PortGetPortsParams, PortGetPortsResponse];
    "port.postMessage": [PortPostMessageParams, PortPostMessageResponse];
    "port.postMessageTo": [PortPostMessageToParams, PortPostMessageToResponse];
    "prefs.get": [PrefsGetParams, PrefsGetResponse];
    "prefs.set": [PrefsSetParams, PrefsSetResponse];
    "queue.add": [QueueAddParams, QueueAddResponse];
    "queue.addPaths": [QueueAddPathsParams, QueueAddPathsResponse];
    "queue.clear": [QueueClearParams, QueueClearResponse];
    "queue.flush": [QueueFlushParams, QueueFlushResponse];
    "queue.get": [QueueGetParams, QueueGetResponse];
    "queue.getCount": [QueueGetCountParams, QueueGetCountResponse];
    "queue.insertNext": [QueueInsertNextParams, QueueInsertNextResponse];
    "queue.moveToTop": [QueueMoveToTopParams, QueueMoveToTopResponse];
    "queue.playNow": [QueuePlayNowParams, QueuePlayNowResponse];
    "queue.remove": [QueueRemoveParams, QueueRemoveResponse];
    "queue.setContents": [QueueSetContentsParams, QueueSetContentsResponse];
    "rating.get": [RatingGetParams, RatingGetResponse];
    "rating.set": [RatingSetParams, RatingSetResponse];
    "replaygain.clear": [ReplaygainClearParams, ReplaygainClearResponse];
    "replaygain.get": [ReplaygainGetParams, ReplaygainGetResponse];
    "replaygain.getMode": [ReplaygainGetModeParams, ReplaygainGetModeResponse];
    "replaygain.getPreamp": [ReplaygainGetPreampParams, ReplaygainGetPreampResponse];
    "replaygain.getSettings": [ReplaygainGetSettingsParams, ReplaygainGetSettingsResponse];
    "replaygain.scan": [ReplaygainScanParams, ReplaygainScanResponse];
    "replaygain.setMode": [ReplaygainSetModeParams, ReplaygainSetModeResponse];
    "replaygain.setPreamp": [ReplaygainSetPreampParams, ReplaygainSetPreampResponse];
    "selection.get": [SelectionGetParams, SelectionGetResponse];
    "selection.getType": [SelectionGetTypeParams, SelectionGetTypeResponse];
    "selection.getViewerMode": [SelectionGetViewerModeParams, SelectionGetViewerModeResponse];
    "selection.getViewingTrack": [SelectionGetViewingTrackParams, SelectionGetViewingTrackResponse];
    "selection.set": [SelectionSetParams, SelectionSetResponse];
    "selection.setPlaylistTracking": [SelectionSetPlaylistTrackingParams, SelectionSetPlaylistTrackingResponse];
    "shell.exec": [ShellExecParams, ShellExecResponse];
    "shell.openExternal": [ShellOpenExternalParams, ShellOpenExternalResponse];
    "shell.openWith": [ShellOpenWithParams, ShellOpenWithResponse];
    "shell.showInExplorer": [ShellShowInExplorerParams, ShellShowInExplorerResponse];
    "shell.spawn": [ShellSpawnParams, ShellSpawnResponse];
    "state.delete": [StateDeleteParams, StateDeleteResponse];
    "state.get": [StateGetParams, StateGetResponse];
    "state.keys": [StateKeysParams, StateKeysResponse];
    "state.set": [StateSetParams, StateSetResponse];
    "system.getApisByNamespace": [SystemGetApisByNamespaceParams, SystemGetApisByNamespaceResponse];
    "system.getApiStats": [SystemGetApiStatsParams, SystemGetApiStatsResponse];
    "system.getDPI": [SystemGetDPIParams, SystemGetDPIResponse];
    "system.getLocale": [SystemGetLocaleParams, SystemGetLocaleResponse];
    "system.getRegisteredPlugins": [SystemGetRegisteredPluginsParams, SystemGetRegisteredPluginsResponse];
    "system.getTheme": [SystemGetThemeParams, SystemGetThemeResponse];
    "system.isPluginRegistered": [SystemIsPluginRegisteredParams, SystemIsPluginRegisteredResponse];
    "system.listAvailableApis": [SystemListAvailableApisParams, SystemListAvailableApisResponse];
    "system.searchApis": [SystemSearchApisParams, SystemSearchApisResponse];
    "taskbar.flash": [TaskbarFlashParams, TaskbarFlashResponse];
    "taskbar.setOverlayIcon": [TaskbarSetOverlayIconParams, TaskbarSetOverlayIconResponse];
    "taskbar.setProgress": [TaskbarSetProgressParams, TaskbarSetProgressResponse];
    "taskbar.setThumbnailButtons": [TaskbarSetThumbnailButtonsParams, TaskbarSetThumbnailButtonsResponse];
    "taskbar.updateButton": [TaskbarUpdateButtonParams, TaskbarUpdateButtonResponse];
    "titleformat.eval": [TitleformatEvalParams, TitleformatEvalResponse];
    "titleformat.evalBatch": [TitleformatEvalBatchParams, TitleformatEvalBatchResponse];
    "titleformat.evalFields": [TitleformatEvalFieldsParams, TitleformatEvalFieldsResponse];
    "titleformat.evalFieldsBatch": [TitleformatEvalFieldsBatchParams, TitleformatEvalFieldsBatchResponse];
    "titleformat.getBuiltinFields": [TitleformatGetBuiltinFieldsParams, TitleformatGetBuiltinFieldsResponse];
    "tray.appendMenuItems": [TrayAppendMenuItemsParams, TrayAppendMenuItemsResponse];
    "tray.clearMenuItems": [TrayClearMenuItemsParams, TrayClearMenuItemsResponse];
    "tray.create": [TrayCreateParams, TrayCreateResponse];
    "tray.destroy": [TrayDestroyParams, TrayDestroyResponse];
    "tray.getMenuItems": [TrayGetMenuItemsParams, TrayGetMenuItemsResponse];
    "tray.isVisible": [TrayIsVisibleParams, TrayIsVisibleResponse];
    "tray.removeMenuItems": [TrayRemoveMenuItemsParams, TrayRemoveMenuItemsResponse];
    "tray.setClickAction": [TraySetClickActionParams, TraySetClickActionResponse];
    "tray.setCloseToTray": [TraySetCloseToTrayParams, TraySetCloseToTrayResponse];
    "tray.setContextMenu": [TraySetContextMenuParams, TraySetContextMenuResponse];
    "tray.setIcon": [TraySetIconParams, TraySetIconResponse];
    "tray.setMenuItemState": [TraySetMenuItemStateParams, TraySetMenuItemStateResponse];
    "tray.setMenuZones": [TraySetMenuZonesParams, TraySetMenuZonesResponse];
    "tray.setMinimizeToTray": [TraySetMinimizeToTrayParams, TraySetMinimizeToTrayResponse];
    "tray.setTooltip": [TraySetTooltipParams, TraySetTooltipResponse];
    "tray.showBalloon": [TrayShowBalloonParams, TrayShowBalloonResponse];
    /** @experimental */
    "ui.getModules": [UiGetModulesParams, UiGetModulesResponse];
    "ui.hideNotification": [UiHideNotificationParams, UiHideNotificationResponse];
    /** @experimental */
    "ui.setModule": [UiSetModuleParams, UiSetModuleResponse];
    "ui.showContextMenu": [UiShowContextMenuParams, UiShowContextMenuResponse];
    "ui.showCustomMenu": [UiShowCustomMenuParams, UiShowCustomMenuResponse];
    "ui.showNotification": [UiShowNotificationParams, UiShowNotificationResponse];
    "ui.showToast": [UiShowToastParams, UiShowToastResponse];
    "webview.getSource": [WebviewGetSourceParams, WebviewGetSourceResponse];
    "webview.getTemplates": [WebviewGetTemplatesParams, WebviewGetTemplatesResponse];
    "webview.setTemplate": [WebviewSetTemplateParams, WebviewSetTemplateResponse];
    "window.blur": [WindowBlurParams, WindowBlurResponse];
    "window.broadcast": [WindowBroadcastParams, WindowBroadcastResponse];
    "window.cancelClose": [WindowCancelCloseParams, WindowCancelCloseResponse];
    "window.center": [WindowCenterParams, WindowCenterResponse];
    "window.clearClickThroughExcludeRegions": [WindowClearClickThroughExcludeRegionsParams, WindowClearClickThroughExcludeRegionsResponse];
    "window.clearDragRegions": [WindowClearDragRegionsParams, WindowClearDragRegionsResponse];
    "window.clearNoDragRegions": [WindowClearNoDragRegionsParams, WindowClearNoDragRegionsResponse];
    "window.close": [WindowCloseParams, WindowCloseResponse];
    "window.closeAllPopups": [WindowCloseAllPopupsParams, WindowCloseAllPopupsResponse];
    "window.closePopup": [WindowClosePopupParams, WindowClosePopupResponse];
    "window.confirmClose": [WindowConfirmCloseParams, WindowConfirmCloseResponse];
    "window.createPopup": [WindowCreatePopupParams, WindowCreatePopupResponse];
    "window.enterFullscreen": [WindowEnterFullscreenParams, WindowEnterFullscreenResponse];
    "window.exitFullscreen": [WindowExitFullscreenParams, WindowExitFullscreenResponse];
    "window.flash": [WindowFlashParams, WindowFlashResponse];
    "window.flashTaskbar": [WindowFlashTaskbarParams, WindowFlashTaskbarResponse];
    "window.focus": [WindowFocusParams, WindowFocusResponse];
    "window.getAllWindows": [WindowGetAllWindowsParams, WindowGetAllWindowsResponse];
    "window.getBackdropPolicy": [WindowGetBackdropPolicyParams, WindowGetBackdropPolicyResponse];
    "window.getBounds": [WindowGetBoundsParams, WindowGetBoundsResponse];
    "window.getCaptionButtonsWidth": [WindowGetCaptionButtonsWidthParams, WindowGetCaptionButtonsWidthResponse];
    "window.getCornerPreference": [WindowGetCornerPreferenceParams, WindowGetCornerPreferenceResponse];
    "window.getCurrentWindowId": [WindowGetCurrentWindowIdParams, WindowGetCurrentWindowIdResponse];
    "window.getDevServerConfig": [WindowGetDevServerConfigParams, WindowGetDevServerConfigResponse];
    "window.getDpiScale": [WindowGetDpiScaleParams, WindowGetDpiScaleResponse];
    "window.getMaxSize": [WindowGetMaxSizeParams, WindowGetMaxSizeResponse];
    "window.getMinSize": [WindowGetMinSizeParams, WindowGetMinSizeResponse];
    "window.getMode": [WindowGetModeParams, WindowGetModeResponse];
    "window.getPopupBehavior": [WindowGetPopupBehaviorParams, WindowGetPopupBehaviorResponse];
    "window.getState": [WindowGetStateParams, WindowGetStateResponse];
    "window.getTitle": [WindowGetTitleParams, WindowGetTitleResponse];
    "window.getTitlebarHeight": [WindowGetTitlebarHeightParams, WindowGetTitlebarHeightResponse];
    "window.getTitlebarInfo": [WindowGetTitlebarInfoParams, WindowGetTitlebarInfoResponse];
    "window.getZoom": [WindowGetZoomParams, WindowGetZoomResponse];
    "window.hasSavedBounds": [WindowHasSavedBoundsParams, WindowHasSavedBoundsResponse];
    "window.isAlwaysOnTop": [WindowIsAlwaysOnTopParams, WindowIsAlwaysOnTopResponse];
    "window.isClickThrough": [WindowIsClickThroughParams, WindowIsClickThroughResponse];
    "window.isFullscreen": [WindowIsFullscreenParams, WindowIsFullscreenResponse];
    "window.isMaximized": [WindowIsMaximizedParams, WindowIsMaximizedResponse];
    "window.isMinimized": [WindowIsMinimizedParams, WindowIsMinimizedResponse];
    "window.isResizable": [WindowIsResizableParams, WindowIsResizableResponse];
    "window.maximize": [WindowMaximizeParams, WindowMaximizeResponse];
    "window.minimize": [WindowMinimizeParams, WindowMinimizeResponse];
    "window.refreshWebView": [WindowRefreshWebViewParams, WindowRefreshWebViewResponse];
    "window.reload": [WindowReloadParams, WindowReloadResponse];
    "window.resetZoom": [WindowResetZoomParams, WindowResetZoomResponse];
    "window.restore": [WindowRestoreParams, WindowRestoreResponse];
    "window.sendMessage": [WindowSendMessageParams, WindowSendMessageResponse];
    "window.setAcrylic": [WindowSetAcrylicParams, WindowSetAcrylicResponse];
    "window.setAlwaysOnTop": [WindowSetAlwaysOnTopParams, WindowSetAlwaysOnTopResponse];
    "window.setAspectRatio": [WindowSetAspectRatioParams, WindowSetAspectRatioResponse];
    "window.setBackdropPolicy": [WindowSetBackdropPolicyParams, WindowSetBackdropPolicyResponse];
    "window.setBackgroundTransparency": [WindowSetBackgroundTransparencyParams, WindowSetBackgroundTransparencyResponse];
    "window.setBlur": [WindowSetBlurParams, WindowSetBlurResponse];
    "window.setBounds": [WindowSetBoundsParams, WindowSetBoundsResponse];
    "window.setClickThrough": [WindowSetClickThroughParams, WindowSetClickThroughResponse];
    "window.setClickThroughExcludeRegions": [WindowSetClickThroughExcludeRegionsParams, WindowSetClickThroughExcludeRegionsResponse];
    "window.setCornerPreference": [WindowSetCornerPreferenceParams, WindowSetCornerPreferenceResponse];
    "window.setDarkMode": [WindowSetDarkModeParams, WindowSetDarkModeResponse];
    "window.setDevServerConfig": [WindowSetDevServerConfigParams, WindowSetDevServerConfigResponse];
    "window.setDragRegions": [WindowSetDragRegionsParams, WindowSetDragRegionsResponse];
    "window.setFrameless": [WindowSetFramelessParams, WindowSetFramelessResponse];
    "window.setFullscreen": [WindowSetFullscreenParams, WindowSetFullscreenResponse];
    "window.setMaximizeButtonRegion": [WindowSetMaximizeButtonRegionParams, WindowSetMaximizeButtonRegionResponse];
    "window.setMaxSize": [WindowSetMaxSizeParams, WindowSetMaxSizeResponse];
    "window.setMica": [WindowSetMicaParams, WindowSetMicaResponse];
    "window.setMicaEffect": [WindowSetMicaEffectParams, WindowSetMicaEffectResponse];
    "window.setMinSize": [WindowSetMinSizeParams, WindowSetMinSizeResponse];
    "window.setNoDragRegions": [WindowSetNoDragRegionsParams, WindowSetNoDragRegionsResponse];
    "window.setPopupBehavior": [WindowSetPopupBehaviorParams, WindowSetPopupBehaviorResponse];
    "window.setPosition": [WindowSetPositionParams, WindowSetPositionResponse];
    "window.setResizable": [WindowSetResizableParams, WindowSetResizableResponse];
    "window.setSize": [WindowSetSizeParams, WindowSetSizeResponse];
    "window.setTitle": [WindowSetTitleParams, WindowSetTitleResponse];
    "window.setTitlebarHeight": [WindowSetTitlebarHeightParams, WindowSetTitlebarHeightResponse];
    "window.setZoom": [WindowSetZoomParams, WindowSetZoomResponse];
    "window.setZoomForDpi": [WindowSetZoomForDpiParams, WindowSetZoomForDpiResponse];
    "window.showSystemMenu": [WindowShowSystemMenuParams, WindowShowSystemMenuResponse];
    "window.startDrag": [WindowStartDragParams, WindowStartDragResponse];
    "window.startResize": [WindowStartResizeParams, WindowStartResizeResponse];
    "window.toggleAlwaysOnTop": [WindowToggleAlwaysOnTopParams, WindowToggleAlwaysOnTopResponse];
    "window.toggleFullscreen": [WindowToggleFullscreenParams, WindowToggleFullscreenResponse];
    "window.toggleMaximize": [WindowToggleMaximizeParams, WindowToggleMaximizeResponse];
}
