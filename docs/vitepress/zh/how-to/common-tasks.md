# 常见任务

以下示例使用原生 Bridge 实例 `fb2k`。请按示例提供页面元素、界面更新函数和播放列表选择状态。所有调用在 [SDK](/zh/sdk/namespaces) 中均提供类型完备的对应 `fb.*` 方法。

## 场景 1：构建播放器界面

```javascript
// ========== 工具函数：判断静态文件 ==========
function isStaticLocalFile(path) {
    if (!path) return false;
    if (path.startsWith('http://') || path.startsWith('https://')) return false;
    if (path.startsWith('cdda://')) return false;
    return true;
}

// ========== 初始化播放器状态 ==========
async function initPlayer() {
    const state = await fb2k.invoke('playback.getState');
    if (state.success === false) throw new Error(state.error);
    updatePlayButton(state.state === 'playing');
    
    const volumeInfo = await fb2k.invoke('playback.getVolume');
    if (volumeInfo.success === false) throw new Error(volumeInfo.error);
    updateVolumeSlider(volumeInfo.volume);
    
    if (state.state === 'playing' || state.state === 'paused') {
        const current = await fb2k.invoke('playback.getCurrentTrack');
        if (current.success === false) throw new Error(current.error);
        const track = current.track;
        if (!track) return;
        currentDuration = track.duration;
        updateTrackInfo(track);
        
        if (isStaticLocalFile(track.absolutePath)) {
            const artwork = await fb2k.invoke('artwork.getCurrent');
            if (artwork.success === false) throw new Error(artwork.error);
            if (artwork.available) {
                document.getElementById('cover').src = artwork.dataUrl;
            }
        }
    }
}

// ========== 播放控制按钮 ==========
document.getElementById('btn-play').onclick = () => fb2k.invoke('playback.playOrPause');
document.getElementById('btn-prev').onclick = () => fb2k.invoke('playback.previous');
document.getElementById('btn-next').onclick = () => fb2k.invoke('playback.next');

// ========== 进度条控制 ==========
progressBar.onclick = async (e) => {
    const rect = progressBar.getBoundingClientRect();
    const percent = (e.clientX - rect.left) / rect.width;
    const current = await fb2k.invoke('playback.getCurrentTrack');
    if (current.success === false) throw new Error(current.error);
    if (current.track) await fb2k.invoke('playback.setPosition', { position: percent * current.track.duration });
};

// ========== 音量控制 ==========
volumeSlider.oninput = async (e) => {
    await fb2k.invoke('playback.setVolume', { volume: parseInt(e.target.value) });
};

// ========== 事件监听 ==========
let currentDuration = 0; // playback:time 仅携带播放位置

fb2k.on('playback:trackChanged', async (track) => {
    currentDuration = track.duration;
    updateTrackInfo(track);
    const artwork = await fb2k.invoke('artwork.getCurrent');
    if (artwork.success === false) throw new Error(artwork.error);
    if (artwork.available) document.getElementById('cover').src = artwork.dataUrl;
});

fb2k.on('playback:stateChanged', (data) => updatePlayButton(data.state === 'playing'));

fb2k.on('playback:time', (data) => {
    if (currentDuration <= 0) return; // 时长未知时为 0
    const percent = (data.position / currentDuration) * 100;
    document.getElementById('progress-fill').style.width = percent + '%';
});

fb2k.on('playback:volumeChanged', (data) => {
    volumeSlider.value = data.volume;
});

await initPlayer();
```

## 场景 2：播放列表管理

```javascript
// ========== 加载播放列表 ==========
async function loadPlaylists() {
    const res = await fb2k.invoke('playlist.getAll');
    if (res.success === false) throw new Error(res.error);
    const container = document.getElementById('playlists');
    container.innerHTML = '';
    
    res.playlists.forEach((pl, index) => {
        const item = document.createElement('div');
        item.className = 'playlist-item' + (pl.isActive ? ' active' : '');
        item.textContent = `
            ${pl.name}
        ${pl.trackCount} 首
        `;
        item.onclick = () => switchPlaylist(index);
        container.appendChild(item);
    });
}

// ========== 加载曲目列表（分页） ==========
async function loadTracks(playlist, page = 0) {
    const pageSize = 50;
    const result = await fb2k.invoke('playlist.getTracks', {
        playlist, start: page * pageSize, count: pageSize
    });
    if (result.success === false) throw new Error(result.error);
    
    const container = document.getElementById('track-list');
    if (page === 0) container.innerHTML = '';
    
    result.tracks.forEach(track => {
        const item = document.createElement('div');
        item.className = 'track-item';
        item.textContent = `
            ${track.index + 1}
            ${track.title}
            ${track.artist}
        `;
        item.ondblclick = () => fb2k.invoke('playlist.playTrack', { playlist, index: track.index });
        container.appendChild(item);
    });
}

// ========== 监听播放列表变化 ==========
fb2k.on('playlist:itemsAdded', () => loadTracks(currentPlaylistIndex));
fb2k.on('playlist:itemsRemoved', () => loadTracks(currentPlaylistIndex));
fb2k.on('playlist:created', () => loadPlaylists());
fb2k.on('playlist:removed', () => loadPlaylists());
```

## 场景 3：媒体库搜索与封面获取

```javascript
// ========== 搜索媒体库 ==========
async function searchLibrary(query) {
    const result = await fb2k.invoke('library.search', {
        query, offset: 0, limit: 50
    });
    if (result.success === false) throw new Error(result.error);
    
    for (const track of result.tracks) {
        let coverSrc = 'default-cover.png';
        if (isStaticLocalFile(track.absolutePath)) {
            const artwork = await fb2k.invoke('artwork.getForTrack', {
                path: track.absolutePath, type: 'front'
            });
            if (artwork.success === false) throw new Error(artwork.error);
            if (artwork.available) coverSrc = artwork.dataUrl;
        }
        // 渲染搜索结果...
    }
}

// ========== 搜索语法示例 ==========
searchLibrary('love');                                    // 简单搜索
searchLibrary('artist HAS Beatles');                      // 字段搜索
searchLibrary('artist HAS Beatles AND year GREATER 1968');// 组合搜索

// ========== 获取专辑列表（带封面） ==========
async function loadAlbums() {
    const result = await fb2k.invoke('library.getAlbums', {
        sort: 'year', limit: 30, includeTracks: false
    });
    if (result.success === false) throw new Error(result.error);
    
    for (const album of result.albums) {
        const artwork = await fb2k.invoke('artwork.getForTrack', {
            path: album.firstTrackPath, type: 'front'
        });
        // 渲染专辑卡片...
    }
}
```

## 场景 4：窗口与外观控制

Mica 要求 Windows 11 内部版本 22000 或更高版本，Acrylic 要求内部版本 22621 或更高版本。
要显示窗口材质，页面对应区域的背景须透明。

```javascript
// ========== 窗口控制 ==========
document.getElementById('btn-minimize').onclick = () => fb2k.invoke('window.minimize');
document.getElementById('btn-maximize').onclick = () => fb2k.invoke('window.maximize');
document.getElementById('btn-close').onclick = () => fb2k.invoke('window.close');

// ========== Mica/毛玻璃效果 ==========
async function applyMicaEffect() {
    await fb2k.invoke('window.setMica', { enabled: true });
    // 若要使用 Acrylic，请用下面的调用替换上一行
    // await fb2k.invoke('window.setAcrylic', { enabled: true });
}

// ========== 圆角窗口 (Windows 11) ==========
await fb2k.invoke('window.setCornerPreference', { mode: 'round' });

// ========== 监听窗口状态 ==========
fb2k.on('window:stateChanged', (state) => {
    updateMaximizeButton(state.isMaximized);
});

// 启用“获取焦点”后才会收到焦点事件。
fb2k.on('panel:focus', () => {
    document.body.classList.remove('window-inactive');
});
fb2k.on('panel:blur', () => {
    document.body.classList.add('window-inactive');
});
```

### 标题栏

主窗口启动时没有原生标题栏和标题栏按钮，需要由页面自己绘制。[`<fb-titlebar>`](../components/window.md#fb-titlebar) 与 [`<fb-window-controls>`](../components/window.md#fb-window-controls) 提供可拖动的标题栏以及最小化、最大化和关闭按钮。自绘标题栏用 CSS 标出拖动区域，区域内需要响应点击的元素（如按钮）要设为 `no-drag`。要改用原生边框，调用 [`window.setFrameless`](../api/window.md#window-setframeless) 并传 `frameless: false`。

```css
#titlebar { -webkit-app-region: drag; }
#titlebar button { -webkit-app-region: no-drag; }
```

### 右键菜单

页面没有取消的右键会弹出原生菜单，内容是 foobar2000 主菜单的命令。SDK 组件在自己处理右键的位置已经取消了它。要让某个区域不弹菜单，在该区域的 `contextmenu` 监听里调用 `preventDefault()`。要让整个页面都不弹，在捕获阶段调用。`document` 和 `window` 上的冒泡阶段监听晚于宿主的监听，不起作用。详见 [`ui.showContextMenu`](../api/ui.md#ui-showcontextmenu)。

```javascript
// 播放列表区域右键时不弹原生菜单
document.getElementById('playlist')?.addEventListener('contextmenu', (e) => e.preventDefault());

// 整个页面都不弹原生菜单
document.addEventListener('contextmenu', (e) => e.preventDefault(), { capture: true });
```

## 场景 5：全局快捷键

```javascript
async function registerHotkeys() {
    // C++ 契约：key + action（可选 global），注册成功返回数字 id
    await fb2k.invoke('keyboard.registerHotkey', {
        key: 'Ctrl+Shift+Space',
        action: 'play-pause',
        global: true
    });
    await fb2k.invoke('keyboard.registerHotkey', {
        key: 'Ctrl+Shift+Right',
        action: 'next-track',
        global: true
    });
}

fb2k.on('keyboard:hotkey', async (data) => {
    // 事件载荷：{ id: number, key, action }
    switch (data.action) {
        case 'play-pause': await fb2k.invoke('playback.playOrPause'); break;
        case 'next-track': await fb2k.invoke('playback.next'); break;
    }
});

registerHotkeys();
```

## 场景 6：配置与文件存储

```javascript
const CONFIG_PREFIX = 'myapp.';

async function saveConfig(key, value) {
    await fb2k.invoke('config.set', {
        key: CONFIG_PREFIX + key, value: JSON.stringify(value)
    });
}

async function loadConfig(key, defaultValue = null) {
    const result = await fb2k.invoke('config.get', { key: CONFIG_PREFIX + key });
    if (result.success === false) throw new Error(result.error);
    return typeof result.value === 'string' ? JSON.parse(result.value) : defaultValue;
}

// ========== 文件读写 ==========
async function exportPlaylistToFile() {
    const result = await fb2k.invoke('dialog.saveFile', {
        title: '导出播放列表',
        filters: [{ name: 'JSON 文件', extensions: ['json'] }],
        defaultName: 'playlist-backup.json'
    });
    if (result.success === false) throw new Error(result.error);
    // dialog.saveFile 返回 { canceled, filePath }
    if (!result.canceled) {
        const first = await fb2k.invoke('playlist.getTracks', { count: 500 });
        if (first.success === false) throw new Error(first.error);
        const { tracks, playlistGuid, contentVersion, total } = first;
        if (!playlistGuid) throw new Error('No active playlist');
        while (tracks.length < total) {
            const page = await fb2k.invoke('playlist.getTracks', {
                playlistGuid, start: tracks.length, count: 500
            });
            if (page.success === false) throw new Error(page.error);
            if (page.contentVersion !== contentVersion || !page.count) {
                throw new Error('Playlist changed during export');
            }
            tracks.push(...page.tracks);
        }
        const saved = await fb2k.invoke('file.write', {
            path: result.filePath,
            content: JSON.stringify(tracks, null, 2),
            atomic: true
        });
        if (saved.success === false) throw new Error(saved.error);
    }
}
```

## 场景 7：路径处理与封面获取最佳实践

便携版可能返回以 `file-relative://` 开头的路径。如果宿主无法将路径解析为本地文件，`artwork.getForTrack` 会以 `PERMISSION_DENIED` 失败。

```javascript
const result = await fb2k.invoke('artwork.getForTrack', { path: 'file-relative://Music/song.flac' });
if (result.success === false) console.log(result.code);
```

本地文件请使用 `absolutePath`。

```javascript
const tracks = await fb2k.invoke('playlist.getTracks', { count: 1 });
if (tracks.success === false) throw new Error(tracks.error);
const [track] = tracks.tracks;
if (track?.absolutePath && !track.absolutePath.includes('://')) {
    const artwork = await fb2k.invoke('artwork.getForTrack', {
        path: track.absolutePath
    });
}
```

按播放列表行号获取封面时，可以让宿主解析路径。下例读取活动播放列表的第一行。

```javascript
const artwork = await fb2k.invoke('artwork.getByPlaylistItem', {
    index: 0, type: 'front'
});

// ========== 批量获取封面 ==========
async function loadCoversForTracks(tracks) {
    const batchSize = 5;
    for (let i = 0; i < tracks.length; i += batchSize) {
        const batch = tracks.slice(i, i + batchSize);
        await Promise.all(batch.map(track =>
            fb2k.invoke('artwork.getForTrack', { path: track.absolutePath })
        ));
    }
}
```
