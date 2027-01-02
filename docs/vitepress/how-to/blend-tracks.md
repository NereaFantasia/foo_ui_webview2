# Blend one track into the next

Fade out the end of one song as the next song fades in. The example makes a four-second transition for each suitable pair in a playlist. If track A lasts three minutes, you start hearing B at 176 seconds. Four seconds later the player returns to B's original audio without repeating its opening.

This feature is experimental. For a standard crossfade, enable Crossfader in foobar2000's DSP Manager. To control the mix with the code below, turn off Crossfader first. Otherwise the player rejects the mix with `incompatible-chain`. You can leave foobar2000's built-in Skip Silence enabled. It can shorten long stretches of silence within the mix.

## Try three tracks {#try-it}

1. Pick three local stereo tracks from different albums, each at least 12 seconds long and all at the same sample rate (for example, 44.1 kHz). Put them in one playlist in the order you want to hear them. With an empty playback queue and no active `jitQueue` or `jitSession`, choose Default playback order and turn off Stop after current and Crossfader.
2. Create an `sdk` folder next to the theme's `index.html` and [copy the SDK's `bridge.global.js` into it](./load-sdk.md#without-a-bundler). Put these two lines before `</body>`. If the page already loads the first script, add only the second line. Run the example in just one window.
3. Save the full JavaScript block as `blend.js` next to `index.html`. [Enable the developer tools](./dev-server.md#open-the-developer-tools), reload the theme, press F12 and select Console. **Now play the first track from the playlist.** The script listens for each track to start.

```html
<script src="./sdk/bridge.global.js"></script>
<script type="module" src="./blend.js"></script>
```

```js
const seconds = 4;

async function readClip(track, start, end) {
    const pcm = await fb.audio.decodePcm(track.handle, { start, end, replayGain: true });
    try {
        return pcm.toAudioBuffer();
    } finally {
        pcm.release();
    }
}

function mix(tail, head) {
    const context = new OfflineAudioContext(2, tail.length, tail.sampleRate);

    function fade(buffer, start, end) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        const volume = context.createGain();
        volume.gain.setValueAtTime(start, 0);
        volume.gain.linearRampToValueAtTime(end, tail.duration);
        source.connect(volume).connect(context.destination);
        source.start();
    }

    fade(tail, 1, 0);
    fade(head, 0, 1);
    return context.startRendering();
}

async function blendNext(track) {
    if (!track.playlistGuid || track.index == null) return;
    if (fb.unwrap(await fb.player.getOrder()).orderName !== 'default') return;
    if (fb.unwrap(await fb.player.getStopAfterCurrent()).enabled) return;
    if (fb.unwrap(await fb.queue.getCount()).hasItems) return;

    const page = fb.unwrap(await fb.playlist.getTracks(track.playlistGuid, track.index, 2));
    const [a, b] = page.tracks;
    if (!b || a.handle !== track.handle) return;
    if (a.album && a.album === b.album && a.albumArtist === b.albumArtist) return;
    for (const song of [a, b]) {
        if (!/^file(?:-relative)?:\/\//i.test(song.path) || song.duration < 3 * seconds) return;
    }

    const leaveAt = a.duration - seconds;
    const tail = await readClip(a, leaveAt, a.duration);
    const head = await readClip(b, 0, seconds);
    if (tail.numberOfChannels !== 2 || head.numberOfChannels !== 2) {
        console.warn(`Skipping ${tail.numberOfChannels} → ${head.numberOfChannels} channels. Both tracks must be stereo.`);
        return;
    }
    if (tail.sampleRate !== head.sampleRate) {
        console.warn(`Skipping ${tail.sampleRate} Hz → ${head.sampleRate} Hz. Choose tracks with the same sample rate.`);
        return;
    }

    const buffer = await mix(tail, head);
    const splice = await fb.audio.createSplice(buffer, {
        from: { path: a.handle, leaveAt },
        to: { path: b.handle, enterAt: seconds },
    });
    const pair = `${a.index + 1} → ${b.index + 1}`;
    console.log(pair, splice.state);
    const { warnings } = await splice.finished;
    console.log(pair, splice.state, warnings);
}

function report(error) {
    console.warn(error.reason ?? error.code ?? error.name, error.message ?? error.error);
}

let previous = fb.audio.getSplice().then(splice => splice?.finished).catch(report);
fb.on('playback:trackChanged', track => {
    previous = previous.then(() => blendNext(track)).catch(report);
});
```

`1 → 2 pending` means the player accepted the first mix. At `1 → 2 finished []`, the player has returned to the second track with no warnings at either join. You should then see `2 → 3 pending` and `2 → 3 finished []`. The last track has no successor, so it plays to the end.

If you don't see `pending`, enter `typeof window.fb?.audio?.createSplice` in the console. For `"undefined"`, check the script path and update the SDK in your theme. For `"function"`, check [when the script skips a mix](#when-to-skip) and restart the first track. If the player reports an unknown method named `audio.getSpliceState` or `audio.beginSplice`, update the WebView2 UI component in foobar2000.

## How the mix works {#how-it-works}

1. **Read two clips.** `readClip` reads only the last four seconds of A and the first four of B. Using `track.handle` also selects the right track in a cue sheet. foobar2000 adjusts playback volume according to its ReplayGain settings. Both [`decodePcm`](../sdk/audio.md#decodepcm-path-options) calls pass `replayGain: true` to avoid a sudden change in volume. `toAudioBuffer()` makes an editable copy, so `release()` in the `finally` block can free the original buffer immediately.
2. **Mix in the page.** `OfflineAudioContext` computes the result without playing a second copy through the page. It uses the channel count, length and sample rate of A's tail. Both clips start together. The two calls to `fade` turn A down from 1 to 0 and B up from 0 to 1. To try another fade curve, edit `mix`.
3. **Submit early.** [`createSplice`](../sdk/audio.md#createsplice) tells the player to start the mix at `leaveAt` seconds into A and resume B at `enterAt` seconds. The displayed track changes halfway through the mix by default. The player decodes ahead, so waiting until you hear the end of A can result in `too-late`.
4. **Wait for the end of the mix.** When the display changes to B, two seconds of the mix may still remain. The script uses `previous` to wait for `finished` on the A → B transition before processing B's track change. After a reload, [`getSplice()`](../sdk/audio.md#getsplice) finds any transition still in progress. If a transition fails, `catch` logs the cause and lets the next track try again.

## When to skip a mix {#when-to-skip}

Skip the submission to let foobar2000 play the tracks normally.

- **An album playing in order.** The recording may already flow from one track to the next. To preserve that join, the example skips pairs with the same nonempty album title and the same album artist.
- **Either song is shorter than three times the transition.** A long transition would cover too much of the song. If you set `seconds` to 6, use tracks at least 18 seconds long.
- **Different decoded sample rates or a track that isn't stereo.** The example skips these pairs. With foobar2000's Default output in shared mode, you can mix tracks at different rates. Decode B's clip with `sampleRate: tail.sampleRate` and pass [`allowRateChange: true`](../sdk/audio.md#createsplice) to `createSplice`. Both tracks must still be stereo.
- **An uncertain next track.** The first queued track plays next in any playback order. With an empty queue, turn off Playback Follows Cursor and use Default or Repeat (playlist). Default uses the next row. Repeat (playlist) also wraps from the last row to the first if the playlist has at least two tracks. Skip the transition when Stop after current is on. The example handles only Default order with an empty queue.
- **Online tracks whose audio is not ready.** You can combine local and online tracks. Both must have a known duration and support seeking. During the mix, the player must quickly read the rest of A, then open B and read its start. Before submitting, make sure the streaming service has cached A from `leaveAt` to the end and B from the start to just past `enterAt`. Check that it can answer range requests immediately. Otherwise, playback may pause. In a test with a 1-second output buffer, an 800 ms delay in B’s first response stalled playback by about 250 ms. If you cannot check the cache, wait until both downloads finish before submitting. The example handles only local files.
- **DSD sources.** Transitions do not support DSF, DFF or SACD ISO, even when the decoder converts DSD to PCM. Let the tracks play normally. DVD-Audio ISO remains untested.

The mix must fit in 64 MiB. Only one transition can be scheduled at a time. During playback, `WebView2 UI transitions` appears under Active DSPs. It disappears when playback stops. See [SpliceError](../sdk/audio.md#spliceerror) for other messages.

## When the listener uses playback controls {#controls}

The transition starts when the player begins processing the mix, which can be slightly before you hear it. The table assumes the player has finished preparing A → B. Seeking during preparation makes submission fail with `seek`.

| Action | Before the transition starts | Once it has started |
| --- | --- | --- |
| Put C first in the queue | The transition ends with `next-changed`. C plays after A | B plays through, then C. If the player has yet to take B, the queue shows B ahead of C |
| Press Next | Switch immediately | If the player has put B first in the queue, start B from the beginning and leave the rest of the queue intact |
| Press Previous or play a specific track | Switch immediately | Switch immediately and withdraw any B the player queued for the transition |
| Stop | Stop immediately | Stop immediately |
| Seek | Keep the transition if the target is before the cut. Seeking to or past it aborts with `seek` | While A is displayed, seeking back before the cut lets the mix start again. Seeking to or past the cut or seeking while B is displayed ends the mix and plays from the target |
| Pause and resume | Keep waiting for the cut | Continue the mix |

If the listener removes B after the player puts it first, the mix fades out at the track change and the actual next track plays from the start. To try cancelling a mix, run the following code in the same window's console when you see `pending`. A result of `true` means cancellation succeeded and `finished` rejects with an `AbortError`. Once the mix has started, the call returns `false` and playback continues.

```js
const splice = await fb.audio.getSplice();
if (splice) console.log(await splice.cancel());
```

Play counts depend on the position within each track. If the switch occurs before one third of A, A gets no play count. If the mix returns to B past the 60-second mark, B earns a play count soon afterwards.
