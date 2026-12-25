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
      prefsT: '首选项',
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
    bar.dataset.kind = kind;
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
