# Credential 凭据 API

需要 2.4.0 或更高版本的组件。

为主题保存 API 密钥、访问令牌、用户名与密码。一条凭据由若干具名字段组成，例如 `apiKey`，或 `username` 与 `password`。

- **谁能读取**：每个模板、开发服务器与 URL 页面各有一份凭据。页面能读取为它保存的凭据，读不到其他模板或页面的凭据。在开发服务器下保存的凭据，主题安装为模板之后看不到。
- **存储**：字段值用当前 Windows 用户的 DPAPI 加密后存进 foobar2000 的配置，与 `config.*` 的存储分开。导出与 `config.getAll` 都不包含凭据。便携版换了电脑或 Windows 用户之后无法解密，`credential.get` 按不存在处理。
- **模板**：在首选项中重命名或删除模板时，它的凭据一并删除，之后装进同名目录的主题读不到。模板改名，或用另一个目录名重装之后，要重新向用户索取凭据。
- **管理**：首选项 > 显示 > WebView2 UI 按模板或页面列出已保存的凭据，不显示字段值，可以删除。
- **宿主不防护的情况**：页面可以把自己的凭据发往任何地方，注入页面的脚本同样可以。不要把凭据写进日志，也不要拼进交给大模型的提示词。开启 CDP 远程调试时，本机任何程序都能在任意页面中执行脚本并读取它的凭据。SDK 的 Mock 模式会在控制台打印每次调用的参数，其中包括凭据的值。
- **不能使用的页面**：内置页面、组件目录中的页面以及离开了宿主加载地址的页面不能使用本命名空间，所有方法都以 `PERMISSION_DENIED` 失败。

优先使用服务签发、可以撤销的令牌，少保存密码。发送凭据时，用 `credential.get` 读出后放进请求，例如作为官方 SDK 的 `apiKey`，并让该 SDK 使用 `fb.http.fetch`。服务器要求 Basic、Digest、NTLM 或 Negotiate 认证时，例如 WebDAV 服务器，把用户名与密码作为 [`http.fetch`](./http.md#http-fetch) 的 `username` 与 `password` 传入。

## credential

### credential.create

<!-- api-schema:begin credential.create -->
请用户在宿主对话框中录入一条凭据，并为本页面保存（对话框写明模板或页面，显示 label 与 fields 中每一项的输入框，并告知用户本页面能读取所填内容；用户保存或取消后返回；保存会替换同名凭据；本页面已保存 64 条凭据且没有同名的，以 RESOURCE_LIMIT 失败；参数过长或字段名重复时以 INVALID_PARAMS 失败；内置页面、组件目录中的页面以及离开了宿主加载地址的页面以 PERMISSION_DENIED 失败；已有凭据对话框打开时以 OPERATION_FAILED 失败）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 保存凭据所用的名字（最多 64 个字符；每个模板、开发服务器与 URL 页面最多保存 64 条凭据）。不能为空。 |
| `label` | `string` | 是 | 凭据的用途，显示在对话框的主提示中，例如“DeepSeek API 密钥”（最多 64 个字符）。不能为空。 |
| `fields` | `CredentialField[]` | 是 | 按显示顺序排列的输入框。不能为空。最多 16 项。 |
| `fields[].key` | `string` | 是 | credential.get 返回该值时使用的字段名（最多 64 个字符，同一次调用中不能重复）。不能为空。 |
| `fields[].label` | `string` | 是 | 输入框旁显示的标签（最多 64 个字符）。不能为空。 |
| `fields[].masked` | `boolean` | 否 | 输入框是否遮蔽所输入的内容，适用于 API 密钥与密码。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `saved` | `boolean` | 用户是否保存了凭据（取消时为 false） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('credential.create', {
    name: 'deepseek',
    label: 'DeepSeek API 密钥',
    fields: [{ key: 'apiKey', label: 'API 密钥', masked: true }],
});
const saved = res.success && res.saved;
```

### credential.store

<!-- api-schema:begin credential.store -->
不弹出对话框，直接为当前页面保存凭据。保存会替换同名凭据，即使内容相同也会更新 `updatedAt`。本页面已保存 64 条凭据且没有同名的，以 `RESOURCE_LIMIT` 失败；参数超出大小限制时以 `INVALID_PARAMS` 失败。页面访问限制与 `credential.create` 相同，不满足条件时以 `PERMISSION_DENIED` 失败

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 保存凭据所用的名字，规则同 credential.create。不能为空。 |
| `fields` | `Record<string, string>` | 是 | 字段名到字段值的映射（1 到 16 个字段；字段名最多 64 个字符；字段值按 UTF-8 编码最多 8 KiB） |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const accessToken = '登录接口返回的令牌';
await fb2k.invoke('credential.store', {
    name: 'jellyfin',
    fields: { server: 'https://media.example.com', token: accessToken },
});
```

### credential.get

<!-- api-schema:begin credential.get -->
读取为本页面保存的凭据（不存在时不报错，found 为 false；无法解密的凭据也按不存在处理，例如便携版换了电脑或 Windows 用户之后；PERMISSION_DENIED 的情形同 credential.create）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 凭据名。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `found` | `boolean` | 凭据是否已保存且能够解密 |
| `fields` | `Record<string, string>` | 字段名到字段值的映射（found 为 false 时应答里没有此字段） |
| `updatedAt` | `integer` | 最后一次保存的时间，自 Unix 纪元起的毫秒数（found 为 false 时应答里没有此字段） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('credential.get', { name: 'deepseek' });
if (res.success && !res.found) {
    // 用 credential.create 向用户索取
}
```

### credential.list

<!-- api-schema:begin credential.list -->
列出为本页面保存的凭据，不含字段值（PERMISSION_DENIED 的情形同 credential.create）

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `credentials` | `CredentialEntry[]` | 已保存的凭据，按名字排序 |
| `credentials[].name` | `string` | 凭据名 |
| `credentials[].updatedAt` | `integer` | 最后一次保存的时间（自 Unix 纪元起的毫秒数） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### credential.remove

<!-- api-schema:begin credential.remove -->
删除为本页面保存的凭据（删除不存在的凭据同样成功；PERMISSION_DENIED 的情形同 credential.create）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 是 | 凭据名。不能为空。 |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->
