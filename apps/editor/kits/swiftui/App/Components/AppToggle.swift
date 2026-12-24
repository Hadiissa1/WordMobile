import SwiftUI

/// Cœur et signet se remplissent ; lecture et pause s'échangent.
enum ToggleKind {
    case heart, bookmark, play, pause

    var off: String {
        switch self {
        case .heart: "heart"
        case .bookmark: "bookmark"
        case .play: "play.fill"
        case .pause: "pause.fill"
        }
    }

    var on: String {
        switch self {
        case .heart: "heart.fill"
        case .bookmark: "bookmark.fill"
        case .play: "pause.fill"
        case .pause: "play.fill"
        }
    }

    var fills: Bool { self == .heart || self == .bookmark }
}

/// Icône qui bascule au toucher. Sans `on`, elle garde elle-même son état.
struct AppToggle: View {
    let kind: ToggleKind
    let label: String
    var size: CGFloat = 24
    var color: Color?
    var press: MotionToken?
    var on: Binding<Bool>?
    @State private var own = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let state = on ?? $own
        let active = state.wrappedValue
        AppIcon(
            active ? kind.on : kind.off,
            size: size,
            color: active && kind.fills ? AppColors.of(scheme).primary : color
        )
        .tap(press: press, label: label) { state.wrappedValue.toggle() }
        .accessibilityAddTraits(active ? .isSelected : [])
    }
}
