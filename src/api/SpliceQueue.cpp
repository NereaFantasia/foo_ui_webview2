#include "pch.h"
#include "api/SplicePlan.h"
#include "api/SplicePrepare.h"
#include "api/ApiConstants.h"
#include "callbacks/QueueCallback.h"

namespace splice_pcm {
namespace {

bool writingQueue = false;
using QueueItems = std::vector<Reservation<metadb_handle_ptr, GUID>::Item>;

QueueItems ReadQueue() {
    auto pl = playlist_manager_v5::get();
    pfc::list_t<t_playback_queue_item> items;
    pl->queue_get_contents(items);
    QueueItems queue;
    queue.reserve(items.get_count());
    const auto count = pl->get_playlist_count();
    for (const auto& item : items) {
        const auto guid = item.m_playlist < count ? pl->playlist_get_guid(item.m_playlist) : GUID{};
        queue.push_back({item.m_handle, guid, item.m_item});
    }
    return queue;
}

void WriteQueue(const QueueItems& queue) {
    auto pl = playlist_manager_v5::get();
    pfc::vartoggle_t guard(writingQueue, true);
    QueueBroadcastSuppressor suppressor("unknown");
    pl->queue_flush();
    for (const auto& entry : queue) {
        const auto list = pl->find_playlist_by_guid(entry.playlist);
        if (list != pfc::infinite_size && entry.row < pl->playlist_get_item_count(list))
            pl->queue_add_item_playlist(list, entry.row);
        else pl->queue_add_item(entry.track);
    }
}

}  // namespace

bool WritingQueue() { return writingQueue; }

void Withdraw(Plan& p) {
    if (!p.reservation.ticket) return;
    auto queue = ReadQueue();
    if (!p.reservation.Withdraw(queue)) return;
    if (p.reservation.following) {
        WriteQueue(queue);
    } else {
        pfc::vartoggle_t guard(writingQueue, true);
        playlist_manager::get()->queue_remove_mask(pfc::bit_array_one(0));
    }
}

metadb_handle_ptr NextItem(Plan& p, bool bind) {
    auto pl = playlist_manager_v5::get();
    // 核心优先取队首，即使 A 已经移出歌单或光标停在其他曲目上
    if (pl->queue_get_count()) {
        const auto queue = ReadQueue();
        p.reservation.Observe(queue);
        if (queue.empty()) return {};
        const auto& first = queue.front();
        if (bind) {
            p.nextPlaylist = first.playlist;
            p.nextRow = first.row;
        }
        return first.track;
    }
    if (p.reservation.ticket) return {};
    if (config_object::g_get_data_bool_simple(standard_config_objects::bool_playback_follows_cursor, false)) {
        if (bind) {
            throw Failure{End::NextMismatch, "Playback Follows Cursor is enabled and the queue is empty. "
                "Turn off Playback Follows Cursor or queue the track in to.path first."};
        }
        return {};
    }
    size_t list = 0, row = 0;
    if (!pl->get_playing_item_location(&list, &row) || pl->playlist_get_item_handle(list, row) != p.from) return {};
    const auto next = NextPlaylistRow(pl->playback_order_get_active(), row, pl->playlist_get_item_count(list));
    if (!next) return {};
    if (bind) {
        p.nextPlaylist = pl->playlist_get_guid(list);
        p.nextRow = *next;
    } else if (p.nextPlaylist != pl->playlist_get_guid(list) || p.nextRow != *next) return {};
    return pl->playlist_get_item_handle(list, *next);
}

static bool PlaceFirst(Plan& p) {
    auto pl = playlist_manager_v5::get();
    auto queue = ReadQueue();
    if (!queue.empty() && queue.front().track == p.to) return true;

    // 排序后重新查 B 的行号。原行已被删除时仍可用计划持有的 handle 排队
    const auto list = pl->find_playlist_by_guid(p.nextPlaylist);
    auto row = p.nextRow;
    metadb_handle_ptr item;
    const bool located = list != pfc::infinite_size &&
        ((row < pl->playlist_get_item_count(list) && pl->playlist_get_item_handle(item, list, row) && item == p.to) ||
         pl->playlist_find_item(list, p.to, row));
    p.reservation.Place(queue, {p.to, located ? p.nextPlaylist : GUID{}, located ? row : SIZE_MAX});
    if (p.next != Successor::Open || queue.size() > ApiLimits::MAX_QUEUE_ITEMS) {
        p.reservation.ticket.reset();
        return p.next == Successor::Taken;
    }
    WriteQueue(queue);
    return ReadQueue() == queue;
}

void CheckNext(Plan& p, bool stop) {
    if (p.next != Successor::Open || p.end != End::Active) return;
    const bool expected = !stop && NextItem(p, false) == p.to;
    const auto decide = [&] { return NextStep(p.phase, p.next, stop, expected, p.reservation.placed); };
    auto action = decide();
    // 读队列时 DSP 可能已切入，只有 Waiting 的比较交换能决定是否还来得及取消
    if (action == NextAction::Abort) {
        if (p.AbortWaiting(End::NextChanged)) return;
        action = decide();
    }
    if (action == NextAction::Fade || (action == NextAction::Place && !PlaceFirst(p))) {
        // 改接原生下一首时归还队列。此后用户再排同一行也不属于这个计划
        if (SelectNext(p.next, Successor::Original)) Withdraw(p);
    }
}

}  // namespace splice_pcm
