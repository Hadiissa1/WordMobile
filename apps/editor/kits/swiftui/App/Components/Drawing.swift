import SwiftUI

/// Une forme, dans le repère du dessin.
enum DrawShape {
    /// Tracé écrit comme en SVG.
    case line(String, fill: Color? = nil, stroke: Color? = nil, strokeWidth: CGFloat = 2, opacity: Double = 1)
    /// Texte ; `y` est sa ligne de base.
    case label(
        String, x: CGFloat, y: CGFloat, size: CGFloat, anchor: UnitPoint = .leading,
        fill: Color? = nil, stroke: Color? = nil, strokeWidth: CGFloat = 2, opacity: Double = 1
    )
}

/// Dessin vectoriel : des formes dans un repère de `width` × `height`.
struct Drawing: View {
    let alt: String
    let width: CGFloat
    let height: CGFloat
    let shapes: [DrawShape]
    var maxWidth: CGFloat?

    var body: some View {
        Canvas { context, size in
            context.scaleBy(x: size.width / width, y: size.height / height)
            for shape in shapes { draw(shape, context) }
        }
        .aspectRatio(width / height, contentMode: .fit)
        .frame(maxWidth: maxWidth)
        .frame(maxWidth: .infinity)
        .accessibilityElement()
        .accessibilityLabel(alt)
        .accessibilityAddTraits(.isImage)
    }

    private func draw(_ shape: DrawShape, _ parent: GraphicsContext) {
        var context = parent
        switch shape {
        case let .line(d, fill, stroke, strokeWidth, opacity):
            context.opacity = opacity
            let path = Path(svg: d)
            if let fill { context.fill(path, with: .color(fill)) }
            if let stroke {
                let style = StrokeStyle(lineWidth: strokeWidth, lineCap: .round, lineJoin: .round)
                context.stroke(path, with: .color(stroke), style: style)
            }
        case let .label(text, x, y, size, anchor, fill, stroke, strokeWidth, opacity):
            context.opacity = opacity
            func at(_ dx: CGFloat, _ dy: CGFloat, _ color: Color) {
                let drawn = context.resolve(Text(verbatim: text).font(AppText.family(size)).foregroundStyle(color))
                let box = drawn.measure(in: CGSize(width: 10_000, height: 10_000))
                let top = y - drawn.firstBaseline(in: box)
                let left = x - box.width * anchor.x
                context.draw(drawn, in: CGRect(origin: CGPoint(x: left + dx, y: top + dy), size: box))
            }
            // Le contour d'un texte : le même texte, posé tout autour.
            if let stroke {
                let r = strokeWidth / 2
                for i in 0..<12 {
                    let angle = Double(i) * .pi / 6
                    at(r * cos(angle), r * sin(angle), stroke)
                }
            }
            if let fill { at(0, 0, fill) }
        }
    }
}

extension Path {
    /// Lit un tracé SVG : les commandes M, L, H, V, C, S, Q, T, A et Z.
    init(svg: String) {
        self.init()
        var reader = SvgReader(svg)
        var command: Character = "M"
        var at = CGPoint.zero
        var start = CGPoint.zero
        /// Dernier point de contrôle, et la famille de courbe qui l'a posé.
        var control: (point: CGPoint, kind: Character)?
        while let next = reader.command() {
            command = next ?? (command == "M" ? "L" : command == "m" ? "l" : command)
            let relative = command.isLowercase
            let origin = relative ? at : .zero
            func point() -> CGPoint? {
                guard let x = reader.number(), let y = reader.number() else { return nil }
                return CGPoint(x: origin.x + x, y: origin.y + y)
            }
            func mirror(_ kind: Character) -> CGPoint {
                guard let control, control.kind == kind else { return at }
                return CGPoint(x: 2 * at.x - control.point.x, y: 2 * at.y - control.point.y)
            }
            var used: (CGPoint, Character)?
            switch Character(command.uppercased()) {
            case "M":
                guard let p = point() else { return }
                move(to: p)
                (at, start) = (p, p)
            case "L":
                guard let p = point() else { return }
                addLine(to: p)
                at = p
            case "H":
                guard let x = reader.number() else { return }
                at.x = origin.x + x
                addLine(to: at)
            case "V":
                guard let y = reader.number() else { return }
                at.y = origin.y + y
                addLine(to: at)
            case "C":
                guard let a = point(), let b = point(), let p = point() else { return }
                addCurve(to: p, control1: a, control2: b)
                (at, used) = (p, (b, "C"))
            case "S":
                let a = mirror("C")
                guard let b = point(), let p = point() else { return }
                addCurve(to: p, control1: a, control2: b)
                (at, used) = (p, (b, "C"))
            case "Q":
                guard let a = point(), let p = point() else { return }
                addQuadCurve(to: p, control: a)
                (at, used) = (p, (a, "Q"))
            case "T":
                let a = mirror("Q")
                guard let p = point() else { return }
                addQuadCurve(to: p, control: a)
                (at, used) = (p, (a, "Q"))
            case "A":
                guard let rx = reader.number(), let ry = reader.number(), let turn = reader.number(),
                      let large = reader.flag(), let sweep = reader.flag(), let p = point()
                else { return }
                addArc(from: at, to: p, rx: abs(rx), ry: abs(ry), turn: turn * .pi / 180, large: large, sweep: sweep)
                at = p
            case "Z":
                closeSubpath()
                at = start
            default:
                return
            }
            control = used.map { (point: $0.0, kind: $0.1) }
        }
    }

    /// Arc d'ellipse de SVG, tracé comme un arc de cercle déformé.
    private mutating func addArc(
        from a: CGPoint, to b: CGPoint, rx: CGFloat, ry: CGFloat, turn: CGFloat, large: Bool, sweep: Bool
    ) {
        guard rx > 0, ry > 0, a != b else {
            addLine(to: b)
            return
        }
        let (dx, dy) = ((a.x - b.x) / 2, (a.y - b.y) / 2)
        // Dans un repère où l'ellipse est un cercle de rayon 1.
        var x = (cos(turn) * dx + sin(turn) * dy) / rx
        var y = (-sin(turn) * dx + cos(turn) * dy) / ry
        let far = x * x + y * y
        let grow = max(1, far.squareRoot())
        (x, y) = (x / grow, y / grow)
        let near = min(1, far)
        let k = (large == sweep ? -1 : 1) * ((1 - near) / near).squareRoot()
        let center = CGPoint(x: k * y, y: -k * x)
        let from = atan2(y - center.y, x - center.x)
        let to = atan2(-y - center.y, -x - center.x)
        let place = CGAffineTransform(translationX: (a.x + b.x) / 2, y: (a.y + b.y) / 2)
            .rotated(by: turn)
            .scaledBy(x: rx * grow, y: ry * grow)
        addArc(
            center: center, radius: 1, startAngle: .radians(from), endAngle: .radians(to),
            clockwise: !sweep, transform: place
        )
    }
}

private struct SvgReader {
    private let text: [Character]
    private var i = 0

    init(_ text: String) {
        self.text = Array(text)
    }

    private mutating func skip() {
        while i < text.count, text[i] == " " || text[i] == "," || text[i].isNewline { i += 1 }
    }

    /// La commande suivante ; `.some(nil)` si la précédente continue, `nil` à la fin.
    mutating func command() -> Character?? {
        skip()
        guard i < text.count else { return nil }
        guard text[i].isLetter else { return .some(nil) }
        i += 1
        return .some(text[i - 1])
    }

    mutating func number() -> CGFloat? {
        skip()
        let from = i
        var dot = false
        if i < text.count, text[i] == "-" || text[i] == "+" { i += 1 }
        while i < text.count {
            if text[i] == ".", !dot {
                dot = true
            } else if text[i] == "e" || text[i] == "E" {
                if i + 1 < text.count, text[i + 1] == "-" || text[i + 1] == "+" { i += 1 }
                dot = true
            } else if !("0"..."9").contains(text[i]) {
                break
            }
            i += 1
        }
        return Double(String(text[from..<i])).map { CGFloat($0) }
    }

    /// 0 ou 1, parfois collé au nombre suivant.
    mutating func flag() -> Bool? {
        skip()
        guard i < text.count, text[i] == "0" || text[i] == "1" else { return nil }
        i += 1
        return text[i - 1] == "1"
    }
}
