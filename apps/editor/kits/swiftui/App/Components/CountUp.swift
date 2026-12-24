import SwiftUI

/// Texte dont le nombre défile de zéro à sa valeur. `delay` est en millisecondes.
struct CountUp: View {
    let text: String
    let timing: MotionToken
    var delay = 0
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var progress = 0.0

    var body: some View {
        Counting(text: text, progress: still ? 1 : progress)
            .monospacedDigit()
            .accessibilityLabel(text)
            .onAppear {
                withAnimation(.easeOut(duration: timing.duration).delay(Double(delay) / 1000)) {
                    progress = 1
                }
            }
    }
}

private struct Counting: View, Animatable {
    let text: String
    var progress: Double

    var animatableData: Double {
        get { progress }
        set { progress = newValue }
    }

    var body: some View {
        Text(verbatim: count(text, at: progress))
    }
}

/// Le premier nombre à la part `p` de sa valeur ; espaces, virgule et unité restent.
private func count(_ text: String, at p: Double) -> String {
    guard p < 1, let range = text.range(of: #"[0-9]([0-9\s.,]*[0-9])?"#, options: .regularExpression) else {
        return text
    }
    let found = text[range]
    let digits = found.filter { ("0"..."9").contains($0) }
    guard digits.count <= 15, let value = Double(digits) else { return text }
    var decimals = 0
    if let end = found.range(of: #"[.,][0-9]{1,2}$"#, options: .regularExpression) {
        decimals = found[end].count - 1
    }
    var left = String(Int((value * max(0, p)).rounded()))
    left = String(repeating: "0", count: max(0, decimals + 1 - left.count)) + left
    var out = ""
    for char in found.reversed() {
        guard let last = left.last else { break }
        if ("0"..."9").contains(char) {
            out.insert(last, at: out.startIndex)
            left.removeLast()
        } else {
            out.insert(char, at: out.startIndex)
        }
    }
    return text.replacingCharacters(in: range, with: out)
}
