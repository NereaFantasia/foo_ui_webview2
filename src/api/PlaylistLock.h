#pragma once
// PlaylistLock.h - 往播放列表写曲目的端点在目标列表上锁时共用的判定与失败信封。
//
// playlist.* 的写操作、library.addToPlaylist、queue.addPaths、playback.playPath 与
// playback.playPaths 都答这一个形状：code LOCKED，details 为 { playlist, isLocked: true }。
// 端点动手前按 BlockedOperations 查这次要做的操作，被拦下才拒绝，与 foobar2000 自带界面一致，
// 例如关掉「保持排序」的自动播放列表带锁，但允许重排。掩码放行后，锁仍可拒绝具体的一次改动，
// 端点再按核心的返回值判定。
#include "api/ApiResult.h"
#include "api/ErrorEnvelope.h"

#include <cstddef>
#include <cstdint>

// 页面经 API 改动这张列表时被拦下的操作，取 playlist_lock::filter_* 位，一般就是锁的过滤掩码。
// 影子列表与 __webview_restore__ 列表的锁放行曲目的增删、重排与替换，这是留给宿主自己写入的，
// 页面的这几类改动一律拦下。在主线程调用
std::uint32_t BlockedOperations(size_t playlist);

inline bool OperationBlocked(size_t playlist, std::uint32_t operations) {
    return (BlockedOperations(playlist) & operations) != 0;
}

// 页面经 playlist.lock 加的锁。foobar2000 不保存组件装上的锁，所以插件按列表 GUID 把锁存进
// 配置，启动时重装。用户经主菜单 视图 > WebView2 UI > 解锁播放列表 解除。都在主线程调用
namespace page_lock {

enum class Outcome { Done, ForeignLock, Failed };

// 列表已带页面锁时换成新的掩码；带其他组件的锁时答 ForeignLock
Outcome Lock(size_t playlist, std::uint32_t operations);
// 列表没有锁时答 Done；锁不是页面加的时答 ForeignLock
Outcome Unlock(size_t playlist);
bool Owns(size_t playlist);

}  // namespace page_lock

// api 只进日志行（[FailureEnvelope] 的 api= 字段），不进信封。
inline api::Failure PlaylistLocked(size_t playlistIndex, const char* api = "playlist.*") {
    FailureHook::LogSync(api, ApiErrorCode::LOCKED, "Playlist is locked", true);
    return api::Fail("Playlist is locked", ApiErrorCode::LOCKED,
                     {{"details", nlohmann::json{{"playlist", playlistIndex}, {"isLocked", true}}}});
}
