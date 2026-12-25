# 媒体容器测试样本

样本于 2026-10-01 使用本机 FFmpeg 8.1.2 合成：0.4 秒的 32×24 蓝色视频、25 fps、48 kHz 双声道静音 AAC，以及一条人工字幕。没有用户素材。

- `av-subtitle.mp4`：H.264、AAC、mov_text，音轨语言为 jpn。
- `av-subtitle.mkv`：从 MP4 复制音视频，字幕转 SubRip，并附加 `caption.srt`，附件名称为 fixture.txt、MIME 为 text/plain。

- `chapters.m4a`、`chapters.mka`：1.5 秒的 48 kHz 单声道静音 AAC，按 `chapters.ffmeta` 写入三章（0–0.5、0.5–1、1–1.5 秒，标题 Alpha、Beta、第三章）。FFmpeg 给 MP4 同时写 QuickTime 章节轨与 Nero `chpl`；MKA 从 M4A 复制音频与章节。

用 ffprobe 同版本核对：两文件均有三条媒体轨，MKV 另有一份附件；MP4 时长 0.400 秒，MKV 为 0.421 秒（保留 AAC 时间信息）。`test_media_fixtures.cpp` 固定这些预期值。产品与容器单元测试运行时均不调用 FFmpeg。

`vui-avc.mp4`、`vui-hevc.mp4`（2026-12-08）：0.4 秒的无声视频，分别为 H.264 High 8-bit 与 HEVC Main 10。色彩只经编码器参数写进码流 VUI（BT.709；BT.2020、PQ、BT.2020 非恒定亮度），文件里没有 `colr`；`btrt` 的平均码率为 0。ffprobe 报的码率为 16840 与 3260 bit/s，等于样本总字节数除以轨道时长。

`subtitles.mkv`、`subtitles.mp4`（2026-12-08）：2 秒的 32×24 无声视频，字幕来自 `subtitles-source.srt`（含中文行）。MKV 的轨道 2 是 SubRip、轨道 3 是 ffmpeg 由同一份 SRT 转出的 ASS；MP4 的轨道 2 是 mov_text。`subtitles-mkv.srt`、`subtitles-mkv.ass` 与 `subtitles-mp4.srt` 是 ffmpeg 从样本导出的字幕，`media.readSubtitleTrack` 的输出应与之逐字节相同。

`mcp/tests/e2e-media-read.mjs` 另用 FFmpeg 在临时目录生成大于 2 MiB 的可播放 MP4，验证浏览器分段与 seek。该实机套件需要包含 libx264 的 FFmpeg，可用环境变量 `FB2K_E2E_FFMPEG` 指定可执行文件路径；未设置时从 PATH 查找。生成文件随本次测试清理，不接触用户媒体。

生成命令：

```powershell
ffmpeg -nostdin -y -f lavfi -i 'color=c=blue:s=32x24:r=25:d=0.4' -f lavfi -i 'anullsrc=r=48000:cl=stereo' -i caption.srt -map 0:v -map 1:a -map 2:s -t 0.4 -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 32k -c:s mov_text -metadata:s:a:0 language=jpn -movflags +faststart av-subtitle.mp4
ffmpeg -nostdin -y -i av-subtitle.mp4 -map 0 -c:v copy -c:a copy -c:s srt -attach caption.srt -metadata:s:t mimetype=text/plain -metadata:s:t filename=fixture.txt av-subtitle.mkv
ffprobe -v error -show_streams -show_format -of json av-subtitle.mp4
ffprobe -v error -show_streams -show_format -of json av-subtitle.mkv
ffmpeg -nostdin -y -f lavfi -i 'anullsrc=r=48000:cl=mono' -f ffmetadata -i chapters.ffmeta -map 0:a -map_metadata 1 -map_chapters 1 -t 1.5 -c:a aac -b:a 32k chapters.m4a
ffmpeg -nostdin -y -i chapters.m4a -map 0:a -map_chapters 0 -c:a copy -write_crc32 0 chapters.mka
ffprobe -v error -show_chapters -show_streams -of compact chapters.m4a
ffprobe -v error -show_chapters -show_streams -of compact chapters.mka
ffmpeg -nostdin -y -f lavfi -i "color=c=blue:s=32x24:r=25:d=0.4" -c:v libx264 -pix_fmt yuv420p -x264-params "colorprim=bt709:transfer=bt709:colormatrix=bt709" vui-avc.mp4
ffmpeg -nostdin -y -f lavfi -i "color=c=blue:s=64x64:r=25:d=0.4" -c:v libx265 -pix_fmt yuv420p10le -x265-params "colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc" -tag:v hvc1 vui-hevc.mp4
ffprobe -v error -select_streams v:0 -show_entries stream=color_range,color_space,color_transfer,color_primaries,bit_rate -of compact vui-avc.mp4
ffprobe -v error -select_streams v:0 -show_entries stream=color_range,color_space,color_transfer,color_primaries,bit_rate -of compact vui-hevc.mp4
ffmpeg -nostdin -y -i subtitles-source.srt source.ass
ffmpeg -nostdin -y -f lavfi -i "color=c=blue:s=32x24:r=25:d=2" -i subtitles-source.srt -i source.ass -map 0:v -map 1:s -map 2:s -t 2 -c:v libx264 -pix_fmt yuv420p -c:s:0 srt -c:s:1 ass -metadata:s:s:0 language=zho subtitles.mkv
ffmpeg -nostdin -y -f lavfi -i "color=c=blue:s=32x24:r=25:d=2" -i subtitles-source.srt -map 0:v -map 1:s -t 2 -c:v libx264 -pix_fmt yuv420p -c:s mov_text subtitles.mp4
ffmpeg -nostdin -y -i subtitles.mkv -map 0:s:0 -c:s copy subtitles-mkv.srt -map 0:s:1 -c:s copy subtitles-mkv.ass
ffmpeg -nostdin -y -i subtitles.mp4 -map 0:s:0 -c:s srt subtitles-mp4.srt
ffmpeg -nostdin -y -f lavfi -i "testsrc2=size=64x48:rate=24" -t 3 -c:v libx264 -preset veryfast -g 12 -keyint_min 12 -bf 2 -pix_fmt yuv420p keyframes.mp4
ffmpeg -nostdin -y -i keyframes.mp4 -c copy keyframes.mkv
ffmpeg -nostdin -i keyframes.mp4 -c copy -f matroska pipe:1 > keyframes-nocues.mkv
ffmpeg -nostdin -y -f lavfi -i "testsrc2=size=64x48:rate=24" -t 3 -c:v libvpx-vp9 -g 12 -deadline realtime keyframes.webm
ffmpeg -nostdin -y -i keyframes.mp4 -c copy -movflags frag_keyframe+empty_moov keyframes-fragmented.mp4
ffprobe -v error -select_streams v:0 -show_entries packet=pts_time,size,flags,data_hash -show_data_hash CRC32 -of csv=p=0 keyframes.mp4   # 带 K 标志的行去掉标志，存为 keyframes.mp4.keyframes.csv；其余三份同理
```

关键帧样本：`keyframes.mp4` 有 B 帧，ffmpeg 为它写了编辑列表（media_time 为两帧）；`keyframes-nocues.mkv` 写到管道，没有 Cues；`keyframes.webm` 的 VP9 轨没有 CodecPrivate。`*.keyframes.csv` 每行是 ffprobe 给出的关键帧显示时间、字节数与包数据的 CRC32，`test_media_fixtures.cpp` 与实机套件按它核对 `media.getKeyframes`。

两份章节样本的 ffprobe 结果：三章起止与标题如上，M4A 另有一条 data 类型的章节文本轨；`test_media_fixtures.cpp` 固定章节起止、标题与轨道类型。
