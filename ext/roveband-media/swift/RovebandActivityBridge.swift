// What the Rust module calls to show the stream as a Live Activity: one update that starts the activity or changes
// it, and an end. ActivityKit has only a Swift API, so this is built into a static library by build.rs and called
// through C. Below iOS 16.2, or with Live Activities turned off, every call does nothing.
import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Starts the activity with `json` (`RovebandActivityAttributes.ContentState`), or updates the running one.
@_cdecl("roveband_activity_update")
public func rovebandActivityUpdate(_ json: UnsafePointer<CChar>) {
    #if canImport(ActivityKit)
    guard #available(iOS 16.2, *) else { return }
    let data = Data(String(cString: json).utf8)
    guard let state = try? JSONDecoder().decode(RovebandActivityAttributes.ContentState.self, from: data) else { return }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    let content = ActivityContent(state: state, staleDate: nil)
    if let running = Activity<RovebandActivityAttributes>.activities.first {
        Task { await running.update(content) }
    } else {
        _ = try? Activity.request(attributes: RovebandActivityAttributes(), content: content, pushType: nil)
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
