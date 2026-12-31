import type { Int } from './common.js';

export interface Api {
  /**
   * Read the saved component preferences shared by all windows and panels. Temporary overrides are excluded.
   * @zh 读取所有窗口和面板共用的组件首选项。结果只含保存值，不含临时设置
   * @effect read
   */
  get(): GetResult;

  /**
   * Save only the supplied preferences. The host validates the entire request before writing and skips unchanged values.
   * @zh 只保存传入的设置。宿主在写入前校验整批参数，跳过与保存值相同的项
   * @effect write
   * @idempotent
   */
  set(params: SetParams): SetResult;
}

export interface Events {
  /**
   * All windows and panels, including the caller, receive one event when `prefs.set` or Apply in Preferences changes saved values.
   * @zh `prefs.set` 或首选项页的“应用”更改保存值时，所有窗口和面板各收到一次通知，发起调用的页面也会收到
   * @delivery broadcast
   */
  changed: ChangedPayload;
}

/**
 * Apply the default backdrop immediately to windows that inherit it. Available effects depend on Windows.
 * @zh 立即更新沿用默认背景的窗口。可用效果取决于 Windows 版本
 */
type Backdrop = 'none' | 'mica' | 'mica-alt' | 'acrylic' | 'tabbed';

/**
 * Use this language in new component dialogs. `auto` follows the Windows display language. Restart to update cached labels.
 * @zh 新打开的组件对话框使用此语言。`auto` 跟随 Windows 显示语言。已缓存的名称在重启后更新
 */
type Language = 'auto' | 'en' | 'zh';

/**
 * Save and restore the main window position and size. Applies immediately.
 * @zh 记住主窗口的位置和大小，供下次打开时恢复。立即生效
 */
type RememberPosition = boolean;

/**
 * Keep WebView2 running when another user interface is active. Takes effect after a restart.
 * @zh 使用其他用户界面时仍运行 WebView2。重启后生效
 */
type BackgroundMode = boolean;

/**
 * In background mode, restore the previous window visibility at the next startup. This setting alone requires no restart prompt.
 * @zh 启用后台模式时，下次启动恢复后台窗口上次的显示或隐藏状态。单独修改此项不提示重启
 */
type RestoreVisibility = boolean;

/**
 * Hide the main window in the tray on minimize. Applies immediately if the theme has created a tray icon.
 * @zh 最小化时将主窗口隐藏到托盘。主题已创建托盘图标时立即生效
 */
type MinimizeToTray = boolean;

/**
 * Hide the main window in the tray on close. Applies immediately if the theme has created a tray icon.
 * @zh 关闭时将主窗口隐藏到托盘。主题已创建托盘图标时立即生效
 */
type CloseToTray = boolean;

/**
 * Show the built-in playback controls on the taskbar thumbnail after a restart. Custom theme buttons are unaffected.
 * @zh 重启后在任务栏缩略图上显示内置播放按钮。主题自定义的按钮不受影响
 */
type TaskbarButtons = boolean;

/**
 * Show playback progress on the taskbar immediately when the track length is known.
 * @zh 曲目时长已知时，在任务栏按钮上显示播放进度。立即生效
 */
type TaskbarProgress = boolean;

/**
 * Forward Ctrl combinations to matching foobar2000 shortcuts from the next keypress while the page has focus.
 * @zh 页面有焦点时，将 Ctrl 组合键转发给匹配的 foobar2000 快捷键。从下次按键起生效
 */
type RelayCtrl = boolean;

/**
 * Forward Alt combinations to matching foobar2000 shortcuts from the next keypress while the page has focus.
 * @zh 页面有焦点时，将 Alt 组合键转发给匹配的 foobar2000 快捷键。从下次按键起生效
 */
type RelayAlt = boolean;

/**
 * Forward Windows key combinations to matching foobar2000 shortcuts from the next keypress while the page has focus.
 * @zh 页面有焦点时，将 Win 组合键转发给匹配的 foobar2000 快捷键。从下次按键起生效
 */
type RelayWin = boolean;

/**
 * Forward F1–F24 and their combinations to foobar2000 from the next keypress while the page has focus. Reserved keys stay with the component.
 * @zh 页面有焦点时，将 F1 至 F24 及其组合键转发给 foobar2000，组件保留的按键除外。从下次按键起生效
 */
type RelayFKeys = boolean;

/**
 * Forward media keys to foobar2000 from the next keypress while the page has focus. Windows may also deliver the same command.
 * @zh 页面有焦点时，将媒体键转发给 foobar2000。从下次按键起生效。Windows 也可能发送同一命令，导致重复执行
 */
type RelayMedia = boolean;

/**
 * Forward other keys such as Space and the arrow keys to foobar2000 from the next keypress, outside text fields.
 * @zh 在文本框外，将空格、方向键等其他按键转发给 foobar2000。从下次按键起生效
 */
type RelayBare = boolean;

/**
 * Prepare the WebView2 environment at startup to shorten the wait for the first page. Takes effect after a restart.
 * @zh 启动时预先创建 WebView2 环境，缩短首次打开页面的等待时间。重启后生效
 */
type Preheat = boolean;

/**
 * Suspend scripts while the main window is hidden unless a keep-alive policy applies. Checked when the window is next hidden or restored.
 * @zh 主窗口隐藏时暂停页面脚本，保活期间除外。下次隐藏或恢复窗口时读取
 */
type DeepSuspend = boolean;

/**
 * Set the default content zoom from 50% to 200% in steps of 25 percentage points. Applies immediately except in WebViews where the theme set the zoom.
 * @zh 默认内容缩放比例为 50% 至 200%，每档相差 25 个百分点。立即生效，主题已单独设置缩放的 WebView 除外
 */
type ZoomPercent = Int;

/**
 * All keys that still differ from their startup values and require a restart. Restoring a startup value removes its key.
 * @zh 所有与启动值不同且需要重启的键。改回启动值后移除对应的键
 */
type RestartRequired = string[];

interface PrefsValues {
  backdrop: Backdrop;
  language: Language;
  rememberPosition: RememberPosition;
  backgroundMode: BackgroundMode;
  restoreVisibility: RestoreVisibility;
  minimizeToTray: MinimizeToTray;
  closeToTray: CloseToTray;
  taskbarButtons: TaskbarButtons;
  taskbarProgress: TaskbarProgress;
  relayCtrl: RelayCtrl;
  relayAlt: RelayAlt;
  relayWin: RelayWin;
  relayFKeys: RelayFKeys;
  relayMedia: RelayMedia;
  relayBare: RelayBare;
  preheat: Preheat;
  deepSuspend: DeepSuspend;
  zoomPercent: ZoomPercent;
}

interface GetResult {
  /**
   * Current saved values, including changes pending a restart.
   * @zh 当前保存值，包含等待重启生效的改动
   */
  values: PrefsValues;
  restartRequired: RestartRequired;
}

interface SetParams {
  backdrop?: Backdrop;
  language?: Language;
  rememberPosition?: RememberPosition;
  backgroundMode?: BackgroundMode;
  restoreVisibility?: RestoreVisibility;
  minimizeToTray?: MinimizeToTray;
  closeToTray?: CloseToTray;
  taskbarButtons?: TaskbarButtons;
  taskbarProgress?: TaskbarProgress;
  relayCtrl?: RelayCtrl;
  relayAlt?: RelayAlt;
  relayWin?: RelayWin;
  relayFKeys?: RelayFKeys;
  relayMedia?: RelayMedia;
  relayBare?: RelayBare;
  preheat?: Preheat;
  deepSuspend?: DeepSuspend;
  /**
   * @minimum 50
   * @maximum 200
   */
  zoomPercent?: ZoomPercent;
}

interface SetResult {
  /**
   * Keys changed by this call. An empty list means nothing was written.
   * @zh 本次调用实际更改的键。空数组表示没有写入任何设置
   */
  changed: string[];
  restartRequired: RestartRequired;
}

interface ChangedPayload {
  /**
   * Only the keys that changed, with their new saved values.
   * @zh 只含发生变化的键及其新保存值
   */
  changes: Partial<PrefsValues>;
  restartRequired: RestartRequired;
}
