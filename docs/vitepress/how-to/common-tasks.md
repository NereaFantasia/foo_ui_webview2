# Common tasks

The examples use the native bridge `fb2k`. Supply the DOM elements, UI update functions and playlist selection state used by each example. Equivalent typed methods are provided in the [SDK](/sdk/namespaces) under the `fb.*` namespace.

## Scenario 1: build a player UI

```javascript
// ========== Helper: static local file? ==========
function isStaticLocalFile(path) {
    if (!path) return false;
    if (path.startsWith('http://') || path.startsWith('https://')) return false;
    if (path.startsWith('cdda://')) return false;
    return true;
}

// ========== Initialize player state ==========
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

// ========== Transport buttons ==========
document.getElementById('btn-play').onclick = () => fb2k.invoke('playback.playOrPause');
document.getElementById('btn-prev').onclick = () => fb2k.invoke('playback.previous');
document.getElementById('btn-next').onclick = () => fb2k.invoke('playback.next');

// ========== Seek bar ==========
progressBar.onclick = async (e) => {
    const rect = progressBar.getBoundingClientRect();
    const percent = (e.clientX - rect.left) / rect.width;
    const current = await fb2k.invoke('playback.getCurrentTrack');
    if (current.success === false) throw new Error(current.error);
    if (current.track) await fb2k.invoke('playback.setPosition', { position: percent * current.track.duration });
};

// ========== Volume ==========
volumeSlider.oninput = async (e) => {
    await fb2k.invoke('playback.setVolume', { volume: parseInt(e.target.value) });
};

// ========== Events ==========
let currentDuration = 0; // playback:time carries only the playback position

fb2k.on('playback:trackChanged', async (track) => {
    currentDuration = track.duration;
    updateTrackInfo(track);
    const artwork = await fb2k.invoke('artwork.getCurrent');
    if (artwork.success === false) throw new Error(artwork.error);
    if (artwork.available) document.getElementById('cover').src = artwork.dataUrl;
});

fb2k.on('playback:stateChanged', (data) => updatePlayButton(data.state === 'playing'));

fb2k.on('playback:time', (data) => {
    if (currentDuration <= 0) return; // Duration is 0 when the length is unknown
    const percent = (data.position / currentDuration) * 100;
    document.getElementById('progress-fill').style.width = percent + '%';
});

fb2k.on('playback:volumeChanged', (data) => {
    volumeSlider.value = data.volume;
});

await initPlayer();
```

## Scenario 2: playlist management

```javascript
// ========== Load playlists ==========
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
        ${pl.trackCount} tracks
        `;
        item.onclick = () => switchPlaylist(index);
        container.appendChild(item);
    });
}

// ========== Load tracks (paged) ==========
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

// ========== Playlist change events ==========
fb2k.on('playlist:itemsAdded', () => loadTracks(currentPlaylistIndex));
fb2k.on('playlist:itemsRemoved', () => loadTracks(currentPlaylistIndex));
fb2k.on('playlist:created', () => loadPlaylists());
fb2k.on('playlist:removed', () => loadPlaylists());
```

## Scenario 3: library search and artwork

```javascript
// ========== Search the media library ==========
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
        // Render search results...
    }
}

// ========== Query syntax examples ==========
searchLibrary('love');                                    // simple search
searchLibrary('artist HAS Beatles');                      // field search
searchLibrary('artist HAS Beatles AND year GREATER 1968');// combined search

// ========== Album list with covers ==========
async function loadAlbums() {
    const result = await fb2k.invoke('library.getAlbums', {
        sort: 'year', limit: 30, includeTracks: false
    });
    if (result.success === false) throw new Error(result.error);
    
    for (const album of result.albums) {
        const artwork = await fb2k.invoke('artwork.getForTrack', {
            path: album.firstTrackPath, type: 'front'
        });
        // Render album cards...
    }
}
```

## Scenario 4: window and appearance

Mica requires Windows 11 build 22000 or later. Acrylic requires build 22621 or later.
Keep the page background transparent wherever the window backdrop should show through.

```javascript
// ========== Window chrome ==========
document.getElementById('btn-minimize').onclick = () => fb2k.invoke('window.minimize');
document.getElementById('btn-maximize').onclick = () => fb2k.invoke('window.maximize');
document.getElementById('btn-close').onclick = () => fb2k.invoke('window.close');

// ========== Mica / acrylic ==========
async function applyMicaEffect() {
    await fb2k.invoke('window.setMica', { enabled: true });
    // To use Acrylic instead, replace the call above with this one.
    // await fb2k.invoke('window.setAcrylic', { enabled: true });
}

// ========== Rounded corners (Windows 11) ==========
await fb2k.invoke('window.setCornerPreference', { mode: 'round' });

// ========== Window state events ==========
fb2k.on('window:stateChanged', (state) => {
    updateMaximizeButton(state.isMaximized);
});

// Focus events require Grab Focus.
fb2k.on('panel:focus', () => {
    document.body.classList.remove('window-inactive');
});
fb2k.on('panel:blur', () => {
    document.body.classList.add('window-inactive');
});
```

### Title bar

The main window starts without a native title bar or caption buttons, so the page draws its own. [`<fb-titlebar>`](../components/window.md#fb-titlebar) and [`<fb-window-controls>`](../components/window.md#fb-window-controls) provide a draggable title bar with minimize, maximize and close buttons. A custom title bar marks its drag area with CSS, and elements inside that area that take clicks need `no-drag`. To use the native frame instead, call [`window.setFrameless`](../api/window.md#window-setframeless) with `frameless: false`.

```css
#titlebar { -webkit-app-region: drag; }
#titlebar button { -webkit-app-region: no-drag; }
```

### Right-click menu

A right-click that the page does not cancel opens a native menu with the foobar2000 main menu commands. SDK components already cancel it where they handle the right-click themselves. To keep the menu out of an area, call `preventDefault()` in a `contextmenu` listener on that area. To keep it off the whole page, call it in the capture phase. Bubble-phase listeners on `document` and `window` run after the host's listener and have no effect. See [`ui.showContextMenu`](../api/ui.md#ui-showcontextmenu) for details.

```javascript
// No native menu over the playlist area
document.getElementById('playlist')?.addEventListener('contextmenu', (e) => e.preventDefault());

// No native menu anywhere on the page
document.addEventListener('contextmenu', (e) => e.preventDefault(), { capture: true });
```

## Scenario 5: global hotkeys

```javascript
async function registerHotkeys() {
    // C++ contract: key + action (optional global); returns numeric id on success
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
    // Event payload: { id: number, key, action }
    switch (data.action) {
        case 'play-pause': await fb2k.invoke('playback.playOrPause'); break;
        case 'next-track': await fb2k.invoke('playback.next'); break;
    }
});

registerHotkeys();
```

## Scenario 6: config and file storage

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

// ========== File read/write ==========
async function exportPlaylistToFile() {
    const result = await fb2k.invoke('dialog.saveFile', {
        title: 'Export playlist',
        filters: [{ name: 'JSON files', extensions: ['json'] }],
        defaultName: 'playlist-backup.json'
    });
    if (result.success === false) throw new Error(result.error);
    // dialog.saveFile returns { canceled, filePath }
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

## Scenario 7: path handling and artwork best practices

Portable installations can return `file-relative://` paths. If the host cannot resolve the path to a local file, `artwork.getForTrack` fails with `PERMISSION_DENIED`.

```javascript
const result = await fb2k.invoke('artwork.getForTrack', { path: 'file-relative://Music/song.flac' });
if (result.success === false) console.log(result.code);
```

For local files, pass `absolutePath` instead.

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

For a playlist row, let the host resolve the path. This example reads the first row of the active playlist.

```javascript
const artwork = await fb2k.invoke('artwork.getByPlaylistItem', {
    index: 0, type: 'front'
});

// ========== Batch cover loading ==========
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
