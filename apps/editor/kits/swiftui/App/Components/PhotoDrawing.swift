import SwiftUI

/// Une forme d'un dessin d'exemple ; les couleurs sont en RRVVBBAA.
struct PhotoShape {
    let path: String
    var fill: UInt32?
    var stroke: UInt32?
    var width: CGFloat = 1
    var opacity: Double = 1
}

/// Dessin d'exemple d'une photo, dans un repère de 100 × 100.
struct PhotoDrawingData {
    /// Mots qui l'appellent, sans accents ni majuscules.
    let words: String
    /// Dégradé du fond.
    let sky: [UInt32]
    /// Le dessin remplit le cadre ; sinon il y tient en entier.
    var scene = false
    let shapes: [PhotoShape]

    /// Celui qui correspond à la description d'une photo.
    static func of(_ alt: String) -> PhotoDrawingData? {
        let words = alt.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil).lowercased()
        return photos.first { words.range(of: $0.words, options: .regularExpression) != nil }
    }
}

/// Dessin d'exemple, tant que la vraie photo manque.
struct PhotoDrawing: View {
    let drawing: PhotoDrawingData

    var body: some View {
        Canvas { context, size in
            let colors = drawing.sky.map { Color(rgba: $0) }
            context.fill(
                Path(CGRect(origin: .zero, size: size)),
                with: .linearGradient(
                    Gradient(colors: colors),
                    startPoint: CGPoint(x: size.width * 0.25, y: 0),
                    endPoint: CGPoint(x: size.width * 0.75, y: size.height)
                )
            )
            let side: CGFloat = drawing.scene ? 100 : 116
            let k = drawing.scene ? max(size.width, size.height) / side : min(size.width, size.height) / side
            context.translateBy(x: size.width / 2, y: size.height / 2)
            context.scaleBy(x: k, y: k)
            context.translateBy(x: -50, y: -50)
            for shape in drawing.shapes {
                var layer = context
                layer.opacity = shape.opacity
                let path = Path(svg: shape.path)
                if let fill = shape.fill { layer.fill(path, with: .color(Color(rgba: fill))) }
                if let stroke = shape.stroke {
                    let style = StrokeStyle(lineWidth: shape.width, lineCap: .round, lineJoin: .round)
                    layer.stroke(path, with: .color(Color(rgba: stroke)), style: style)
                }
            }
        }
    }
}
