import SwiftUI

enum EnterEffect {
    case fade, fadeUp, slideUp, scaleIn
}

extension View {
    /// Animation d'apparition. `delay` est en millisecondes.
    func enter(_ effect: EnterEffect, _ timing: MotionToken, delay: Int = 0) -> some View {
        modifier(Enter(effect: effect, timing: timing, delay: delay))
    }

    /// Bloc de chargement : l'opacité va et vient tant qu'il est affiché.
    func pulse(_ timing: MotionToken) -> some View {
        modifier(Pulse(timing: timing))
    }

    /// Zone à toucher. Elle rétrécit un peu sous le doigt si `press` est donné.
    /// `label` est lu quand le contenu ne suffit pas.
    @ViewBuilder
    func tap(press: MotionToken? = nil, label: String? = nil, action: @escaping () -> Void = {}) -> some View {
        let button = Button(action: action) { self.contentShape(Rectangle()) }
            .buttonStyle(PressStyle(press: press))
        if let label {
            button.accessibilityLabel(label)
        } else {
            button
        }
    }

    /// Zone à toucher qui contient elle-même des boutons : ils passent d'abord.
    func tapAround(action: @escaping () -> Void = {}) -> some View {
        contentShape(Rectangle())
            .onTapGesture(perform: action)
            .accessibilityAction(.default, action)
    }
}

private struct Enter: ViewModifier {
    let effect: EnterEffect
    let timing: MotionToken
    let delay: Int
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var shown = false

    func body(content: Content) -> some View {
        let hidden = !shown && !still
        content
            .opacity(hidden && effect != .slideUp ? 0 : 1)
            .scaleEffect(hidden && effect == .scaleIn ? 0.9 : 1)
            .offset(y: hidden ? distance : 0)
            .onAppear {
                withAnimation(timing.animation.delay(Double(delay) / 1000)) { shown = true }
            }
    }

    private var distance: CGFloat {
        switch effect {
        case .fadeUp: 16
        case .slideUp: 900
        case .fade, .scaleIn: 0
        }
    }
}

private struct Pulse: ViewModifier {
    let timing: MotionToken
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var dim = false

    func body(content: Content) -> some View {
        content
            .opacity(dim ? 0.45 : 1)
            .onAppear {
                guard !still else { return }
                withAnimation(timing.animation.repeatForever(autoreverses: true)) { dim = true }
            }
    }
}

struct PressStyle: ButtonStyle {
    let press: MotionToken?
    @Environment(\.accessibilityReduceMotion) private var still

    func makeBody(configuration: Configuration) -> some View {
        let down = configuration.isPressed
        configuration.label
            .opacity(down && press == nil ? 0.7 : 1)
            .scaleEffect(down && press != nil && !still ? 0.97 : 1)
            .animation(press?.animation, value: down)
    }
}
