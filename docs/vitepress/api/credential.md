# Credential API

Requires component version 2.4.0 or later.

Saves API keys, access tokens, user names and passwords for a theme. A credential is a set of named fields, such as `apiKey`, or `username` and `password`.

- **Who can read it**: each template, development server and URL page has its own credentials. A page reads the credentials saved for it, and cannot read those of other templates or pages. Credentials saved under a development server are not visible after the theme is installed as a template.
- **Storage**: the values are encrypted with Windows DPAPI for the current Windows user and kept in foobar2000's configuration, apart from the `config.*` store. Exports and `config.getAll` do not include them. A portable installation moved to another computer or user cannot decrypt them, and `credential.get` reports them as not found.
- **Templates**: renaming or deleting a template in Preferences deletes its credentials, so that a theme installed later under the same folder name cannot read them. A template that is renamed, or reinstalled under another folder name, has to ask for its credentials again.
- **Managing**: Preferences > Display > WebView2 UI lists the saved credentials by template or page, without their values, and can delete them.
- **What the host does not protect**: a page can send its own credentials anywhere, and so can a script injected into it. Do not write credentials to logs or into prompts for a language model. When CDP remote debugging is enabled, any program on this computer can run script in any page and read its credentials. In the SDK's Mock mode, the console shows the parameters of every call, including credential values.
- **Unavailable pages**: built-in pages, pages in the component folder and pages that left the address the host loaded cannot use this namespace; every method fails with `PERMISSION_DENIED`.

Prefer tokens that the service issues and can revoke over passwords. To send a credential, read it with `credential.get` and put it in the request, for example as the `apiKey` of an official SDK that uses `fb.http.fetch`. For a server that asks for Basic, Digest, NTLM or Negotiate authentication, such as a WebDAV server, pass the user name and password as `username` and `password` of [`http.fetch`](./http.md#http-fetch).

## credential

### credential.create

<!-- api-schema:begin credential.create -->
Ask the user to enter a credential in a host dialog, and save it for this page. The dialog names the template or page, shows `label` and one input for each entry of `fields`, and tells the user that this page can read what they enter. The call answers when the user saves or cancels. Saving replaces a credential with the same name. Fails with `RESOURCE_LIMIT` when 64 credentials are already saved for this page and none has this name, with `INVALID_PARAMS` when a parameter is too long or a field name repeats, with `PERMISSION_DENIED` for built-in pages, pages in the component folder and pages that left the address the host loaded, and with `OPERATION_FAILED` while another credential dialog is open.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Name to save the credential under; at most 64 characters. Each template, development server and URL page holds at most 64 credentials. Must not be empty. |
| `label` | `string` | Yes | What the credential is for, shown in the dialog's title line, such as `DeepSeek API key`; at most 64 characters. Must not be empty. |
| `fields` | `CredentialField[]` | Yes | Input fields in display order. Must not be empty. At most 16 items. |
| `fields[].key` | `string` | Yes | Field name under which `credential.get` returns the value; at most 64 characters, unique within the call. Must not be empty. |
| `fields[].label` | `string` | Yes | Label shown next to the input; at most 64 characters. Must not be empty. |
| `fields[].masked` | `boolean` | No | Whether the input hides what the user types, as for an API key or a password. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `saved` | `boolean` | Whether the user saved the credential; `false` when they cancelled. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('credential.create', {
    name: 'deepseek',
    label: 'DeepSeek API key',
    fields: [{ key: 'apiKey', label: 'API key', masked: true }],
});
const saved = res.success && res.saved;
```

### credential.store

<!-- api-schema:begin credential.store -->
Save a credential for this page without prompting the user. Saving replaces any credential with the same name and refreshes `updatedAt` even if the values are unchanged. Fails with `RESOURCE_LIMIT` when 64 credentials are already saved for this page and none has this name, and with `INVALID_PARAMS` when a parameter exceeds its size limit. The same page restrictions as for `credential.create` apply and violations fail with `PERMISSION_DENIED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Name to save the credential under, as for `credential.create`. Must not be empty. |
| `fields` | `Record<string, string>` | Yes | Field names and values: 1 to 16 fields, names of at most 64 characters, and values of at most 8 KiB in UTF-8. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```javascript
const accessToken = 'Token that the sign-in request returned';
await fb2k.invoke('credential.store', {
    name: 'jellyfin',
    fields: { server: 'https://media.example.com', token: accessToken },
});
```

### credential.get

<!-- api-schema:begin credential.get -->
Read a credential saved for this page. A credential that is not there is not an error: `found` is `false`. A credential that cannot be decrypted, for example after a portable installation moved to another computer or Windows user, reads as not found. Fails with `PERMISSION_DENIED` like `credential.create`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Name of the credential. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `found` | `boolean` | Whether the credential is saved and could be decrypted. |
| `fields` | `Record<string, string>` | Field names and values. Absent when `found` is `false`. |
| `updatedAt` | `integer` | When the credential was last saved, in milliseconds since the Unix epoch. Absent when `found` is `false`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```javascript
const res = await fb2k.invoke('credential.get', { name: 'deepseek' });
if (res.success && !res.found) {
    // Ask the user with credential.create
}
```

### credential.list

<!-- api-schema:begin credential.list -->
List the credentials saved for this page, without their values. Fails with `PERMISSION_DENIED` like `credential.create`.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `credentials` | `CredentialEntry[]` | The saved credentials, ordered by name. |
| `credentials[].name` | `string` | Name of the credential. |
| `credentials[].updatedAt` | `integer` | When the credential was last saved, in milliseconds since the Unix epoch. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

### credential.remove

<!-- api-schema:begin credential.remove -->
Delete a credential saved for this page. Deleting a credential that is not there succeeds. Fails with `PERMISSION_DENIED` like `credential.create`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Name of the credential. Must not be empty. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->
