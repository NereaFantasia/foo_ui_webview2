# API 概述

页面经 `fb2k.invoke('namespace.method', params)` 调用的全部方法，按命名空间列出。事件见[事件 API](./events.md)。SDK 把这些方法封装为 `fb.*`，见 [SDK 命名空间](../sdk/namespaces.md)。

<!-- api-schema:begin index:namespaces -->
共 526 个方法，分属 44 个命名空间。

| 命名空间 | 方法数 | 所在页面 |
| --- | ---: | --- |
| `artwork` | 13 | [Artwork API](./artwork.md) |
| `audio` | 24 | [Audio 音频 API](./audio.md) |
| `clipboard` | 4 | [Clipboard 剪贴板 API](./clipboard.md) |
| `config` | 29 | [Config API](./config.md) |
| `console` | 4 | [Console 控制台 API](./console.md) |
| `credential` | 5 | [Credential 凭据 API](./credential.md) |
| `cursor` | 2 | [Cursor API](./cursor.md) |
| `dialog` | 4 | [Dialog 对话框 API](./dialog.md) |
| `discovery` | 15 | [Discovery 服务发现](./discovery.md) |
| `dnd` | 22 | [DnD 拖放 API](./dnd.md) |
| `dsp` | 11 | [DSP 音效处理 API](./dsp.md) |
| `event` | 2 | [Event 自定义事件 API](./event.md) |
| `file` | 14 | [File 文件 API](./file.md) |
| `http` | 10 | [HTTP API](./http.md) |
| `jitQueue` | 8 | [JIT Queue 即时队列 API](./jit-queue.md) |
| `jitSession` | 17 | [JIT Session 会话 API](./jit-session.md) |
| `keyboard` | 5 | [Keyboard 键盘 API](./keyboard.md) |
| `library` | 31 | [Library API](./library.md) |
| `log` | 3 | [Log 日志文件 API](./log.md) |
| `lyrics` | 3 | [Lyrics 歌词 API](./lyrics.md) |
| `media` | 4 | [Media 媒体 API](./media.md) |
| `menu` | 8 | [Menu 菜单 API](./menu.md) |
| `metadata` | 13 | [Metadata 元数据 API](./metadata.md) |
| `misc` | 9 | [Misc 杂项 API](./misc.md) |
| `output` | 3 | [Output 输出设备 API](./output.md) |
| `panel` | 3 | [Panel 面板 API](./panel.md) |
| `playback` | 27 | [Playback API](./playback.md) |
| `playcount` | 4 | [Playcount API](./playcount.md) |
| `playlist` | 58 | [Playlist API](./playlist.md) |
| `port` | 5 | [Port 跨窗口端口 API](./port.md) |
| `prefs` | 2 | [首选项 API](./prefs.md) |
| `queue` | 11 | [Queue 播放队列 API](./queue.md) |
| `rating` | 2 | [Rating 评分 API](./rating.md) |
| `replaygain` | 8 | [ReplayGain 回放增益 API](./replaygain.md) |
| `selection` | 6 | [Selection 选择 API](./selection.md) |
| `shell` | 5 | [Shell 系统外壳 API](./shell.md) |
| `state` | 4 | [State 共享状态 API](./state.md) |
| `system` | 9 | [System 系统 API](./system.md) |
| `taskbar` | 5 | [Taskbar 任务栏 API](./taskbar.md) |
| `titleformat` | 5 | [Titleformat API](./titleformat.md) |
| `tray` | 16 | [Tray 托盘 API](./tray.md) |
| `ui` | 7 | [UI 界面 API](./ui.md) |
| `webview` | 3 | [WebView API](./webview.md) |
| `window` | 83 | [Window 窗口](./window.md) |
<!-- api-schema:end -->

另有 `test.echo` 与 `test.ping` 两个方法，用来测试 Bridge 本身，见[Test 测试 API](./test.md#test-api)。

## 调用约定

- 方法名采用点号分隔（`playback.play`），事件名采用冒号分隔（`playback:trackChanged`）；事件名不可用于调用。
- 以 `namespace.__method` 命名的接口属于组件内置私有页面（如系统托盘菜单），非公开 API。
