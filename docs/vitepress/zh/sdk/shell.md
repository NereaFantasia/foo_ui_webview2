# fb.shell 系统集成

## showInExplorer(path)

签名：`fb.shell.showInExplorer(path: string): Promise<ShellShowInExplorerResponse>`

在资源管理器中显示文件。

```javascript
await fb.shell.showInExplorer('E:\\Music\\song.flac');
```

## openWith(path)

签名：`fb.shell.openWith(path: string): Promise<ShellOpenWithResponse>`

用系统默认程序打开文件。

::: danger 安全限制
禁止打开可执行文件（.exe/.bat/.cmd 等）。
:::

```javascript
await fb.shell.openWith('E:\\Music\\cover.jpg');
```

## openExternal(url)

签名：`fb.shell.openExternal(url: string): Promise<ShellOpenExternalResponse>`

用系统默认程序打开 `http://`、`https://` 或 `mailto:` 地址。其他协议返回 `INVALID_PARAMS`。

```javascript
await fb.shell.openExternal('https://www.foobar2000.org');
```

## exec(command, options?)

签名：`fb.shell.exec(command: string, options?: Omit<ShellExecParams, 'command'>): Promise<ShellExecResponse>`

启动命令行进程，成功时立即返回 `processId`。

::: warning 安全限制
不限制可执行命令（主题来自用户自己或可信来源，信任边界等同于安装一个 foobar2000 组件）。若提供 `cwd`，会经路径安全校验拒绝系统目录等越界路径。破坏性文件操作请用 `fb.file.*`，其受 PathSecurity 路径黑名单保护。
:::

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| command | string | 要执行的命令 |
| options | object | 可选：{args, cwd, hidden} |

```javascript
await fb.shell.exec('notepad', { args: ['E:\\notes.txt'] });
```

## spawn(executable, options?)

签名：`fb.shell.spawn(executable: string, options?: Omit<ShellSpawnParams, 'executable'>): Promise<ShellSpawnResponse>`

结构化启动进程，默认隐藏窗口并立即返回 `processId`。`waitForExitMs` 为正数时另带 `exited`。等待期间退出时还带 `exitCode`，退出码非零时以 `OPERATION_FAILED` 失败并带上这三个字段。

::: warning 安全限制
不限制可执行文件（信任主题作者）。绝对路径可执行文件与 `cwd` 会经路径安全校验，拒绝指向系统目录等越界路径。`cwd` 为空字符串时继承 foobar2000 的工作目录，非空且只有空白字符时 SDK 直接返回 `INVALID_PARAMS`。
:::

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| executable | string | 可执行文件名或绝对路径 |
| options | object | 可选：{args, cwd, hidden, waitForExitMs} |

```javascript
const result = await fb.shell.spawn('E:\\FB2K\\Runtime\\node.exe', {
  args: ['E:\\FB2K\\NeteaseApi\\server.js'],
  cwd: 'E:\\FB2K\\NeteaseApi',
  hidden: true,
  waitForExitMs: 900
});
```
