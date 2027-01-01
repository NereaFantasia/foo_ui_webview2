# SDK 事件系统

事件名使用冒号格式，例如 `playback:trackChanged`；方法调用使用点格式，例如 `playback.play`。

## 订阅事件

```javascript
// 订阅事件，返回取消订阅函数
const unsubscribe = fb.on('playback:trackChanged', (track) => {
    console.log('Now playing:', track.title);
});

// 取消订阅
unsubscribe();
```

## 一次性事件

```javascript
fb.once('playback:trackChanged', (track) => {
    console.log('First track:', track.title);
});
```

## 取消订阅

```javascript
// 方式一：使用返回的 unsubscribe 函数（推荐）
const unsub = fb.on('playback:time', handler);
unsub();

// 方式二：手动 off
fb.on('playback:time', handler);
fb.off('playback:time', handler);
```

## 播放事件

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| playback:trackChanged | 曲目开始播放，包括首次起播 | PlaybackTrackChangedPayload |
| playback:stateChanged | 起播时及 `trackChanged` 后各报告一次，以后者的 `canSeek` 为准。暂停、恢复、用户停止或自然结束时也会报告 | {state, position, duration, canSeek, hostTime} (state: "playing" / "paused" / "stopped") |
| playback:paused | 播放/暂停切换 | {paused} |
| playback:stopped | 播放停止，包括切换曲目时的 `starting_another` | {reason} ("user" / "eof" / "starting_another" / "shutting_down" / "unknown") |
| playback:starting | 即将开始播放 | {command, paused} (command: "play" / "next" / "previous" / "random" / "unknown") |
| playback:seeked | 播放位置跳转 | {position, hostTime} |
| playback:volumeChanged | 音量变化 | {volume, volumeDb, muted, isMuted} |
| playback:time | 有页面可见时约每秒更新一次播放位置 | {position} |
| playback:timeHighRes | 播放中且有页面可见时约每 100 ms 更新一次位置 | {position, hostTime} |
| playback:orderChanged | 播放顺序变化 | {orderIndex, order} |
| playback:queueChanged | 播放队列变化。一次 `queue.*` 调用多次改动队列时只在最后发一次 | {origin, count, contentVersion} (origin: "user_added" / "user_removed" / "playback_advance" / "unknown") |
| playback:edited | 当前曲目元数据被编辑 | {title, artist, album, duration, path, ...} |
| playback:dynamicInfo | 动态信息变化（网络流） | {bitrate, streamTitle?} |
| playback:dynamicInfoTrack | 动态曲目信息变化 | {artist?, title?} |
| `playback:itemPlayed` | foobar2000 计入一次播放 | [`PlayedTrack`](../reference/types.md#playedtrack)，包含 `hostTime` |
| playback:stopAfterCurrentChanged | "当前曲目后停止"状态变化 | {enabled} |
| playback:followCursorChanged | "播放跟随光标"变化 | {enabled} |
| playback:cursorFollowChanged | "光标跟随播放"变化 | {enabled} |

### 记录播放时间

播满 60 秒，或播到结尾且至少播过全曲的三分之一时，foobar2000 计入一次播放。写入收听历史时使用 `hostTime`。即使页面稍后才收到事件，该值仍是宿主计数时的 Unix 整数毫秒。

```ts
const unsubscribe = fb.on('playback:itemPlayed', ({ handle, hostTime }) => {
    console.log(handle, new Date(hostTime).toISOString());
});
```

## 播放列表事件

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| playlist:activated | 活动播放列表切换 | {oldIndex, newIndex, newGuid} |
| playlist:created | 播放列表创建 | {index, guid, name} |
| playlist:removed | 播放列表删除 | {oldCount, newCount, indices, guids} |
| playlist:renamed | 播放列表重命名 | {index, guid, name} |
| playlist:reordered | 播放列表顺序变化 | {count, guids} |
| playlist:lockChanged | 锁定状态变化 | {playlist, playlistGuid, locked} |
| playlist:itemsAdded | 曲目添加 | {playlist, playlistGuid, start, count, contentVersion} |
| playlist:itemsRemoved | 曲目移除 | {playlist, playlistGuid, oldCount, newCount, contentVersion} |
| playlist:itemsReordered | 曲目重新排序 | {playlist, playlistGuid, count, contentVersion} |
| playlist:itemsReplaced | 曲目替换 | {playlist, playlistGuid, count, contentVersion} |
| playlist:selectionChanged | 选中项变化 | {playlist, playlistGuid} |
| playlist:focusChanged | 焦点曲目变化 | {playlist, playlistGuid, from, to} |
| playlist:defaultFormatChanged | 默认格式变化 | - |
| playlist:addComplete | `addPathsAsync` 返回回执并展开播放列表文件后广播。`success` 恒为 `true`，结果看 `status` | {operationId, playlistGuid, success, status, reason?, addedCount, totalCount} |
| playlist:undoStateChanged | 曲目变动后撤销或重做的可用性变化 | `{ playlist, playlistGuid, canUndo, canRedo }` |
| playlist:autoplaylistConfigChanged | 本组件管理的自动播放列表配置变化 | `{ playlistGuid, revision }` |
| playlist:autoplaylistUIResult | 原生编辑器调用返回或失败，仅发给原调用文档 | `PlaylistAutoplaylistUIResultPayload` |

## 媒体库 / 元数据事件

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| library:itemsAdded | 媒体库新增项目 | {count, handles, truncated, timestamp} |
| library:itemsRemoved | 媒体库移除项目 | {count, handles, truncated, timestamp} |
| library:itemsModified | 媒体库项目修改 | {count, handles, truncated, fromHook, timestamp} |
| library:initialized | 媒体库初始化完成 | {timestamp} |
| library:getAllResult | 异步 `library.getAll` 结果就绪 | LibraryGetAllResultPayload |
| metadata:writeComplete | 异步元数据写入完成 | MetadataWriteCompletePayload |
| metadata:probeProgress | 异步批量探测的一批结果就绪 | MetadataProbeProgressPayload |
| metadata:probeComplete | 异步批量探测收尾（完成 / 取消 / 失败） | MetadataProbeCompletePayload |
| metadb:changed | 元数据变化 | {tracks, count, handles, truncated, fromHook, timestamp} |
| selection:changed | 全局选区变化。距上次事件不足 50 ms 时跳过 | {count, type, handles, truncated, track?, nowPlaying?} |

## 音频事件

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| audio:spectrum | 频谱数据更新（需订阅）：频带，或 `output: 'bins'` 时的线性频点 | {spectrum?, left?, right?, output?, firstBin?, fftSize?, bands?} |
| audio:stream | `audio.subscribeStream` 的缓冲因音频格式变化被换掉；样本本身不经事件传递 | `{ subscriptionId, type: 'ended', epoch, reason: 'format-change' }` |
| audio:dspPresetChanged | DSP 链或其中某一项的设置变化 | - |
| audio:outputDeviceChanged | 输出配置变化 | - |
| audio:replaygainModeChanged | 播放用的任一 ReplayGain 设置变化 | {mode} |
| audio:fullWaveformReady | 完整波形生成完成 | {taskId, path, waveform, duration, ...} |
| audio:fullWaveformFailed | 完整波形生成失败或被取消（`code` 为 `"CANCELLED"`） | {taskId, path, error, code} |
| audio:pcmReady | `audio.decodePcm` 任务完成，样本随同一 `taskId` 的共享缓冲到达 | {taskId, path, sampleRate, channels, frames, ...} |
| audio:pcmFailed | `audio.decodePcm` 任务失败或被取消（`code` 为 `"CANCELLED"`）。若能确定打开或读取音频源失败的原因，事件会提供 [`reason`](../api/events.md#audio-pcmfailed) | `{ taskId, path, error, code, reason? }` |

## 窗口 / 面板 / UI 事件

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| window:alwaysOnTopChanged | foobar2000 自身的置顶选项变化 | {enabled} |
| window:stateChanged | 主窗口状态变化或弹出窗口进入、退出全屏时广播 | 状态变了的窗口的 windowId，规范字段 {isMaximized, isMinimized, isActive, isFullscreen}，另带兼容别名 maximized / minimized / active / fullscreen |
| window:activated | 主窗口激活或失去激活，仅发给主窗口页面 | `WindowActivatedPayload` |
| window:dpiChanged | 主窗口 DPI 变化，仅发给主窗口页面 | `WindowDpiChangedPayload` |
| window:popupOpened | 弹出窗口打开 | {windowId, title, url} |
| window:popupClosed | 弹出窗口关闭 | {windowId} |
| window:beforeClose | 启用 `beforeClose` 的弹出窗口请求关闭确认。3 秒内未答复则关闭 | {windowId} |
| window:message | 跨窗口消息接收 | {sourceWindowId, message} |
| window:behaviorChanged | 弹窗行为策略变更 | {windowId, profile, behavior, resolvedBehavior} |
| window:minimizeSuppressed | 抑制最小化（Win+D 策略） | {windowId, reason} |
| window:backdropStateChanged | 主窗口 / popup 的 DWM 激活/失焦策略生效 | {windowId, active, mode, effect} |
| window:hoverStateChanged | 光标进入、离开可点击穿透的弹出窗口，或点击穿透关闭 | {windowId, hovering} |
| panel:initialized | 面板初始化完成 | {mode, panelMode, windowId} |
| panel:focus | 面板获得焦点 | - |
| panel:blur | 面板失去焦点 | - |
| panel:visibilityChanged | DUI 面板可见性变化 | {visible} |
| panel:configChanged | 面板配置变化 | {panelName, templateName, edgeStyle, transparentBackground, grabFocus, enableDragDrop, enableDevTools, urlOverride} |
| ui:coloursChanged | 宿主配色或深色模式变化；仅 Default UI 与 Columns UI 面板 | HostColourScheme，与 panel.getColours() 的返回值一致 |
| ui:fontChanged | Default UI 字体变化；仅 Default UI 面板 | - |
| ui:menuItemClicked | 菜单项点击 | {id, label} |
| ui:toast | 通知消息 | {message, duration, type, position} |
| system:themeChanged | Default UI 配色变化，含深浅色切换；仅 Default UI 面板。`darkMode` 是 Default UI 的状态，可能与 `system.getTheme()` 不同 | {darkMode} |
| cursor:hiddenChanged | 光标隐藏状态变化 | CursorHiddenChangedPayload |
| taskbar:buttonClicked | 任务栏按钮被点击 | {id} |
| webview:processFailed | WebView2 进程出故障；`recovered` 表示 WebView 是否已恢复可用 | {kind, kindRaw, recovered, recoveryAction} |

## Tray 事件

托盘图标为应用级（无来源窗口），事件广播到所有窗口。

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| tray:click | 单击托盘图标 | {button, x, y} |
| tray:doubleClick | 双击托盘图标 | {x, y} |
| tray:beforeContextMenu | 右键菜单弹出前（异步；处理器内修改仅影响下一次右键） | {x, y} |
| tray:menuItemClicked | 普通用户托盘项点击 / 富控件值变更 | {id, value?} |

普通用户项与正在播放卡片上报 `{ id }`。自绘托盘菜单（`render: 'webview'`）中，设有 `keepOpen: true` 的普通用户叶子项每次激活都上报 `{ id }`，菜单和已展开的子菜单保持打开。内置播放项、系统项及声明了 `playbackAction`、`playbackOrder` 或 `bind` 的项由宿主直接执行，不派发此事件。

控件改值时上报 `{ id, value }`。`rating` 的值为 `0..max`，默认五星。`slider` 的值为 `[min, max]` 内的整数。`segmented` 的值为选中分段的索引，从 0 起。自绘菜单在改值时保持打开。原生菜单每次选择后关闭，滑块按档位显示，分段控件按普通项显示且不带 `value`。

## 应用 / 键盘 / 菜单事件

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| app:beforeQuit | foobar2000 即将退出；不论界面是哪个，都给包括面板在内的每个页面发一次；尽力而为，宿主不等处理函数 | - |
| [`prefs:changed`](./prefs.md#onchanged-listener) | 组件首选项的保存值改变，所有窗口和面板各收到一次通知 | `{ changes, restartRequired }` |
| keyboard:hotkey | 已注册快捷键触发 | {id, key, action} |
| menu:show | 仅内部菜单页收到此事件。主题页从 `menu.show` 应答读取 `menuId` | {menuId} |
| menu:select | 自绘菜单项被选中，仅发给打开菜单的页面 | {menuId, itemId} |
| menu:valueChanged | 自定义菜单里 rating / slider / segmented 值变更，菜单保持打开 | {menuId, itemId, value} |
| menu:dismiss | 自定义菜单关闭 | {menuId, reason} |

## 跨窗口通信事件

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| port:connected | 命名通道连接 | {portId, name, windowId} |
| port:disconnected | 命名通道断开 | {portId, name, windowId} |
| port:message | 收到跨窗口消息 | {portId, sourcePortId, sourceWindowId, message} |
| state:changed | 共享状态变更 | {key, value, previousValue, sourceWindowId, expiresAt?} |
| state:deleted | 共享状态删除或过期 | {key, sourceWindowId, reason} |

## 文件操作事件

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| file:opProgress | 异步 `file.copyAsync` / `moveAsync` / `deleteAsync` 的一批结果就绪 | FileOpProgressPayload |
| file:opComplete | 异步文件操作收尾（完成 / 取消） | FileOpCompletePayload |

两者都投递给发起该操作的那个窗口，这是 `results` 里可以带真实路径的前提。该窗口一旦销毁就解析不到，事件会回退投递到主实例，主实例未挂 WebView 时则被静默丢弃；什么情况下还会收到收尾事件见 [`cancelOp()`](/zh/sdk/file#cancelop-operationid)。进度按 64 条或 100 ms 先到者分批，最后的残余批必定排在 `file:opComplete` 之前。

## 插件事件

| 事件名 | 触发时机 | 数据 |
| --- | --- | --- |
| plugin:registered | 外部插件注册 | PluginRegisteredPayload |
| plugin:unregistered | 外部插件注销 | PluginUnregisteredPayload |
| api:registered | 外部 API 注册 | ApiRegisteredPayload |
| api:unregistered | 外部 API 注销 | ApiUnregisteredPayload |
| http:response | 异步 HTTP 请求完成 | HttpResponsePayload |
| http:downloadComplete | 下载完成 | HttpDownloadCompletePayload |
| jitQueue:needNext | 后端请求下一首 | {currentTrackId, reason} (reason 恒为 "trackChange") |
| jitQueue:trackChanged | 播放曲目变化 | {trackId, title} |
| jitQueue:listExhausted | 缓冲区耗尽 | {lastTrackId} |
| jitQueue:preloadComplete | JIT 预加载完成 | JitQueuePreloadCompletePayload |
| jitQueue:error | 错误 | {trackId, error, url 或 path} |

所有事件同时派发为 `fb2k:*` DOM 事件（CustomEvent）。

每个事件及其载荷字段见[事件 API](/zh/api/events)。 SMP 事件名映射见 [SMP 兼容层](/zh/reference/smp-compat#smp-events)。
