// The Live Activity on the lock screen and in the Dynamic Island: the station as a record in its own cover colors,
// its name and place, and the stream's state in the app's colors (sage on air, amber while waiting for sound, red on a
// failure). A Live Activity draws only when the app updates it, so nothing here moves on its own.
import ActivityKit
import SwiftUI
import WidgetKit

@main
struct RovebandWidgets: WidgetBundle {
    var body: some Widget {
        RovebandLiveActivity()
    }
}

/// The app's dark theme, which the lock screen card and the island sit on.
private enum Palette {
    static let card = Color(hex: "#101f22")
    static let foreground = Color(hex: "#e9eee5")
    static let muted = Color(hex: "#a6b6ab")
    static let onAir = Color(hex: "#bedc9e")
    static let waiting = Color(hex: "#ffb86d")
    static let failed = Color(hex: "#ff9894")

    static func state(_ state: String) -> Color {
        switch state {
        case "onAir": return onAir
        case "waiting": return waiting
        case "error": return failed
        default: return muted
        }
    }
}

struct RovebandLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RovebandActivityAttributes.self) { context in
            LockScreenCard(state: context.state)
                .activityBackgroundTint(Palette.card)
                .activitySystemActionForegroundColor(Palette.foreground)
        } dynamicIsland: { context in
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Record(state: s, side: 52).padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    StateMark(state: s).padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(s.name).font(.headline).foregroundStyle(Palette.foreground).lineLimit(1)
                        Text(s.track ?? s.place).font(.subheadline).foregroundStyle(Palette.muted).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if s.track != nil {
                        Text(s.place).font(.caption).foregroundStyle(Palette.muted).lineLimit(1)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.leading, 4)
                    }
                }
            } compactLeading: {
                Record(state: s, side: 22)
            } compactTrailing: {
                Image(systemName: s.state == "error" ? "exclamationmark" : "dot.radiowaves.left.and.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Palette.state(s.state))
                    .accessibilityLabel(s.label)
            } minimal: {
                Record(state: s, side: 22)
            }
            .keylineTint(Palette.state(s.state))
        }
    }
}

private struct LockScreenCard: View {
    let state: RovebandActivityAttributes.ContentState

    var body: some View {
        HStack(spacing: 14) {
            Record(state: state, side: 56)
            VStack(alignment: .leading, spacing: 3) {
                Text(state.name).font(.headline).foregroundStyle(Palette.foreground).lineLimit(1)
                Text(state.track ?? state.place).font(.subheadline).foregroundStyle(Palette.muted).lineLimit(1)
                StateMark(state: state)
            }
            Spacer(minLength: 0)
        }
        .padding(16)
    }
}

/// The dot and the state's name, as the app's status mark shows them.
private struct StateMark: View {
    let state: RovebandActivityAttributes.ContentState

    var body: some View {
        HStack(spacing: 5) {
            Circle().fill(Palette.state(state.state)).frame(width: 7, height: 7)
            Text(state.label).font(.caption.weight(.medium)).foregroundStyle(Palette.state(state.state)).lineLimit(1)
        }
    }
}

/// The station as a record: its cover's paper with ink grooves, a highlight arc, and a ring in the state's color.
private struct Record: View {
    let state: RovebandActivityAttributes.ContentState
    let side: CGFloat

    var body: some View {
        let ink = Color(hex: state.ink)
        ZStack {
            Circle().fill(Color(hex: state.paper))
            ForEach(1..<5) { i in
                Circle()
                    .stroke(ink.opacity(0.35), lineWidth: max(0.5, side / 80))
                    .frame(width: side * (0.3 + 0.16 * CGFloat(i)), height: side * (0.3 + 0.16 * CGFloat(i)))
            }
            Circle()
                .trim(from: 0.05, to: 0.3)
                .stroke(Color(hex: state.highlight), style: StrokeStyle(lineWidth: max(1, side / 24), lineCap: .round))
                .frame(width: side * 0.62, height: side * 0.62)
            Circle().fill(ink).frame(width: side * 0.12, height: side * 0.12)
            Circle()
                .stroke(Palette.state(state.state), lineWidth: max(1.5, side / 26))
                .opacity(state.state == "paused" ? 0 : 0.9)
        }
        .frame(width: side, height: side)
        .accessibilityHidden(true)
    }
}

private extension Color {
    init(hex: String) {
        var value: UInt64 = 0
        Scanner(string: hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))).scanHexInt64(&value)
        self.init(
            red: Double((value >> 16) & 0xff) / 255,
            green: Double((value >> 8) & 0xff) / 255,
            blue: Double(value & 0xff) / 255
        )
    }
}
