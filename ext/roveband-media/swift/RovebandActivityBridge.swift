// What the Rust module calls to show the stream as a Live Activity: one update that starts the activity or changes
// it, and an end. ActivityKit has only a Swift API, so this is built into a static library by build.rs and called
// through C. Below iOS 16.2, or with Live Activities turned off, every call does nothing.
import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif
#if canImport(UIKit)
import UIKit
#endif

/// How long a paused or failed stream stays on the lock screen, as the app shows it ("paused" 10 min, "error" 1 min).
/// The system keeps the card that long after it ends: the app's own timer stops while iOS suspends it.
private let lingers: [String: Double] = ["paused": 600, "error": 60]

#if canImport(UIKit)
private var endsOnTermination = false

/// An activity outlives its app: swiping away a playing app would leave the card saying it plays. A running app (one
/// that plays in the background) hears the termination, so the card ends with it.
private func endOnTermination() {
    guard !endsOnTermination else { return }
    endsOnTermination = true
    NotificationCenter.default.addObserver(forName: UIApplication.willTerminateNotification, object: nil, queue: nil) { _ in
        rovebandActivityEnd(0)
    }
}
#endif

/// Starts the activity with `json` (`RovebandActivityAttributes.ContentState`), or updates the running one.
@_cdecl("roveband_activity_update")
public func rovebandActivityUpdate(_ json: UnsafePointer<CChar>) {
    #if canImport(ActivityKit)
    guard #available(iOS 16.2, *) else { return }
    let data = Data(String(cString: json).utf8)
    guard let state = try? JSONDecoder().decode(RovebandActivityAttributes.ContentState.self, from: data) else { return }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    #if canImport(UIKit)
    endOnTermination()
    #endif
    let content = ActivityContent(state: state, staleDate: nil)
    let activities = Activity<RovebandActivityAttributes>.activities
    let linger = lingers[state.state]
    if let running = activities.first(where: { $0.activityState == .active }) {
        Task {
            // A pause or a failure ends the activity at once and leaves its card up a while, timed by the system.
            if let linger {
                await running.end(content, dismissalPolicy: .after(Date().addingTimeInterval(linger)))
            } else {
                await running.update(content)
            }
        }
        return
    }
    // Paused or failed with nothing running: the ended card is already up, timed; starting another would flash it.
    if linger != nil && !activities.isEmpty { return }
    // Playing again after a pause: the ended card still showing goes first, so the lock screen never shows two.
    Task.detached {
        for ended in activities { await ended.end(nil, dismissalPolicy: .immediate) }
        guard let started = try? Activity.request(attributes: RovebandActivityAttributes(), content: content, pushType: nil) else { return }
        if let linger { await started.end(content, dismissalPolicy: .after(Date().addingTimeInterval(linger))) }
    }
    #endif
}

/// Ends every activity of the app, the last state shown for `linger` seconds (0: gone at once). The app also calls it
/// as it starts: an activity outlives its app, so one left by a run that was killed is cleared.
@_cdecl("roveband_activity_end")
public func rovebandActivityEnd(_ linger: Double) {
    #if canImport(ActivityKit)
    guard #available(iOS 16.2, *) else { return }
    let policy: ActivityUIDismissalPolicy = linger > 0 ? .after(Date().addingTimeInterval(linger)) : .immediate
    let activities = Activity<RovebandActivityAttributes>.activities
    guard !activities.isEmpty else { return }
    // Waits for ActivityKit, so an end called as the app quits is done before the process goes.
    let done = DispatchSemaphore(value: 0)
    Task.detached {
        for activity in activities {
            await activity.end(nil, dismissalPolicy: policy)
        }
        done.signal()
    }
    _ = done.wait(timeout: .now() + 2)
    #endif
}
