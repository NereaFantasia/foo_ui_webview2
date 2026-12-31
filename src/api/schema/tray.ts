import type { Int } from './common.js';

export interface Api {
  /**
   * Create the tray icon to receive input or display notifications. Repeated calls preserve
   * the actions configured with `setClickAction`. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.
   * The call also fails if the shell refuses to register the icon.
   * @zh 创建托盘图标以接收输入和显示通知。重复调用保留 `setClickAction` 设置的动作。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败。系统拒绝注册图标时调用也会失败
   */
  create(params: CreateParams): void;

  /**
   * Remove the icon, cancel pending clicks and reset every gesture to its default action.
   * If the main window is hidden in the tray, the host restores it.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 移除托盘图标，取消待处理的点击并恢复各手势的默认动作。若主窗口已隐藏到托盘，宿主会将其恢复显示。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  destroy(): void;

  /**
   * Replace the image of an existing tray icon. Create the icon with `tray.create` first.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 更换托盘图标的图像。请先调用 `tray.create` 创建图标。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  setIcon(params: SetIconParams): void;

  /**
   * Set the tooltip of an existing tray icon. Create the icon with `tray.create` first.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 设置托盘图标的悬停提示文字。请先调用 `tray.create` 创建图标。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  setTooltip(params: SetTooltipParams): void;

  /**
   * Show a balloon notification from an existing tray icon. Create the icon with `tray.create` first.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 通过托盘图标显示气泡通知。请先调用 `tray.create` 创建图标。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  showBalloon(params: ShowBalloonParams): void;

  /**
   * Replace the custom items in one menu zone. `config.customPosition` defaults to `top`.
   * Other zones are unchanged. An invalid item or a resource limit violation prevents the
   * entire update. Selecting a custom item emits `tray:menuItemClicked` unless it declares
   * `playbackAction`, `playbackOrder` or `bind`. These items and the built-in playback and system
   * items run natively without emitting the event. Use `setMenuZones` to replace all zones at once.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 替换 `config.customPosition` 指定分区的自定义菜单项，默认分区为 `top`。其他分区保持不变。任一项校验失败或超出资源限额时，整次更新不生效。选择普通自定义菜单项会触发 `tray:menuItemClicked`。内置播放项、系统项和声明了 `playbackAction`、`playbackOrder` 或 `bind` 的项由宿主直接执行，不派发此事件。一次替换所有分区请用 `setMenuZones`。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  setContextMenu(params: SetContextMenuParams): void;

  /**
   * Replace all three menu zones at once. Omitted zones are cleared. Items and `config`
   * follow the rules of `setContextMenu`. If any item is invalid or exceeds a resource limit,
   * the menu and its configuration stay unchanged. Use this call for a complete update to avoid
   * displaying a partial menu or duplicating rows when separate clear and append calls overlap.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 一次替换全部三个菜单分区，省略的分区会清空。菜单项和 `config` 沿用 `setContextMenu` 的规则。任一项校验失败或超出资源限额时，菜单和配置均保持不变。整批更新可避免分次清空和追加时显示不完整的菜单，也可避免多次更新交错导致菜单项重复。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  setMenuZones(params: SetMenuZonesParams): void;

  /**
   * Append items to one menu zone using the validation rules of `setContextMenu`.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 向一个菜单分区追加菜单项。校验规则同 `setContextMenu`。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  appendMenuItems(params: AppendMenuItemsParams): void;

  /**
   * Remove items with the given IDs from all zones, including submenus.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 按 ID 从所有分区及其子菜单中移除匹配项。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  removeMenuItems(params: RemoveMenuItemsParams): RemoveMenuItemsResult;

  /**
   * Clear custom items from one menu zone. Omit `position` to clear all three zones.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 清空一个菜单分区的自定义菜单项。省略 `position` 时清空全部三个分区。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  clearMenuItems(params: ClearMenuItemsParams): void;

  /**
   * List stored custom items in `top`, `playback`, `bottom` order as a single array.
   * The list excludes items added at runtime by `showPlaybackControls` and `showSystemItems`.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 按 `top`、`playback`、`bottom` 的顺序将各分区保存的自定义菜单项合并为一个数组返回。结果不含 `showPlaybackControls` 和 `showSystemItems` 在运行时添加的项。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  getMenuItems(): GetMenuItemsResult;

  /**
   * Update `checked` or `enabled` by item ID across all zones and submenus. Setting `checked`,
   * even to `false`, makes the item checkable. Changes appear the next time the menu opens.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 按 ID 在所有分区和子菜单中查找菜单项，更新其 `checked` 或 `enabled` 状态。指定 `checked` 后菜单项即可勾选，即使传入的是 `false`。改动在下次打开菜单时显示。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  setMenuItemState(params: SetMenuItemStateParams): SetMenuItemStateResult;

  /**
   * Hide the main window in the tray when minimized. Without a tray icon the window minimizes
   * normally. Call this after `tray.create`, which restores the preference setting.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 设置最小化主窗口时是否将其隐藏到托盘。未创建图标时，窗口照常最小化。`tray.create` 会恢复首选项中的设置，请在创建图标后调用。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  setMinimizeToTray(params: SetMinimizeToTrayParams): void;

  /**
   * Hide the main window in the tray when closed. Without a tray icon the window minimizes
   * to the taskbar. Call this after `tray.create`, which restores the preference setting.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 设置关闭主窗口时是否将其隐藏到托盘。未创建图标时，窗口会最小化到任务栏。`tray.create` 会恢复首选项中的设置，请在创建图标后调用。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  setCloseToTray(params: SetCloseToTrayParams): void;

  /**
   * Set the process-wide action for a tray gesture, even before `create`. The default gesture
   * is a left click (`click`) and its default action is `event`. Native actions run without
   * page scripts and emit no click event for that gesture. `toggleMainWindow` hides a visible,
   * non-minimized window and otherwise shows it. `showMainWindow` only shows it. Both restore
   * a minimized window when showing it and request focus, which Windows may decline. Playback
   * actions match `TrayMenuItem.playbackAction`. Each call cancels pending clicks. The latest
   * successful setting survives shell recreation until `destroy` resets all gestures.
   * Remove conflicting window commands from page listeners before switching to native actions.
   * Events already queued on the page still run.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 设置托盘手势的进程级动作，可在 `create` 前调用。默认手势为左键单击 `click`，默认动作为 `event`。原生动作无需执行页面脚本，也不派发该手势的点击事件。`toggleMainWindow` 隐藏可见且未最小化的主窗口，其他情况下显示主窗口。`showMainWindow` 只负责显示。两者在显示时都会还原最小化的窗口并请求焦点，系统可能拒绝聚焦。播放动作同 `TrayMenuItem.playbackAction`。每次调用都会取消待处理的点击。系统外壳重建后保留最后一次成功设置的动作，`destroy` 将全部手势恢复为默认值。启用原生动作前请先移除页面监听器中重复的窗口命令，已进入页面队列的事件仍会执行。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  setClickAction(params: SetClickActionParams): void;

  /**
   * Check whether the tray icon exists.
   * Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.
   * @zh 查询托盘图标是否存在。没有独立主窗口时，调用以 `PANEL_MODE_UNSUPPORTED` 失败
   */
  isVisible(): IsVisibleResult;
}

export interface Events {
  /**
   * The tray icon was clicked with the left button, on release. A right click opens the context
   * menu instead and sends `tray:beforeContextMenu`. Only emitted in the `event` click action.
   * @zh 系统托盘图标被鼠标左键单击释放时广播（仅在 event 点击模式下派发；鼠标右键触发上下文菜单时派发 tray:beforeContextMenu）
   * @delivery broadcast
   */
  click: ClickPayload;

  /**
   * A left double-click on the tray icon. Emitted when the double-click action is `event`,
   * or when it is `followClick` and the single-click action is `event`.
   * @zh 左键双击托盘图标时广播。双击动作设为 `event` 时直接派发。双击动作设为 `followClick` 时，仅在单击动作是 `event` 时派发
   * @delivery broadcast
   */
  doubleClick: CursorPositionPayload;

  /**
   * A custom tray item was selected or a control changed value. With `render: 'webview'`,
   * each activation of a custom item with `keepOpen: true` reports `{ id }` and each value
   * change reports `{ id, value }` without closing the menu. Built-in playback and system
   * items and items with `playbackAction`, `playbackOrder` or `bind` run natively and never
   * emit this event. Native menus close on each pick, offer slider stops (see `step`) and
   * show a segmented control as a plain item without `value`.
   * @zh 选择自定义托盘菜单项或更改控件值时广播。自绘菜单中，设有 `keepOpen: true` 的普通用户项每次激活都上报 `{ id }`，控件每次改值都上报 `{ id, value }`，菜单保持打开。内置播放项、系统项以及声明了 `playbackAction`、`playbackOrder` 或 `bind` 的项由宿主直接执行，不派发此事件。原生菜单每次选择后关闭，滑块按档位显示（见 `step`），分段控件按普通项显示且不带 `value`
   * @delivery broadcast
   */
  menuItemClicked: MenuItemClickedPayload;

  /**
   * The tray context menu is about to open on a right click. The menu does not wait for the
   * page, so changes a handler makes to it take effect from the next right click. It is sent
   * even when the menu has no visible row and nothing opens.
   * @zh 鼠标右键点击托盘图标且上下文菜单即将展开前广播（菜单弹出过程不阻塞等待前端响应，事件处理函数中对菜单结构的修改将于下一次右键时生效；即使当前菜单无可见菜单项导致未弹出菜单亦会派发此事件）
   * @delivery broadcast
   */
  beforeContextMenu: MenuPositionPayload;
}

interface ClickPayload {
  /**
   * Always `0`, the left button.
   * @zh 鼠标按键索引（固定为 0，表示鼠标左键）
   */
  button: Int;
  /**
   * Cursor x in screen coordinates.
   * @zh 光标所在的屏幕横坐标（像素）
   */
  x: Int;
  /**
   * Cursor y in screen coordinates.
   * @zh 光标所在的屏幕纵坐标（像素）
   */
  y: Int;
}

interface CursorPositionPayload {
  /**
   * Cursor x in screen coordinates.
   * @zh 光标所在的屏幕横坐标（像素）
   */
  x: Int;
  /**
   * Cursor y in screen coordinates.
   * @zh 光标所在的屏幕纵坐标（像素）
   */
  y: Int;
}

interface MenuPositionPayload {
  /**
   * Screen x of the cursor, where the menu opens.
   * @zh 托盘菜单弹出的屏幕横坐标锚点（像素）
   */
  x: Int;
  /**
   * Screen y of the cursor, where the menu opens.
   * @zh 托盘菜单弹出的屏幕纵坐标锚点（像素）
   */
  y: Int;
}

interface MenuItemClickedPayload {
  /**
   * The row's `id`; `""` for a row without one.
   * @zh 被触发菜单项的唯一标识符 id（无 id 的项为空字符串）
   */
  id: string;
  /**
   * The new value of a rich control: stars `0` to `max` for `rating` (`0` clears), a value
   * within `min` to `max` for `slider`, the index of the chosen segment for `segmented`. Absent
   * for other rows.
   * @zh 富控件的最新数值（rating 返回 0 至 max 星，0 表示清除评分；slider 返回 min 至 max 范围内的整数；segmented 返回当前选中分段的索引；普通菜单项不附带该字段）
   */
  value?: Int;
}

/**
 * Raw Base64 of an `.ico` file, without a `data:` or `base64:` prefix. An empty or undecodable
 * value falls back to the foobar2000 main icon.
 * @zh .ico 图标文件的原始 Base64 编码字符串（不含 data: 或 base64: 前缀；为空或解码失败时自动回退为 foobar2000 主程序图标）
 */
type IcoBase64 = string;

/**
 * A menu zone: `top` and `bottom` hold user rows above and below the built-in playback rows of
 * the `playback` zone.
 * @zh 托盘菜单分区（top 位于内置播放控制区上方；playback 为内置播放控制所在区；bottom 位于其下方）
 */
type TrayMenuPosition = 'top' | 'playback' | 'bottom';

interface CreateParams {
  /**
   * Icon to show.
   * @zh 托盘图标（.ico 文件原始 Base64 编码字符串；省略时使用默认图标）
   */
  icon?: IcoBase64;
  /**
   * Hover text.
   * @zh 鼠标悬停时的提示文本
   * @default "foobar2000"
   */
  tooltip?: string;
}

interface SetIconParams {
  /**
   * Icon to show.
   * @zh 待更新的托盘图标（.ico 文件原始 Base64 编码字符串）
   */
  icon?: IcoBase64;
}

interface SetTooltipParams {
  /**
   * Hover text; empty clears it.
   * @zh 待更新的悬停提示文本（传入空字符串表示清除提示）
   * @default ""
   */
  tooltip?: string;
}

interface ShowBalloonParams {
  /**
   * Notification title.
   * @zh 气泡通知标题文本
   * @default ""
   */
  title?: string;
  /**
   * Notification body.
   * @zh 气泡通知正文文本
   * @default ""
   */
  message?: string;
  /**
   * Icon shown in the balloon.
   * @zh 气泡通知图标类型（info 信息、warning 警告、error 错误）
   * @default "info"
   */
  icon?: 'info' | 'warning' | 'error';
}

/**
 * An inline monochrome SVG icon: the `viewBox` and the inner markup (for example
 * `<path d="..."/>`). Drawn by the `webview` backend only, through an allowlist of shape
 * elements and attributes; an illegal or oversized (over 32 KiB) icon is dropped and the row
 * is shown without it.
 * @zh 内联单色 SVG 图标定义（仅 webview 渲染后端支持；包含 viewBox 与内部元素标记，经过安全属性与标签白名单过滤；非法或体积超过 32 KiB 的图标将被丢弃并仅展示文字）
 */
interface TrayIconSvg {
  /**
   * The SVG `viewBox` attribute.
   * @zh SVG viewBox 视口属性
   */
  viewBox: string;
  /**
   * The SVG inner markup.
   * @zh SVG 内部矢量图形标记（例如 <path d="..."/>）
   */
  content: string;
}

/**
 * One option of a `segmented` row.
 * @zh 分段控件中的单个可选分段
 */
interface TraySegment {
  /**
   * Text of the segment, shown when it has no icon.
   * @zh 分段文本标签（未提供图标时展示）
   */
  label?: string;
  /**
   * Icon of the segment, preferred over the label.
   * @zh 分段矢量图标（优先级高于文本标签）
   */
  iconSvg?: TrayIconSvg;
  /**
   * `false` greys the segment out so it cannot be picked.
   * @zh 分段是否可用（为 false 时置灰且不可点击）
   * @default true
   */
  enabled?: boolean;
}

/**
 * One tray menu row. The rich kinds (`nowplaying`, `rating`, `slider`, `segmented`) are fully
 * rendered by the `webview` backend only; the native backend degrades them (a disabled header
 * line, a 1 to `max` stars submenu, a stepped-level submenu, a plain text row).
 * @zh 托盘菜单项定义（富类型 nowplaying、rating、slider、segmented 仅在 webview 渲染后端下完整支持；native 原生后端将自动降级为禁用标题、星级子菜单、分档子菜单或普通文本行）
 */
interface TrayMenuItem {
  /**
   * Identifier reported by `tray:menuItemClicked`; omit for separators. The exact ids
   * `_sys_show` and `_sys_exit` are the native show-main-window and exit rows, which keep the
   * caller's label and skip the matching built-in injection.
   * @zh 菜单项唯一标识符（由 tray:menuItemClicked 事件上报；分隔线可省略；预留的 _sys_show 与 _sys_exit 将绑定原生显示主窗口与退出行为并抑制默认系统项注入）
   */
  id?: string;
  /**
   * Display text.
   * @zh 菜单项显示文本
   */
  label?: string;
  /**
   * Shortcut hint to the right of the label on a normal WebView menu row, including
   * checkable rows and submenu parents. The text does not register a key binding.
   * Native tray menus, separators and rich controls ignore it.
   * @zh 自绘托盘菜单中普通项标签右侧的快捷键提示，可用于勾选项和子菜单入口。只显示文本，不注册按键。原生托盘菜单、分隔线和富控件忽略此字段
   */
  shortcut?: string;
  /**
   * Row kind. `checkbox` is an older spelling of a checkable `normal` row; a checkmark is
   * otherwise driven by `checked`.
   * @zh 菜单项展现类型（checkbox 为可勾选 normal 项的历史兼容写法，建议统一通过 checked 属性控制勾选状态）
   * @default "normal"
   */
  type?: 'normal' | 'separator' | 'checkbox' | 'submenu' | 'nowplaying' | 'rating' | 'slider' | 'segmented';
  /**
   * Whether the row can be clicked.
   * @zh 菜单项是否处于启用可交互状态
   * @default true
   */
  enabled?: boolean;
  /**
   * Whether the row is shown.
   * @zh 菜单项是否可见
   * @default true
   */
  visible?: boolean;
  /**
   * Checkmark state. Giving the key, `false` included, makes the row checkable: the `webview`
   * backend maps it to `menuitemcheckbox` and `getMenuItems` reports the key back. Omitted, the
   * row is not checkable.
   * @zh 菜单项勾选状态（传入该属性包括 false 将使菜单项转为可勾选模式，webview 后端映射为 menuitemcheckbox 并支持通过 getMenuItems 读取；缺省时表示不可勾选普通菜单项）
   */
  checked?: boolean;
  /**
   * Keep the WebView tray menu and its open submenus visible after each activation.
   * The action still runs each time. Defaults to `false`. Only valid on a `normal` leaf,
   * including one with `checked`. Any other placement fails the call with `INVALID_PARAMS`.
   * Native menus ignore this field.
   * @zh 自绘托盘菜单中设为 `true` 后，每次激活都执行原动作，菜单和已展开的子菜单保持打开。默认为 `false`。仅适用于 `normal` 叶子项，包括带 `checked` 的普通项。用于其他项时整次调用以 `INVALID_PARAMS` 失败。原生菜单忽略此字段
   */
  keepOpen?: boolean;
  /**
   * Reserved; neither backend draws it. Use `iconSvg` for a row icon.
   * @zh 保留字段（双后端均不绘制，图标定义请使用 iconSvg）
   */
  icon?: string;
  /**
   * Icon drawn before the label by the `webview` backend. When any row of a menu level has a
   * renderable icon, every `normal` and `submenu` row of that level reserves the icon column.
   * @zh 菜单项前置矢量图标（仅 webview 后端绘制；同一层级内只要有一项配置了图标，同级全部 normal 与 submenu 项均会自动对齐预留图标列宽度）
   */
  iconSvg?: TrayIconSvg;
  /**
   * Cover for a `nowplaying` row in a WebView menu. Accepts an image data URL, an HTTP or
   * HTTPS URL, or a Base64-encoded JPEG. Leave empty with `config.autoNowPlaying` enabled
   * to use the current track's front cover from the in-memory cache. A placeholder appears
   * while loading or if no cover is available.
   * @zh 自绘菜单中 `nowplaying` 行的封面。支持图片数据 URL、HTTP 或 HTTPS 链接、Base64 编码的 JPEG。启用 `config.autoNowPlaying` 且此项留空时，宿主只从内存缓存读取当前曲目的正面封面。加载期间或无图时显示占位
   */
  cover?: string;
  /**
   * First line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to
   * show the current track title. Falls back to `label` when no title is available.
   * @zh `nowplaying` 行的主标题。启用 `config.autoNowPlaying` 时，留空即可显示当前曲名。没有标题时显示 `label`
   */
  title?: string;
  /**
   * Second line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled
   * to show the current artist when available.
   * @zh `nowplaying` 行的副标题。启用 `config.autoNowPlaying` 时，留空即可显示当前曲目的艺术家。没有艺术家信息时隐藏副标题
   */
  subtitle?: string;
  /**
   * Current value: stars `0` to `max` for `rating`, a value within `min` to `max` for `slider`
   * (clamped), the selected index for `segmented`. Reported back only for those kinds.
   * @zh 控件当前数值（rating 支持 0 至 max 星；slider 支持 min 至 max 范围内的数值，超出范围自动夹取；segmented 为当前选中分段索引；仅在此三类控件上生效并回传）
   */
  value?: Int;
  /**
   * `slider` range minimum; swapped with `max` when larger.
   * @zh slider 滑块数值下限（若大于 max 将自动与 max 互换）
   */
  min?: Int;
  /**
   * `slider` range maximum, or the number of `rating` stars: `1` to `10`, `5` when omitted. A
   * star count outside that range fails the whole call.
   * @zh slider 滑块数值上限；用于 rating 时为星的个数（1 至 10，缺省为 5，超出范围时整次调用失败）
   */
  max?: Int;
  /**
   * `slider` step for the mouse wheel and the arrow keys; a twentieth of the range when omitted,
   * and the whole range when larger. The native backend offers the stops `min`, `min + step`, …
   * up to `max` when there are at most 21 of them, and five stops otherwise. Giving it on another
   * kind fails the whole call.
   * @zh slider 滑块的滚轮与方向键步长（缺省为量程的二十分之一，大于量程时按量程处理；原生后端在档位不超过 21 个时按 min、min + step … max 分档，否则分五档；用于其他类型时整次调用失败）
   * @minimum 1
   */
  step?: Int;
  /**
   * `slider` axis (`webview` only); horizontal when omitted. Vertical puts `min` at the bottom.
   * @zh slider 滑块布局方向（仅 webview 后端支持；缺省为水平方向，垂直方向时 min 位于底部）
   */
  orientation?: 'horizontal' | 'vertical';
  /**
   * `segmented` options, one row of mutually exclusive choices; `value` is the selected index.
   * Picking one reports `{ id, value }` and keeps the menu open.
   * @zh segmented 分段选项列表（单行互斥选择项，value 为当前选中项索引；点击分段上报 { id, value } 且菜单保持展开）
   */
  segments?: TraySegment[];
  /**
   * Child rows of a `submenu` row.
   * @zh submenu 子菜单包含的子菜单项列表
   */
  submenu?: TrayMenuItem[];
  /**
   * A playback command the plugin runs natively when the row is picked, so it keeps working
   * while the page is suspended. Such a row does not fire `tray:menuItemClicked`. Allowed on a
   * `normal` leaf only, and not together with `playbackOrder`; any other placement fails the
   * whole call.
   * @zh 声明由宿主原生直接执行的播放命令（支持在主页面挂起、最小化或锁屏状态下稳定响应；配置后点击该项不触发 tray:menuItemClicked；仅允许配置在 normal 叶子节点上，且不能与 playbackOrder 同时出现）
   */
  playbackAction?: 'play-pause' | 'previous' | 'next' | 'stop' | 'toggle-mute' | 'volume-up' | 'volume-down';
  /**
   * Select this playback order natively without firing `tray:menuItemClicked`. The active
   * order overrides `checked` when the menu opens. WebView menus keep the check marks in sync
   * while open. A third-party order leaves all built-in orders unchecked. Only valid on a
   * `normal` leaf. Any other placement fails the whole call.
   * @zh 选中时由宿主切换播放顺序，不触发 `tray:menuItemClicked`。菜单打开时，当前播放顺序决定勾选状态，覆盖 `checked`。自绘菜单在打开期间持续更新勾选状态。使用第三方播放顺序时，内置顺序均不勾选。仅适用于 `normal` 叶子项，用于其他项时整次调用失败
   */
  playbackOrder?: TrayPlaybackOrder;
  /**
   * Choose the state that determines the row's appearance in `states`. The host reads it
   * when the menu opens and updates WebView menus while open, even when the main page is
   * suspended. Allowed on `normal`, `checkbox` and `submenu` rows.
   * @zh 指定该行跟随的宿主状态，各状态的外观由 `states` 定义。宿主在菜单打开时读取状态，自绘菜单在打开期间持续更新，即使主页面已挂起。仅适用于 `normal`、`checkbox` 与 `submenu` 行
   */
  hostState?: 'playback' | 'mute' | 'playbackOrder';
  /**
   * Appearance per state of `hostState`: `playing`, `paused` and `stopped` for `playback`;
   * `muted` and `unmuted` for `mute`; the order names of `playbackOrder` for `playbackOrder`. A
   * state without an entry, or a third-party playback order, keeps the row's own `label` and
   * `iconSvg`. The `webview` backend also writes the current state name to the row's
   * `data-state` attribute and removes it for third-party orders. A key outside the state
   * set, or `states` without `hostState`, fails the whole call.
   * @zh 为 `hostState` 指定外观。`playback` 可取 `playing`、`paused`、`stopped`，`mute` 可取 `muted`、`unmuted`，`playbackOrder` 可取内置播放顺序名。缺少对应外观时沿用该行原有的 `label` 与 `iconSvg`。自绘菜单把当前状态名写入 `data-state`。使用第三方播放顺序时，顺序行恢复原有图文并移除该属性。键名无效或未指定 `hostState` 时整次调用失败
   */
  states?: Record<string, TrayStateLook>;
  /**
   * Bind a `slider` to playback volume. The host fills `value` when the menu opens and
   * keeps WebView sliders in sync except during a drag. Releasing the slider applies its
   * final position. Adjustments set the volume directly
   * without firing `tray:menuItemClicked`. Omit `min` and `max` or set them to `0` and `100`.
   * The slider is disabled while the output device controls the volume or `enabled` is `false`.
   * @zh 将 `slider` 绑定到播放音量。宿主在菜单打开时填入 `value`，自绘菜单在拖动期间暂停同步，松手时按最终位置设置音量。调节音量不触发 `tray:menuItemClicked`。量程固定为 0 至 100，`min` 与 `max` 须省略或与之相同。输出设备接管音量或 `enabled` 为 `false` 时禁用滑块
   */
  bind?: 'volume';
  /**
   * How a bound volume slider maps its position `p` (0 to 100) to decibels; position `0` is
   * always muted (−100 dB). `linear` (the default): 20·log10(p / 100), the scale of
   * `playback.setVolume`. `db`: p − 100. `perceptual`: 50·log10(0.0099·p + 0.01). Giving it
   * without `bind` fails the whole call.
   * @zh 已绑定音量的滑块位置 p（0 至 100）与分贝的换算方式（位置 0 始终为静音即 −100 dB；linear 为缺省值，即 20·log10(p / 100)，与 playback.setVolume 一致；db 为 p − 100；perceptual 为 50·log10(0.0099·p + 0.01)；未给 bind 时传入则整次调用失败）
   */
  volumeScale?: 'linear' | 'db' | 'perceptual';
}

/**
 * A playback order by name, in the order foobar2000 numbers its built-in orders from `0`; the
 * names of `playback.setPlaybackOrder`.
 * @zh 播放顺序名称（按 foobar2000 内置播放顺序从 0 起的编号排列，与 playback.setPlaybackOrder 的名称一致）
 */
type TrayPlaybackOrder =
  | 'default'
  | 'repeat-playlist'
  | 'repeat-track'
  | 'random'
  | 'shuffle-tracks'
  | 'shuffle-albums'
  | 'shuffle-folders';

/**
 * The appearance of a row in one host state.
 * @zh 某一宿主状态下菜单项的外观
 */
interface TrayStateLook {
  /**
   * Text shown instead of the row's `label`.
   * @zh 替代该行 label 的显示文本
   */
  label?: string;
  /**
   * Icon drawn instead of the row's `iconSvg` (`webview` only).
   * @zh 替代该行 iconSvg 的图标（仅 webview 后端绘制）
   */
  iconSvg?: TrayIconSvg;
}

/**
 * Menu-wide options. Every key is optional and only the keys given change the stored
 * configuration.
 * @zh 托盘菜单全局配置选项（所有键均为可选，仅传入的键会更新存储配置）
 */
interface TrayMenuConfig {
  /**
   * Inject the built-in previous, play/pause, next and stop rows into the `playback` zone.
   * @zh 是否在 playback 分区自动注入上一首、播放/暂停、下一首与停止等原生播放控制项（缺省为 true）
   */
  showPlaybackControls?: boolean;
  /**
   * Inject the native show-main-window and exit rows into the `bottom` zone; both keep
   * working while the page is suspended.
   * @zh 是否在 bottom 分区自动注入显示主窗口与退出等原生系统控制项（支持在页面深度挂起状态下可靠响应；缺省为 true）
   */
  showSystemItems?: boolean;
  /**
   * The zone `setContextMenu` writes its rows into.
   * @zh setContextMenu 默认写入的目标菜单分区（缺省为 top）
   */
  customPosition?: TrayMenuPosition;
  /**
   * Menu backend: the Win32 menu, or the self-drawn WebView2 overlay that renders the rich
   * row kinds and the styling options below.
   * @zh 菜单渲染后端（native 为 Win32 原生菜单；webview 为基于 WebView2 的自绘现代浮层，支持富控件与自定义 CSS 样式；缺省为 native）
   */
  render?: 'native' | 'webview';
  /**
   * Fill empty `title`, `subtitle` and `cover` fields on `nowplaying` rows from the current track.
   * WebView menus keep these fields in sync while open and clear them when playback stops.
   * Nonempty values stay fixed. Native menus fill only the text when they open. Off by default.
   * @zh 按当前曲目填充 `nowplaying` 行留空的 `title`、`subtitle` 和 `cover`。自绘菜单在打开期间持续更新这些字段，停止播放时清空。已填写的非空值保持不变。原生菜单仅在打开时填充文字。初始关闭
   */
  autoNowPlaying?: boolean;
  /**
   * Longest edge in physical pixels for covers supplied by `autoNowPlaying` in the WebView
   * menu. Initially 64. Omit to keep the current size. Smaller images are never enlarged.
   * @zh 自绘托盘菜单中 `autoNowPlaying` 自动填充的封面最长边，单位为物理像素，初值 64。省略时保留当前设置，小图不放大
   * @minimum 1
   * @maximum 256
   */
  nowPlayingCoverSize?: Int;
  /**
   * Preferred side for all `webview` submenus. Each submenu opens on the other side if it
   * does not fit. Initially `auto` lets the host choose. Omit to keep the current setting.
   * Native menus ignore this option.
   * @zh 自绘托盘菜单各级子菜单共用的优先展开方向。首选侧空间不足时改向另一侧展开。初值 `auto` 由宿主决定方向，省略时保留当前设置。原生菜单忽略此项
   */
  submenuSide?: 'auto' | 'left' | 'right';
  /**
   * Stylesheet injected into the `webview` menu on every opening, on top of the built-in
   * styles; target the menu's stable class names (`.fb-menu`, `.fb-item`, `.fb-sep`, ...).
   * @zh 注入 webview 自绘菜单的自定义 CSS 样式代码（叠加在内置样式之上，可通过 .fb-menu、.fb-item、.fb-sep 等稳定类名定制视觉样式）
   */
  css?: string;
  /**
   * `true` disables the built-in styles so only `css` and the protected structural layer
   * apply (`webview` only).
   * @zh 是否完全停用内置 CSS 样式（仅保留受保护的 DOM 结构层与用户自定义 css 规则；仅 webview 后端生效；缺省为 false）
   */
  cssReplace?: boolean;
  /**
   * DWM backdrop of the `webview` menu, the same vocabulary as the windows. It snaps in and out
   * with the window and cannot fade with CSS.
   * @zh webview 自绘菜单的 Windows DWM 材质背景效果（acrylic 亚克力、mica、mica-alt 或 none；材质紧贴窗口即时切换，不支持 CSS 透明度渐变过渡；缺省为 acrylic）
   */
  backdrop?: 'acrylic' | 'mica' | 'mica-alt' | 'none';
  /**
   * Dark tint for the backdrop (`webview` only); `false` follows a light theme.
   * @zh DWM 背景材质是否强制启用深色调（仅 webview 后端生效；设为 false 时跟随浅色视觉风格；缺省为 true）
   */
  backdropDarkMode?: boolean;
  /**
   * Milliseconds the `webview` menu plays its exit transition (`#menu.out`) before hiding on a
   * user close; clamped to `0` to `1000`, `0` hides at once.
   * @zh webview 自绘菜单在用户主动关闭时的退场过渡动画时长（单位毫秒，取值范围 0 至 1000；传入 0 表示立即关闭窗口；可配合 #menu.out CSS 选择器定制动画；缺省为 0）
   */
  closeAnimationMs?: Int;
  /**
   * DOM layout of the `webview` menu: `flat` keeps rows as direct children of the root,
   * `zones` wraps each non-empty zone in `.fb-zone[data-zone]`.
   * @zh webview 自绘菜单的 DOM 容器布局模式（flat 表示所有菜单项平铺于根容器下；zones 表示将非空分区分别包裹于 .fb-zone[data-zone] 容器内；缺省为 flat）
   */
  layoutMode?: 'flat' | 'zones';
}

interface SetContextMenuParams {
  /**
   * The rows of the zone.
   * @zh 写入目标分区的自定义菜单项列表
   */
  items: TrayMenuItem[];
  /**
   * Menu-wide options to change.
   * @zh 待更新的托盘菜单全局配置选项
   */
  config?: TrayMenuConfig;
}

interface SetMenuZonesParams {
  /**
   * Rows of the `top` zone; omitted clears the zone.
   * @zh top 分区菜单项列表（省略时清空该分区）
   */
  top?: TrayMenuItem[];
  /**
   * Rows of the `playback` zone; omitted clears the zone. The rows `config.showPlaybackControls`
   * injects are not stored in the zone, so clearing it leaves them in place.
   * @zh playback 分区菜单项列表（省略时清空该分区；showPlaybackControls 注入的原生项独立维护，不受此清空影响）
   */
  playback?: TrayMenuItem[];
  /**
   * Rows of the `bottom` zone; omitted clears the zone. The rows `config.showSystemItems`
   * injects are not stored in the zone, so clearing it leaves them in place.
   * @zh bottom 分区菜单项列表（省略时清空该分区；showSystemItems 注入的原生项独立维护，不受此清空影响）
   */
  bottom?: TrayMenuItem[];
  /**
   * Menu-wide options to change. `customPosition` is stored for later `setContextMenu` calls
   * and does not affect this one.
   * @zh 待更新的托盘菜单全局配置选项（传入的 customPosition 将保存供后续 setContextMenu 调用使用）
   */
  config?: TrayMenuConfig;
}

interface AppendMenuItemsParams {
  /**
   * Rows to append.
   * @zh 待追加的菜单项列表
   */
  items: TrayMenuItem[];
  /**
   * Zone to append to.
   * @zh 目标追加分区
   * @default "top"
   */
  position?: TrayMenuPosition;
}

interface RemoveMenuItemsParams {
  /**
   * Ids of the rows to remove.
   * @zh 待移除菜单项的标识符 id 列表
   */
  ids: string[];
}

interface RemoveMenuItemsResult {
  /**
   * Number of rows removed; less than the number of ids when some did not exist.
   * @zh 实际成功移除的菜单项总数（若部分 id 未匹配则小于传入 id 数量）
   */
  removed: Int;
}

interface ClearMenuItemsParams {
  /**
   * Zone to clear; every zone when omitted.
   * @zh 待清空的目标菜单分区（省略时清空全部三个分区）
   */
  position?: TrayMenuPosition;
}

interface GetMenuItemsResult {
  /**
   * The stored user rows.
   * @zh 当前存储的全部自定义菜单项列表（按 top、playback、bottom 分区顺序平铺展示）
   */
  items: TrayMenuItem[];
}

interface SetMenuItemStateParams {
  /**
   * Id of the row.
   * @zh 待修改菜单项的唯一标识符 id
   * @minLength 1
   */
  id: string;
  /**
   * New checkmark state.
   * @zh 新的勾选状态（传入布尔值时自动确保菜单项支持勾选交互）
   */
  checked?: boolean;
  /**
   * New enabled state.
   * @zh 新的启用状态
   */
  enabled?: boolean;
}

interface SetMenuItemStateResult {
  /**
   * Whether a row with the id existed; `true` on success.
   * @zh 是否成功定位并更新了指定 id 的菜单项
   */
  found: boolean;
}

interface SetClickActionParams {
  /**
   * The action of the gesture. Every gesture accepts `toggleMainWindow`, `showMainWindow` and
   * the playback actions. `click` also accepts `event`; `doubleClick` accepts `event` and
   * `followClick`, its default, which runs the click action once (or sends
   * `tray:doubleClick` while the click action is `event`); `middleClick` accepts `none`, its
   * default. Any other combination fails with `INVALID_PARAMS`. While `doubleClick` is set to
   * an action other than `followClick`, a native `click` action waits the system double-click
   * interval so that a double click can replace it. Otherwise it runs at once.
   * @zh 手势对应的动作（三种手势都接受 toggleMainWindow、showMainWindow 与播放动作；click 另接受 event；doubleClick 另接受 event 与缺省值 followClick，后者执行一次单击动作，单击为 event 时则派发 tray:doubleClick；middleClick 另接受缺省值 none；其他组合以 INVALID_PARAMS 失败；双击设为 followClick 以外的动作时，单击的原生动作要等系统双击间隔过后才执行，以便双击取代它，否则立即执行）
   */
  action:
    | 'event'
    | 'followClick'
    | 'none'
    | 'toggleMainWindow'
    | 'showMainWindow'
    | 'play-pause'
    | 'previous'
    | 'next'
    | 'stop'
    | 'toggle-mute'
    | 'volume-up'
    | 'volume-down';
  /**
   * The icon gesture: the left click, the left double click or the middle click.
   * @zh 图标手势（左键单击、左键双击或中键单击）
   * @default "click"
   */
  gesture?: 'click' | 'doubleClick' | 'middleClick';
}

interface SetMinimizeToTrayParams {
  /**
   * `true` hides to the tray.
   * @zh 是否启用最小化时隐藏至系统托盘
   */
  enabled: boolean;
}

interface SetCloseToTrayParams {
  /**
   * `true` hides to the tray.
   * @zh 是否启用关闭窗口时隐藏至系统托盘
   */
  enabled: boolean;
}

interface IsVisibleResult {
  /**
   * Whether the icon exists.
   * @zh 托盘图标当前是否存在且处于显示状态
   */
  visible: boolean;
}
