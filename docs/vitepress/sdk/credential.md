# fb.credential Credentials

Requires version 2.4.0 or later of both the component and the [SDK](../how-to/load-sdk.md).

`fb.credential` saves API keys, access tokens, user names and passwords for the page. Credentials are encrypted for the current Windows user. Templates are separated by name. Development server and URL pages share credentials by origin (scheme, host and port). Each scope holds up to 64 credentials. See the [Credential API](../api/credential.md) for what the host protects and what it does not.

A page can send its own credentials anywhere. Do not write them to logs or into prompts for a language model. Without a host, these SDK calls return `NOT_SUPPORTED`.

## create(options)

Signature: `fb.credential.create(options: CredentialCreateParams): Promise<CredentialCreateResponse>`

Asks the user to enter a credential in a host dialog. The dialog names the template or page and tells the user that the page can read what they enter. Resolves with `{ saved }` after the user saves or cancels. Saving replaces a credential with the same name.

Run `npm install openai` in your theme project. On first use this example asks the user for a DeepSeek API key. Users should enter their own key only in a theme they trust.

```javascript @ts-nocheck
import OpenAI from 'openai';
import fb from 'foo-webview-sdk';

let res = fb.unwrap(await fb.credential.get('deepseek'));
if (!res.found) {
  const { saved } = fb.unwrap(await fb.credential.create({
    name: 'deepseek',
    label: 'DeepSeek API key',
    fields: [{ key: 'apiKey', label: 'API key', masked: true }],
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

Signature: `fb.credential.store(name: string, fields: Record<string, string>): Promise<CredentialStoreResponse>`

Saves a credential without asking the user, such as a token that a sign-in request returned. Replaces a credential with the same name.

## get(name)

Signature: `fb.credential.get(name: string): Promise<CredentialGetResponse>`

Resolves with `{ found, fields, updatedAt }`. `found` is `false` when the credential is not saved, or cannot be decrypted after a portable installation moved to another computer or Windows user.

## list()

Signature: `fb.credential.list(): Promise<CredentialListResponse>`

Resolves with `{ credentials }`: the name and `updatedAt` of each saved credential, without values.

## remove(name)

Signature: `fb.credential.remove(name: string): Promise<CredentialRemoveResponse>`

Deletes a credential. Deleting one that is not saved succeeds.
