import type { Int } from './common.js';

export interface Api {
  /**
   * Ask the user to enter a credential in a host dialog, and save it for this page. The dialog
   * names the template or page, shows `label` and one input for each entry of `fields`, and tells
   * the user that this page can read what they enter. The call answers when the user saves or
   * cancels. Saving replaces a credential with the same name. Fails with `RESOURCE_LIMIT` when 64
   * credentials are already saved for this page and none has this name, with `INVALID_PARAMS` when
   * a parameter is too long or a field name repeats, with `PERMISSION_DENIED` for built-in pages,
   * pages in the component folder and pages that left the address the host loaded, and with
   * `OPERATION_FAILED` while another credential dialog is open.
   * @zh 请用户在宿主对话框中录入一条凭据，并为本页面保存（对话框写明模板或页面，显示 label 与 fields 中每一项的输入框，并告知用户本页面能读取所填内容；用户保存或取消后返回；保存会替换同名凭据；本页面已保存 64 条凭据且没有同名的，以 RESOURCE_LIMIT 失败；参数过长或字段名重复时以 INVALID_PARAMS 失败；内置页面、组件目录中的页面以及离开了宿主加载地址的页面以 PERMISSION_DENIED 失败；已有凭据对话框打开时以 OPERATION_FAILED 失败）
   * @effect destructive
   */
  create(params: CreateParams): CreateResult;

  /**
   * Save a credential for this page without prompting the user. Saving replaces any credential
   * with the same name and refreshes `updatedAt` even if the values are unchanged.
   * Fails with `RESOURCE_LIMIT` when 64 credentials are already saved for this page and none has
   * this name, and with `INVALID_PARAMS` when a parameter exceeds its size limit. The same page
   * restrictions as for `credential.create` apply and violations fail with `PERMISSION_DENIED`.
   * @zh 不弹出对话框，直接为当前页面保存凭据。保存会替换同名凭据，即使内容相同也会更新 `updatedAt`。本页面已保存 64 条凭据且没有同名的，以 `RESOURCE_LIMIT` 失败；参数超出大小限制时以 `INVALID_PARAMS` 失败。页面访问限制与 `credential.create` 相同，不满足条件时以 `PERMISSION_DENIED` 失败
   * @effect destructive
   */
  store(params: StoreParams): void;

  /**
   * Read a credential saved for this page. A credential that is not there is not an error:
   * `found` is `false`. A credential that cannot be decrypted, for example after a portable
   * installation moved to another computer or Windows user, reads as not found. Fails with
   * `PERMISSION_DENIED` like `credential.create`.
   * @zh 读取为本页面保存的凭据（不存在时不报错，found 为 false；无法解密的凭据也按不存在处理，例如便携版换了电脑或 Windows 用户之后；PERMISSION_DENIED 的情形同 credential.create）
   * @effect read
   */
  get(params: GetParams): GetResult;

  /**
   * List the credentials saved for this page, without their values. Fails with
   * `PERMISSION_DENIED` like `credential.create`.
   * @zh 列出为本页面保存的凭据，不含字段值（PERMISSION_DENIED 的情形同 credential.create）
   * @effect read
   */
  list(): ListResult;

  /**
   * Delete a credential saved for this page. Deleting a credential that is not there succeeds.
   * Fails with `PERMISSION_DENIED` like `credential.create`.
   * @zh 删除为本页面保存的凭据（删除不存在的凭据同样成功；PERMISSION_DENIED 的情形同 credential.create）
   * @effect destructive
   * @idempotent
   */
  remove(params: RemoveParams): void;
}

/** One input in the dialog of `credential.create`. */
interface CredentialField {
  /**
   * Field name under which `credential.get` returns the value; at most 64 characters, unique
   * within the call.
   * @zh credential.get 返回该值时使用的字段名（最多 64 个字符，同一次调用中不能重复）
   * @minLength 1
   */
  key: string;
  /**
   * Label shown next to the input; at most 64 characters.
   * @zh 输入框旁显示的标签（最多 64 个字符）
   * @minLength 1
   */
  label: string;
  /**
   * Whether the input hides what the user types, as for an API key or a password.
   * @zh 输入框是否遮蔽所输入的内容，适用于 API 密钥与密码
   * @default false
   */
  masked?: boolean;
}

/** A credential saved for the page, without its values. */
interface CredentialEntry {
  /**
   * Name of the credential.
   * @zh 凭据名
   */
  name: string;
  /**
   * When the credential was last saved, in milliseconds since the Unix epoch.
   * @zh 最后一次保存的时间（自 Unix 纪元起的毫秒数）
   */
  updatedAt: Int;
}

// ---- create ----

interface CreateParams {
  /**
   * Name to save the credential under; at most 64 characters. Each template, development server
   * and URL page holds at most 64 credentials.
   * @zh 保存凭据所用的名字（最多 64 个字符；每个模板、开发服务器与 URL 页面最多保存 64 条凭据）
   * @minLength 1
   */
  name: string;
  /**
   * What the credential is for, shown in the dialog's title line, such as `DeepSeek API key`; at
   * most 64 characters.
   * @zh 凭据的用途，显示在对话框的主提示中，例如“DeepSeek API 密钥”（最多 64 个字符）
   * @minLength 1
   */
  label: string;
  /**
   * Input fields in display order.
   * @zh 按显示顺序排列的输入框
   * @minItems 1
   * @maxItems 16
   */
  fields: CredentialField[];
}

interface CreateResult {
  /**
   * Whether the user saved the credential; `false` when they cancelled.
   * @zh 用户是否保存了凭据（取消时为 false）
   */
  saved: boolean;
}

// ---- store ----

interface StoreParams {
  /**
   * Name to save the credential under, as for `credential.create`.
   * @zh 保存凭据所用的名字，规则同 credential.create
   * @minLength 1
   */
  name: string;
  /**
   * Field names and values: 1 to 16 fields, names of at most 64 characters, and values of at most
   * 8 KiB in UTF-8.
   * @zh 字段名到字段值的映射（1 到 16 个字段；字段名最多 64 个字符；字段值按 UTF-8 编码最多 8 KiB）
   */
  fields: Record<string, string>;
}

// ---- get ----

interface GetParams {
  /**
   * Name of the credential.
   * @zh 凭据名
   * @minLength 1
   */
  name: string;
}

interface GetResult {
  /**
   * Whether the credential is saved and could be decrypted.
   * @zh 凭据是否已保存且能够解密
   */
  found: boolean;
  /**
   * Field names and values. Absent when `found` is `false`.
   * @zh 字段名到字段值的映射（found 为 false 时应答里没有此字段）
   */
  fields?: Record<string, string>;
  /**
   * When the credential was last saved, in milliseconds since the Unix epoch. Absent when `found`
   * is `false`.
   * @zh 最后一次保存的时间，自 Unix 纪元起的毫秒数（found 为 false 时应答里没有此字段）
   */
  updatedAt?: Int;
}

// ---- list ----

interface ListResult {
  /**
   * The saved credentials, ordered by name.
   * @zh 已保存的凭据，按名字排序
   */
  credentials: CredentialEntry[];
}

// ---- remove ----

interface RemoveParams {
  /**
   * Name of the credential.
   * @zh 凭据名
   * @minLength 1
   */
  name: string;
}
