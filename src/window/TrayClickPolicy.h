#pragma once
#include <cstdint>
#include <string>
#include <string_view>
#include "window/MenuActionContract.h"

namespace tray_click {
// How left clicks are handled. Event sends the page events at once. Native runs
// a host action. While the double click has its own action, a native click waits
// one double-click interval so that a double click can replace it. Otherwise the
// click runs at once and the double click that follows runs nothing more.
enum class Action { Event, Native };
enum class Input { Down, Up, DoubleClick };
struct Timer {
    std::uintptr_t id = 0;
    std::uint64_t generation = 0;
    std::uint64_t deadline = 0;
};

// Whether `action` may be set for `gesture` (the declared tokens of
// tray.setClickAction). Window and playback actions fit every gesture; `event`
// fits the click and the double click, `followClick` only the double click and
// `none` only the middle click.
inline bool IsActionAllowed(std::string_view gesture, std::string_view action) {
    const bool native = action == "toggleMainWindow" || action == "showMainWindow" ||
        menu_action::PlaybackActionFromString(std::string(action)).has_value();
    if (gesture == "click") return native || action == "event";
    if (gesture == "doubleClick") return native || action == "event" || action == "followClick";
    if (gesture == "middleClick") return native || action == "none";
    return false;
}

class Policy {
public:
    void SetAction(Action action) { ResetGesture(); action_ = action; }
    Action GetAction() const { return action_; }
    // In Native mode, a double click that cancels the pending click runs its own
    // action instead of one click action.
    void SetDoubleDistinct(bool distinct) { ResetGesture(); doubleDistinct_ = distinct; }
    bool DoubleDistinct() const { return doubleDistinct_; }
    void Created() { created_ = true; }
    void Destroyed() {
        ResetGesture();
        created_ = false;
        action_ = Action::Event;
        doubleDistinct_ = false;
    }
    void Rebuilding() { ResetGesture(); created_ = false; }
    // Returns the number of click actions to run now. When a distinct double
    // click cancels the pending click, returns 0 and sets *doubleClick instead.
    unsigned Handle(Input input, std::uint64_t now, unsigned interval, bool* doubleClick = nullptr) {
        if (doubleClick) *doubleClick = false;
        if (!created_) {
            if (input == Input::Up) { down_ = false; residualUp_ = false; }
            return 0;
        }
        if (action_ == Action::Event) {
            down_ = input != Input::Up;
            if (input == Input::Up) residualUp_ = false;
            return 0;
        }
        if (residualUp_) {
            if (input == Input::Up) residualUp_ = false;
            return 0;
        }
        if (input == Input::Down) { down_ = true; return 0; }
        if (input == Input::DoubleClick) {
            down_ = false;
            residualUp_ = true;
            // A click is pending only while the double click is distinct.
            if (!pending_.id) return 0;
            CancelPending();
            if (doubleClick) *doubleClick = true;
            return 0;
        }
        if (!down_) return 0;
        down_ = false;
        if (!doubleDistinct_) return 1;
        const unsigned previous = pending_.id ? 1 : 0;
        // Each arm gets a different native timer id, including within one mode generation.
        if (++nextTimer_ == 0) ++nextTimer_;
        pending_ = {nextTimer_, generation_, now + interval};
        return previous;
    }
    unsigned Expire(Timer timer, std::uint64_t now) {
        if (!created_ || action_ != Action::Native || !timer.id ||
            timer.id != pending_.id || timer.generation != generation_ || now < pending_.deadline) return 0;
        CancelPending();
        return 1;
    }
    Timer Pending() const { return pending_; }
    void CancelPending() { pending_ = {}; }
private:
    void ResetGesture() {
        residualUp_ = residualUp_ || down_;
        down_ = false;
        ++generation_;
        CancelPending();
    }
    Action action_ = Action::Event;
    bool doubleDistinct_ = false;
    bool created_ = false;
    bool down_ = false;
    bool residualUp_ = false;
    std::uint64_t generation_ = 1;
    std::uintptr_t nextTimer_ = 0;
    Timer pending_;
};
}
