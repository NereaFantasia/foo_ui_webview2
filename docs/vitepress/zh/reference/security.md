# 安全体系与信任边界 {#安全限制}

本组件是专为 foobar2000 设计的专用 UI 宿主。主题来自用户自己或其他可信来源；安装主题的信任边界与安装 foobar2000 组件基本一致。

因此，组件的安全目标偏向 **fail-safe（防止主题缺陷或意外操作破坏系统稳定性）**，而非对抗不可信恶意代码的完整**沙箱隔离（Sandbox）**。

## 威胁模型

- 核心防御机制依托 PathSecurity 路径安全规范与协议过滤规则
- `shell.exec` 与 `shell.spawn` 在架构设计上不设可执行文件白名单：由于 `cmd /c` 等命令行解释器可绕过白名单，白名单机制无法构成可靠安全信任边界
- 声明了 `@security` 的路径参数未通过策略校验时返回 `PERMISSION_DENIED`，类型或结构不符时返回 `INVALID_PARAMS`。`playback.playPaths` 跳过被拒的条目，详见[路径权限](./permissions.md)。

## 哪些页面能调用 API

仅当顶层页面满足以下条件之一时，页面才具备调用宿主 Bridge 及接收宿主事件的权限：

- 位于 `https://foo-ui-webview2.local`（提供本地模板的虚拟主机域）
- 宿主自身生成的受保护页面（如内置页面、菜单浮层）
- 宿主主动导航加载的目标来源：开发服务器；面板配置的目标 URL（须位于本机或已在面板配置中明确授权）；弹窗加载的 `http://` 或 `https://` 页面（前提是打开弹窗的父页面已信任该来源）

本机地址限定为 `localhost`、`127.x.x.x` 与 `[::1]`。开发服务器来源完全受信任。受信任页面可通过 `window.setDevServerConfig` 更新开发服务器配置，但只能设为本机地址，下次加载页面时生效；其他地址只能在首选项中填写。

页面地址按协议（scheme）、主机（host）与端口（port）结构化比对，绝不采用模糊纯文本匹配。携带凭据信息的地址（例如 `https://foo-ui-webview2.local:1@example.com/`）实际归属于 `example.com`，不属于受信来源。`file://` 协议页面一律不受信任。

不在上述范围内的页面虽可正常渲染，但所有 API 调用均以 `ORIGIN_DENIED` 立即失败，宿主不会向其派发事件，此前调用的应答也不会送达。受信任页面自行导航至上述范围以外的地址后，同样立即失去 API 调用权限。

文件拖放（Drag and Drop）产生的真实文件物理路径受更严格约束：仅投递给本地虚拟主机以及开发服务器开启状态下的指定调试服务器地址。

## `shell.exec`

- 不设可执行命令白名单
- 若提供 `cwd` 工作目录，将在执行前经过 PathSecurity 路径校验并在越界时拒绝

## `shell.spawn`

- 不设可执行文件白名单
- 采用参数化启动机制，避免拼接 shell 命令字符串注入
- 可选配置 `waitForExitMs` 参数以检测进程提前退出异常
- 绝对可执行文件路径与 `cwd` 工作目录均经 PathSecurity 严格校验

## `shell.openWith`

被禁止的扩展名（共 29 种）：

`.exe .com .cmd .bat .ps1 .vbs .vbe .js .jse .wsf .wsh .msc .scr .pif .hta .cpl .msi .msp .msu .dll .ocx .sys .drv .lnk .url .reg .inf .jar .application`

## `file.read`

禁止访问的系统盘受保护目录包括：

- `C:\Windows\`
- `C:\Program Files\`
- `C:\Program Files (x86)\`
- `C:\ProgramData\`

foobar2000 的 profile 目录不受此限：便携版装在 `C:\Program Files\` 下时，仍能读写自己的 profile。

非系统盘目录通常放行，支持 NAS 网络共享与便携化安装布局。

在系统盘上，`file.read`、`file.exists`、`file.list`、`file.getInfo` 与 `file.copy` 的源路径还接受媒体库监视目录内的路径与媒体库或播放列表中的曲目，与读取媒体的方法相同。因此 `file.write` 能写入的位置都能读取。

## `file.write`

`file.write`、`file.mkdir`、`file.copy` 与 `file.move` 的目标路径，以及 `http.download` 的 `saveTo` 均按 `FileWrite` 权限级别校验。`file.delete`、`file.rename` 与 `file.move` 的源路径按 `FileRemove` 级别校验：规则同 `FileWrite`，但用户文件夹本身与包含用户文件夹的文件夹不能删除或移走。系统受保护目录拒绝写入，foobar2000 的 profile 目录除外；除此之外，路径位于 foobar2000 配置目录、临时目录、`file.read` 放行的系统盘用户目录（`foobar2000.exe` 所在文件夹除外）、媒体库监视目录内、任一非系统卷上（包括远程共享；指向本机的共享按实际落点判定），或是已建库或播放列表中的曲目时予以放行。该通道为主题可用的最大范围写入通道；各级别完整细则见[路径权限模型参考](./permissions.md)。

## HTTP 请求

所有发出请求的 `http.*` 方法默认拒绝本地目标：环回地址与 `localhost`，`10.x.x.x`、`172.16-31.x.x`、`192.168.x.x` 等私有网段，链路本地地址 `169.254.x.x`，以及组播与保留地址。IPv6 地址中嵌入的 IPv4 地址按该 IPv4 地址判断。`http.fetch` 另外拒绝 `100.64.0.0/10`。

主机名按解析出的每个地址检查。直连时，宿主还按实际连接的地址检查一次，因此 DNS 重绑定无法到达本地地址。每次重定向按同样的规则检查。

本地目标有两种放行方式：

- 用户开启 **Preferences → Advanced → Tools → WebView2 UI → Allow HTTP access to local network (127.0.0.1, 192.168.x.x)**，之后所有 `http.*` 请求都能访问全部本地地址。页面无法修改这一设置与无效证书设置，对它们调用 `config.setAdvancedConfigValue` 以 `PERMISSION_DENIED` 失败。
- 页面调用 [`http.requestLocalAccess`](../api/http.md#http-requestlocalaccess)，请用户允许访问本机上的某个端点，例如 `http://127.0.0.1:11434`。这项许可只对 `http.fetch` 生效，本地模板按模板名记录，开发服务器和 URL 页面按来源记录。

## DevTools

Release 构建默认禁用。面板也可在自身配置中单独启用。

进入 **Preferences → Display → WebView2 UI → 开发者 → 启用开发者工具 (F12)**，点击**应用**。设置对新建的 WebView 生效，已打开的窗口需重启 foobar2000。

## 相关 API 与错误码

- `file.read`
- `file.write`
- `http.get`
- `http.post`
- `shell.exec`
- `shell.openWith`
- `shell.spawn`
- `PERMISSION_DENIED`
- `INVALID_PARAMS`
