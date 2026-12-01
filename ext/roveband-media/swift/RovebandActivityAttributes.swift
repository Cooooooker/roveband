// The Live Activity's data, built into both the app (which starts and updates it) and the widget extension (which
// draws it): the two must agree on it exactly, or the Dynamic Island cannot decode what the app sends.
#if canImport(ActivityKit)
import ActivityKit
import Foundation

@available(iOS 16.1, *)
struct RovebandActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// The station's name.
        var name: String
        /// Its city and country, in the app's language.
        var place: String
        /// The track the station names, when it does.
        var track: String?
        /// "onAir", "waiting" (connecting, reconnecting, buffering), "error" or "paused".
        var state: String
        /// The state in the app's language.
        var label: String
        /// The station's cover colors (`#rrggbb`): paper, ink and highlight.
        var paper: String
        var ink: String
        var highlight: String
    }
}
#endif
