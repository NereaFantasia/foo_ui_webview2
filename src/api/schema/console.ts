import type { Int, Json } from './common.js';

export interface Api {
  /**
   * Write a line to the foobar2000 console, prefixed with `[WebView]`.
   * @zh 向 foobar2000 系统控制台输出普通日志信息（前缀为 [WebView]）
   */
  log(params: MessageParams): void;

  /**
   * Write a warning line to the foobar2000 console, prefixed with `[WebView][WARN]`.
   * @zh 向 foobar2000 系统控制台输出警告日志信息（前缀为 [WebView][WARN]）
   */
  warn(params: MessageParams): void;

  /**
   * Write an error line to the foobar2000 console, prefixed with `[WebView][ERROR]`.
   * @zh 向 foobar2000 系统控制台输出错误日志信息（前缀为 [WebView][ERROR]）
   */
  error(params: MessageParams): void;

  /**
   * Read up to 1000 recent lines from the foobar2000 console, oldest first.
   * The first read enables `console:lines` for all windows.
   * @zh 从旧到新读取 foobar2000 控制台最近的 1000 行。首次读取后，所有窗口都能收到 `console:lines` 事件
   */
  read(params: ReadParams): ReadResult;
}

export interface Events {
  /**
   * After the first `console.read`, the host collects new lines for 100 ms and sends them in order.
   * A suspended page receives queued events in order when it resumes.
   * @zh 首次调用 `console.read` 后，宿主收集 100 毫秒内写入的新行，按写入顺序分批发送。页面从挂起状态恢复后会依次收到积压的事件
   * @delivery broadcast
   */
  lines: LinesPayload;
}

interface ConsoleLine {
  /**
   * Sequence number starting at 1 for each foobar2000 session. Clearing the console does not reset it.
   * @zh 序号从 1 开始，清空控制台后继续递增，重启 foobar2000 后重新编号
   */
  seq: Int;
  /**
   * Write time in Unix milliseconds. Omitted if the console time cannot be converted.
   * @zh 写入时刻，单位为 Unix 毫秒。无法换算控制台时间时省略
   */
  timestamp?: Int;
  /**
   * Console text without the timestamp.
   * @zh 控制台原文，不含时间戳
   */
  text: string;
}

interface ReadParams {
  /**
   * Return only lines with a higher sequence number. Omit this field or pass a value above
   * `lastSeq` to start at the oldest retained line.
   * @zh 仅读取序号大于此值的行。省略此字段或传入大于 `lastSeq` 的值时，从最早保留的行开始读取
   * @minimum 0
   */
  after?: Int;
}

interface ReadResult {
  /**
   * Retained lines in sequence order. A first sequence number above `after + 1` indicates
   * that earlier lines were cleared or evicted.
   * @zh 按序号排列的控制台记录。首行序号大于 `after + 1` 表示中间的行已被清空或淘汰
   */
  lines: ConsoleLine[];
  /**
   * Last sequence number assigned in this session, or 0 before the first line.
   * @zh 本次运行中最后分配的序号，尚未写入任何行时为 0
   */
  lastSeq: Int;
}

interface LinesPayload {
  /**
   * Up to 200 new lines in the same format as `console.read`.
   * @zh 每批最多 200 行，格式与 `console.read` 一致
   */
  lines: ConsoleLine[];
}

// Give `message`, or `args` for several values. A call that yields no text fails with
// INVALID_PARAMS ("message is required").
interface MessageParams {
  /**
   * What to write. A string is written as it is; any other JSON value as its JSON text. Takes
   * precedence over `args`.
   * @zh 待输出的控制台正文内容（字符串原样输出，其余类型序列化为 JSON 文本；与 args 同时提供时优先采用）
   */
  message?: Json;
  /**
   * Values to write, separated by spaces: strings as they are, other values as their JSON text.
   * Used only when `message` is absent.
   * @zh 待输出的参数值列表（以空格连接输出；字符串原样输出，其余类型序列化为 JSON 文本；仅在缺省 message 时使用）
   */
  args?: Json[];
}
