import SwiftUI

enum EnterEffect {
    case fade, fadeUp, slideUp, scaleIn, slideLeft, slideRight, dropIn, flipIn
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

    /// Monte et descend doucement tant qu'il est affiché.
    func floating(_ timing: MotionToken) -> some View {
        modifier(Floating(timing: timing))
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
            .rotation3DEffect(.degrees(hidden && effect == .flipIn ? 80 : 0), axis: (x: 1, y: 0, z: 0))
            .offset(hidden ? distance : .zero)
            .onAppear {
                withAnimation(timing.animation.delay(Double(delay) / 1000)) { shown = true }
            }
    }

    private var distance: CGSize {
        switch effect {
        case .fadeUp: CGSize(width: 0, height: 16)
        case .slideUp: CGSize(width: 0, height: 900)
        case .slideLeft: CGSize(width: 40, height: 0)
        case .slideRight: CGSize(width: -40, height: 0)
        case .dropIn: CGSize(width: 0, height: -40)
        case .fade, .scaleIn, .flipIn: .zero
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

private struct Floating: ViewModifier {
    let timing: MotionToken
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var up = false

    func body(content: Content) -> some View {
        content
            .offset(y: up ? -8 : 0)
            .onAppear {
                guard !still else { return }
                withAnimation(timing.animation.repeatForever(autoreverses: true)) { up = true }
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
