# fb.credential 凭据

需要 2.4.0 或更高版本的组件和 [SDK](../how-to/load-sdk.md)。

`fb.credential` 为页面保存 API 密钥、访问令牌、用户名与密码。凭据按当前 Windows 用户加密存放。模板按名称隔离，开发服务器和 URL 页面按来源（协议、主机和端口）共享。每个作用域最多保存 64 条凭据。宿主防护什么、不防护什么，见 [Credential API](../api/credential.md)。

页面可以把自己的凭据发往任何地方。不要把凭据写进日志，也不要拼进交给大模型的提示词。没有宿主时，这些 SDK 调用返回 `NOT_SUPPORTED`。

## create(options)

签名：`fb.credential.create(options: CredentialCreateParams): Promise<CredentialCreateResponse>`

请用户在宿主对话框中录入一条凭据。对话框写明模板或页面，并告知用户页面能读取所填内容。用户保存或取消后兑现 `{ saved }`。保存会替换同名凭据。

在主题项目中运行 `npm install openai`。下例在首次使用时请用户输入 DeepSeek API 密钥。只有在用户信任的主题中才应使用自己的密钥。

```javascript @ts-nocheck
import OpenAI from 'openai';
import fb from 'foo-webview-sdk';

let res = fb.unwrap(await fb.credential.get('deepseek'));
if (!res.found) {
  const { saved } = fb.unwrap(await fb.credential.create({
    name: 'deepseek',
    label: 'DeepSeek API 密钥',
    fields: [{ key: 'apiKey', label: 'API 密钥', masked: true }],
  }));
  if (saved) res = fb.unwrap(await fb.credential.get('deepseek'));
}
if (res.fields?.apiKey) {
  const client = new OpenAI({
    apiKey: res.fields.apiKey,
    baseURL: 'https://api.deepseek.com',
    fetch: fb.http.fetch,
    dangerouslyAllowBrowser: true,
  });
}
```

## store(name, fields)

签名：`fb.credential.store(name: string, fields: Record<string, string>): Promise<CredentialStoreResponse>`

不经用户确认，直接保存一条凭据，例如登录接口返回的令牌。保存会替换同名凭据。

## get(name)

签名：`fb.credential.get(name: string): Promise<CredentialGetResponse>`

兑现 `{ found, fields, updatedAt }`。凭据没有保存，或者便携版换了电脑或 Windows 用户后无法解密时，`found` 为 `false`。

## list()

签名：`fb.credential.list(): Promise<CredentialListResponse>`

兑现 `{ credentials }`：每条已保存凭据的名字与 `updatedAt`，不含字段值。

## remove(name)

签名：`fb.credential.remove(name: string): Promise<CredentialRemoveResponse>`

删除一条凭据。删除未保存的凭据同样成功。
