// AUTO-GENERATED — do not edit.
// Source: src/window/onboarding/{onboarding.html,onboarding.css,onboarding.js}
// Regenerate: node scripts/gen_onboarding_page.mjs --write
// Drift gate: node scripts/gen_onboarding_page.mjs --check
#pragma once
inline std::wstring BuildOnboardingHtmlFromSources() {
    return LR"OBHTML(<!DOCTYPE html>
<html lang="__FB_LANG__" data-state="idle">
<head>
<meta charset="utf-8">
<meta name="color-scheme" content="light dark">
<title>foobar2000</title>
<style>
:root {
  color-scheme: light dark;
  --font: "Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif;
  --fg1: #242424;
  --fg2: #424242;
  --fg3: #616161;
  --stroke: #d1d1d1;
  --stroke-soft: #e0e0e0;
  --card: rgba(255, 255, 255, 0.72);
  --btn-bg: rgba(255, 255, 255, 0.6);
  --fill-hover: rgba(0, 0, 0, 0.06);
  --fill-press: rgba(0, 0, 0, 0.09);
  --accent: #007a78;
  --accent-hover: #08696a;
  --accent-press: #135c5e;
  --accent-fg: #007a78;
  --accent-tint: rgba(0, 122, 120, 0.1);
  --on-accent: #fff;
  --overlay-base: rgba(255, 255, 255, 0.82);
  /* 压在宿主背景材质上的遮罩，取 Windows 11 的窗口底色，材质仍隐约可见 */
  --mask: rgba(243, 243, 243, 0.72);
  --danger-fg: #b10e1c;
  --danger-bg: rgba(177, 14, 28, 0.07);
  --danger-stroke: rgba(177, 14, 28, 0.3);
  --ok-fg: #0e700e;
  --ok-bg: rgba(14, 112, 14, 0.07);
  --ok-stroke: rgba(14, 112, 14, 0.3);
}

@media (prefers-color-scheme: dark) {
  :root {
    --fg1: #fff;
    --fg2: #d6d6d6;
    --fg3: #adadad;
    --stroke: #666;
    --stroke-soft: #525252;
    --card: rgba(255, 255, 255, 0.05);
    --btn-bg: rgba(255, 255, 255, 0.06);
    --fill-hover: rgba(255, 255, 255, 0.06);
    --fill-press: rgba(255, 255, 255, 0.1);
    --accent: #08696a;
    --accent-hover: #007a78;
    --accent-press: #135c5e;
    --accent-fg: #78d7ce;
    --accent-tint: rgba(120, 215, 206, 0.12);
    --overlay-base: rgba(30, 30, 30, 0.82);
    --mask: rgba(32, 32, 32, 0.72);
    --danger-fg: #e37d80;
    --danger-bg: rgba(227, 125, 128, 0.1);
    --danger-stroke: rgba(227, 125, 128, 0.35);
    --ok-fg: #54b054;
    --ok-bg: rgba(84, 176, 84, 0.1);
    --ok-stroke: rgba(84, 176, 84, 0.35);
  }
}

* { box-sizing: border-box; margin: 0; }

html, body {
  height: 100%;
  overflow: hidden;
}

html { background: var(--mask); }

body {
  display: flex;
  flex-direction: column;
  font: 400 14px/20px var(--font);
  color: var(--fg1);
  -webkit-font-smoothing: antialiased;
  cursor: default;
  user-select: none;
}

:focus-visible { outline: 2px solid var(--fg1); outline-offset: 2px; }

/* title bar */
.titlebar {
  flex: none;
  display: flex;
  align-items: center;
  height: var(--tb-h, 32px);
  -webkit-app-region: drag;
  user-select: none;
  transition: opacity 0.15s;
}
.inactive .titlebar > * { opacity: 0.6; }
.tb-icon { width: 16px; height: 16px; margin-left: 16px; color: var(--accent-fg); }
.tb-title { flex: 1; min-width: 0; margin-left: 16px; font: 400 12px/16px var(--font); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tb-buttons { display: flex; height: 100%; -webkit-app-region: no-drag; }
.tb-btn {
  width: var(--cap-w, 46px);
  height: 100%;
  display: grid;
  place-items: center;
  border: 0;
  background: transparent;
  color: var(--fg1);
  font: 400 10px "Segoe Fluent Icons", "Segoe MDL2 Assets";
  -webkit-app-region: no-drag;
}
.tb-btn:hover { background: var(--fill-hover); }
.tb-btn:active { background: var(--fill-press); }
.tb-btn.close:hover { background: #c42b1c; color: #fff; }
.tb-btn.close:active { background: #c42b1c; color: #fff; opacity: 0.9; }
.tb-btn:focus-visible { outline-offset: -2px; }

/* content */
.stage { flex: 1; min-height: 0; padding: 32px 24px 24px; overflow: auto; }
.col { width: min(640px, 100%); margin: 0 auto; display: flex; flex-direction: column; }
h1 { font: 600 28px/36px var(--font); }
.lead { margin-top: 4px; color: var(--fg2); text-wrap: balance; }
.note { margin-top: 16px; font-size: 12px; line-height: 16px; color: var(--fg3); }

.cards { display: flex; flex-direction: column; gap: 4px; margin-top: 20px; }
.card {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 64px;
  padding: 12px 16px;
  border: 1px solid var(--stroke-soft);
  border-radius: 4px;
  background: var(--card);
}
.card > svg { flex: none; width: 20px; height: 20px; }
.card .txt { flex: 1; min-width: 0; }
.card .d { font-size: 12px; line-height: 16px; color: var(--fg3); text-wrap: pretty; }
.card .acts { display: flex; gap: 8px; flex: none; }

/* whole-window drop overlay */
.overlay {
  position: fixed;
  left: 8px;
  right: 8px;
  top: var(--tb-h, 32px);
  bottom: 8px;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 4px;
  text-align: center;
  color: var(--accent-fg);
  border: 2px solid var(--accent-fg);
  border-radius: 8px;
  background: linear-gradient(var(--accent-tint), var(--accent-tint)), var(--overlay-base);
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s;
}
html[data-state="hover"] .overlay { opacity: 1; }
.overlay svg { margin-bottom: 4px; }
.overlay-title { font: 600 20px/28px var(--font); color: var(--fg1); }

/* buttons */
.btn {
  min-height: 32px;
  padding: 5px 12px;
  font: 600 14px/20px var(--font);
  color: var(--fg1);
  background: var(--btn-bg);
  border: 1px solid var(--stroke);
  border-radius: 4px;
  user-select: none;
}
.btn:hover { background: var(--fill-hover); }
.btn:active { background: var(--fill-press); }
.btn.primary { color: var(--on-accent); background: var(--accent); border-color: transparent; }
.btn.primary:hover { background: var(--accent-hover); }
.btn.primary:active { background: var(--accent-press); }
.btn:disabled { opacity: 0.4; }

/* message bar */
.msg {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 16px;
  padding: 10px 12px;
  border: 1px solid var(--stroke-soft);
  border-radius: 4px;
  background: var(--card);
}
.msg[hidden] { display: none; }
.msg svg { flex: none; margin-top: 2px; }
.msg-body { min-width: 0; }
.msg-link {
  display: block;
  margin-top: 2px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--accent-fg);
  text-align: left;
  text-decoration: underline;
  overflow-wrap: any)OBHTML"
        LR"OBHTML(where;
  cursor: pointer;
}
.msg-link[hidden] { display: none; }
.msg[data-kind="busy"] svg { color: var(--accent-fg); }
.msg[data-kind="busy"]::after { content: ""; position: absolute; left: 0; bottom: 0; width: 25%; height: 2px; background: var(--accent-fg); animation: slide 1.2s ease-in-out infinite; }
.msg[data-kind="error"] { background: var(--danger-bg); border-color: var(--danger-stroke); }
.msg[data-kind="error"] svg { color: var(--danger-fg); }
.msg[data-kind="ok"] { background: var(--ok-bg); border-color: var(--ok-stroke); }
.msg[data-kind="ok"] svg { color: var(--ok-fg); }
@keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(400%); } }

@media (prefers-reduced-motion: reduce) {
  .overlay { transition: none; }
  .msg[data-kind="busy"]::after { animation: none; width: 100%; opacity: 0.6; }
}
</style>
</head>
<body>
<header class="titlebar" id="titlebar">
  <svg class="tb-icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor"/><path d="M1.5 6h13M6 6v7.5" fill="none" stroke="currentColor"/></svg>
  <span class="tb-title" id="tb-title">foobar2000</span>
  <div class="tb-buttons">
    <button class="tb-btn" id="btn-min" data-label="minimize" type="button">&#xE921;</button>
    <button class="tb-btn" id="btn-max" data-label="maximize" type="button">&#xE922;</button>
    <button class="tb-btn close" id="btn-close" data-label="close" type="button">&#xE8BB;</button>
  </div>
</header>
<main class="stage">
  <div class="col">
    <h1 data-i18n="title"></h1>
    <p class="lead" data-i18n="lead"></p>
    <div class="msg" id="msg" role="status" aria-live="polite" hidden>
      <svg id="msg-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"></svg>
      <span class="msg-body"><span id="msg-text"></span><button class="msg-link" id="msg-link" type="button" hidden></button></span>
    </div>
    <div class="cards">
      <div class="card">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v9m0 0l-3-3m3 3l3-3M3.5 12v3a1.5 1.5 0 001.5 1.5h10a1.5 1.5 0 001.5-1.5v-3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <div class="txt"><div class="t" data-i18n="installT"></div><div class="d" data-i18n="installD"></div></div>
        <div class="acts"><button class="btn primary" data-act="pick-zip" type="button" data-i18n="pickZip"></button><button class="btn" data-act="pick-dir" type="button" data-i18n="pickDir"></button></div>
      </div>
      <div class="card">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 5.5A1.5 1.5 0 014 4h3l1.5 2H15a1.5 1.5 0 011.5 1.5v7A1.5 1.5 0 0115 16H4a1.5 1.5 0 01-1.5-1.5z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>
        <div class="txt"><div class="t" data-i18n="folderT"></div><div class="d" data-i18n="folderD"></div></div>
        <div class="acts"><button class="btn" data-act="open-folder" type="button" data-i18n="openFolder"></button></div>
      </div>
      <div class="card">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3 10h14M10 3c2.2 2 2.2 12 0 14M10 3c-2.2 2-2.2 12 0 14" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>
        <div class="txt"><div class="t" data-i18n="getT"></div><div class="d" data-i18n="getD"></div></div>
        <div class="acts"><button class="btn primary" data-act="install-default" type="button" data-i18n="installDefault"></button><button class="btn" data-act="get-theme" type="button" data-i18n="openDownload"></button></div>
      </div>
      <div class="card">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h8M14 6h2M4 14h2M8 14h8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><circle cx="13" cy="6" r="1.6" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="7" cy="14" r="1.6" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>
        <div class="txt"><div class="t" data-i18n="prefsT"></div><div class="d" data-i18n="prefsD"></div></div>
        <div class="acts"><button class="btn" data-act="open-prefs" type="button" data-i18n="openPrefs"></button></div>
      </div>
      <div class="card">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4.5A1.5 1.5 0 015.5 3H16v12H5.5A1.5 1.5 0 004 16.5zM4 16.5A1.5 1.5 0 005.5 18H16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>
        <div class="txt"><div class="t" data-i18n="docsT"></div><div class="d" data-i18n="docsD"></div></div>
        <div class="acts"><button class="btn" data-act="open-docs" type="button" data-i18n="viewDocs"></button></div>
      </div>
    </div>
    <p class="note" data-i18n="note"></p>
  </div>
</main>
<div class="overlay" aria-hidden="true">
  <svg viewBox="0 0 32 32" width="40" height="40"><path d="M16 22V7m0 0l-6 6m6-6l6 6M6 20v4a2 2 0 002 2h16a2 2 0 002-2v-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
  <div class="overlay-title" data-i18n="dropRelease"></div>
</div>
<script>
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const call = (method, params) => window.fb2k.invoke(method, params).catch(() => null);

  // 中文界面指向默认主题在 CNB 的镜像
  const DOWNLOAD_URL = {
    zh: 'https://cnb.cool/foo-ui-webview2/default-theme/-/releases',
    en: 'https://github.com/NereaFantasia/foo-webview-default-theme/releases',
  };
  const DOCS_URL = 'https://nereafantasia.github.io/foo_ui_webview2/';

  // 文案末尾不加句号，句与句之间照常断句
  const STRINGS = {
    zh: {
      title: 'WebView2 UI',
      lead: '此窗口的界面由主题提供，安装主题会热重载页面',
      installT: '安装主题',
      installD: '.zip 文件或文件夹，也可拖入窗口',
      folderT: '模板文件夹',
      folderD: '存放已安装的主题',
      getT: '获取默认主题',
      getD: '下载并安装最新的兼容版本，或从 CNB 手动下载',
  )OBHTML"
        LR"OBHTML(    prefsT: '首选项',
      prefsD: '在“WebView2 UI”页设置模板、背景效果与组件语言',
      docsT: '安装说明',
      docsD: '手动安装、切换主题与开发服务器',
      pickZip: '选择 .zip 文件…',
      pickDir: '选择文件夹…',
      openFolder: '打开文件夹',
      installDefault: '下载并安装',
      openDownload: '打开下载页',
      openPrefs: '打开首选项',
      viewDocs: '查看文档',
      note: '主题可以运行程序、读写本机文件，请只安装来源可信的主题',
      dropRelease: '松开以安装主题',
      downloading: '正在下载默认主题…',
      downloadingVersion: '正在下载默认主题 {version}…',
      installing: '正在安装…',
      done: '已安装 {name}，正在加载…',
      linkFailed: '无法打开链接，点击下面的地址复制',
      linkCopied: '链接已复制',
      minimize: '最小化',
      maximize: '最大化',
      restore: '还原',
      close: '关闭',
      dialogZip: '选择主题 .zip 文件',
      dialogDir: '选择主题文件夹',
      err: {
        MULTIPLE_ITEMS: '一次只能安装一个主题',
        UNSUPPORTED_ITEM: '只支持 .zip 文件或文件夹',
        SOURCE_PROJECT: '文件夹含 node_modules，请改选构建输出目录，例如 dist',
        NO_INDEX_HTML: '未找到非空的 index.html，它应位于根目录或唯一的子文件夹中',
        REPARSE_POINT: '主题含符号链接或联接点，无法安装',
        PATH_ESCAPE: '.zip 文件含指向解压目录之外的路径，无法安装',
        ARCHIVE_TOOL_MISSING: '系统缺少 tar.exe，请手动解压后选择文件夹',
        EXTRACT_FAILED: '解压失败，请手动解压后选择文件夹',
        EXTRACT_TIMEOUT: '解压超过 60 秒，请手动解压后选择文件夹',
        IO_FAILED: '复制或移动文件失败，请检查磁盘空间与模板文件夹的权限',
        ACTIVATE_FAILED: '主题已安装但未启用，请在首选项的“WebView2 UI”页选择它',
        DOWNLOAD_FAILED: '无法下载默认主题，请检查网络连接',
        UNTRUSTED: '下载的内容未通过校验',
        NO_COMPATIBLE_VERSION: '没有可自动安装、且与此插件版本兼容的默认主题',
        MANUAL_ONLY: '无法自动安装默认主题的当前发布',
        unknown: '安装失败（{code}）',
      },
    },
    en: {
      title: 'WebView2 UI',
      lead: 'A theme provides the interface of this window. Installing a theme hot-reloads the page',
      installT: 'Install a theme',
      installD: 'A .zip file or a folder. You can also drop it onto the window',
      folderT: 'Template folder',
      folderD: 'Where installed themes are stored',
      getT: 'Get the default theme',
      getD: 'Download and install the latest compatible version, or download it from GitHub manually',
      prefsT: 'Preferences',
      prefsD: 'Set the template, backdrop and component language on the WebView2 UI page',
      docsT: 'Installation guide',
      docsD: 'Manual installation, switching themes and the development server',
      pickZip: 'Choose .zip file…',
      pickDir: 'Choose folder…',
      openFolder: 'Open folder',
      installDefault: 'Download and install',
      openDownload: 'Open download page',
      openPrefs: 'Open Preferences',
      viewDocs: 'View guide',
      note: 'Themes can run programs and read or write local files. Install themes only from sources you trust',
      dropRelease: 'Release to install the theme',
      downloading: 'Downloading the default theme…',
      downloadingVersion: 'Downloading the default theme {version}…',
      installing: 'Installing…',
      done: 'Installed {name}. Loading…',
      linkFailed: 'The link could not be opened. Click the address below to copy it',
      linkCopied: 'Link copied',
      minimize: 'Minimize',
      maximize: 'Maximize',
      restore: 'Restore',
      close: 'Close',
      dialogZip: 'Choose a theme .zip file',
      dialogDir: 'Choose a theme folder',
      err: {
        MULTIPLE_ITEMS: 'Only one theme can be installed at a time',
        UNSUPPORTED_ITEM: 'Only .zip files and folders are supported',
        SOURCE_PROJECT: 'The folder contains node_modules. Choose its build output folder instead, such as dist',
        NO_INDEX_HTML: 'No non-empty index.html was found. It must be at the root or in the only subfolder',
        REPARSE_POINT: 'The theme contains symbolic links or junctions and cannot be installed',
        PATH_ESCAPE: 'The .zip file contains paths outside the extraction folder and cannot be installed',
        ARCHIVE_TOOL_MISSING: 'The system tar.exe is missing. Extract the file manually, then choose the folder',
        EXTRACT_FAILED: 'Extraction failed. Extract the file manually, then choose the folder',
        EXTRACT_TIMEOUT: 'Extraction took longer than 60 seconds. Extract the file manually, then choose the folder',
        IO_FAILED: 'Copying or moving files failed. Check the disk space and the permissions of the template folder',
        ACTIVATE_FAILED: 'The theme was installed but not enabled. Select it on the WebView2 UI page in Preferences',
        DOWNLOAD_FAILED: 'The default theme could not be downloaded. Check your network connection',
        UNTRUSTED: 'The downloaded content failed verification',
        NO_COMPATIBLE_VERSION: 'No default theme compatible with this component version can be installed automatically',
        MANUAL_ONLY: 'The current release of the default theme cannot be installed automatically',
        unknown: 'Installation failed ({code})',
      },
    },
  };

  const ICONS = {
    busy: '<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor"/><path d="M8 7.2v4M8 4.8v.01" fill="none" stroke="currentColor" stroke-linecap="round"/>',
    error: '<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor"/><path d="M8 4.5v4M8 10.8v.01" fill="none" stroke="currentColor" stroke-linecap="round"/>',
    ok: '<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor"/><path d="M5.2 8.2l2 2 3.6-4" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/>',
  };

  let lang = 'en';
  let maximized = false;
  const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? vars[k] : ''));
  const t = (key, vars) => fill(STRINGS[lang][key] || '', vars);

  function applyLang(next) {
    lang = next;
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-label]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.label)); });
    setMaximized(maximized);
  }

  // install state
  function showMessage(kind, text) {
    const bar = $('msg');
    bar.hidden = !kind;
    if (!kind) return;
    bar.dataset.k)OBHTML"
        LR"OBHTML(ind = kind;
    $('msg-icon').innerHTML = ICONS[kind];
    $('msg-text').textContent = text;
    $('msg-link').hidden = true;
  }

  function showLink(text, onClick) {
    const link = $('msg-link');
    link.textContent = text;
    link.hidden = false;
    link.onclick = onClick;
  }

  // shell.openExternal 失败时，把地址放进消息条，点击复制
  async function openLink(url) {
    const result = await call('shell.openExternal', { url });
    if (result && result.success !== false) return;
    showMessage('error', t('linkFailed'));
    showLink(url, async () => {
      const copied = await call('clipboard.write', { text: url });
      if (copied && copied.success !== false) showMessage('ok', t('linkCopied'));
    });
  }

  function onState(s) {
    if (!s) return;
    const errors = STRINGS[lang].err;
    if (s.state === 'downloading') {
      showMessage('busy', s.version ? t('downloadingVersion', { version: s.version }) : t('downloading'));
    } else if (s.state === 'installing') {
      showMessage('busy', t('installing'));
    } else if (s.state === 'failed') {
      showMessage('error', errors[s.code] || fill(errors.unknown, { code: s.code }));
      // 下载并安装失败后，提供手动下载的入口
      if (s.source === 'default') showLink(t('openDownload'), () => openLink(DOWNLOAD_URL[lang]));
    } else if (s.state === 'done') {
      showMessage('ok', t('done', { name: s.name }));
    }
    // hover 与 idle 只改悬停层，不清除上一次的提示
    const busy = s.state === 'downloading' || s.state === 'installing';
    document.documentElement.dataset.state = busy || s.state === 'hover' ? s.state : 'idle';
    document.querySelectorAll('[data-act^="pick"], [data-act="install-default"]').forEach((b) => { b.disabled = busy; });
  }

  async function install(pickMethod, dialogTitleKey, filters, pathKey) {
    const picked = await call(pickMethod, { title: t(dialogTitleKey), filters });
    if (!picked || picked.canceled) return;
    const path = pathKey === 'filePaths' ? picked.filePaths[0] : picked.folderPath;
    if (path) call('onboarding.__install', { path });
  }

  // title bar
  function setMaximized(value) {
    maximized = !!value;
    const button = $('btn-max');
    button.textContent = maximized ? '' : '';
    button.setAttribute('aria-label', t(maximized ? 'restore' : 'maximize'));
  }

  function registerMaximizeRegion() {
    const r = $('btn-max').getBoundingClientRect();
    call('window.setMaximizeButtonRegion', { region: { x: r.left, y: r.top, width: r.width, height: r.height } });
  }

  async function syncTitlebar() {
    const dpr = window.devicePixelRatio || 1;
    const info = await call('window.getTitlebarInfo');
    if (info) {
      const root = document.documentElement.style;
      root.setProperty('--tb-h', info.height / dpr + 'px');
      root.setProperty('--cap-w', info.captionButtonWidth / dpr + 'px');
      setMaximized(info.isMaximized);
    }
    requestAnimationFrame(registerMaximizeRegion);
  }

  const ACTIONS = {
    'pick-zip': () => install('dialog.openFile', 'dialogZip', [{ name: 'Zip', extensions: ['zip'] }], 'filePaths'),
    'pick-dir': () => install('dialog.openFolder', 'dialogDir', undefined, 'folderPath'),
    'open-folder': async () => {
      const source = await call('webview.getSource');
      if (source && source.templatesDirectory) call('shell.showInExplorer', { path: source.templatesDirectory });
    },
    'install-default': () => call('onboarding.__installDefault'),
    'get-theme': () => openLink(DOWNLOAD_URL[lang]),
    'open-prefs': () => call('misc.showPreferences'),
    'open-docs': () => openLink(DOCS_URL + (lang === 'zh' ? 'zh/how-to/install-theme' : 'how-to/install-theme')),
  };

  function bind() {
    $('btn-min').onclick = () => call('window.minimize');
    $('btn-max').onclick = () => call('window.toggleMaximize');
    $('btn-close').onclick = () => call('window.close');
    document.querySelectorAll('[data-act]').forEach((el) => { el.onclick = ACTIONS[el.dataset.act]; });

    window.fb2k.on('onboarding:__state', onState);
    window.fb2k.on('window:stateChanged', (d) => { if (d) setMaximized(d.isMaximized); });
    window.addEventListener('resize', () => requestAnimationFrame(syncTitlebar));
    const markFocus = () => document.body.classList.toggle('inactive', !document.hasFocus());
    window.addEventListener('focus', markFocus);
    window.addEventListener('blur', markFocus);
  }

  applyLang(document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh' : 'en');
  bind();
  syncTitlebar();
  call('window.getTitle').then((r) => { if (r && r.title) $('tb-title').textContent = r.title; });
})();
</script>
</body>
</html>
)OBHTML";
}
