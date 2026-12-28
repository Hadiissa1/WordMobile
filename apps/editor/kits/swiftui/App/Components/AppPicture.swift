import SwiftUI

/// Image : une adresse, ou une photo du dossier `Photos`. Sans l'une ni
/// l'autre, une photo d'exemple ou un emplacement coloré.
struct AppPicture: View {
    let alt: String
    var src: String?
    var fit = ContentMode.fill
    var ink: Color?
    var box = BoxStyle()
    var press: MotionToken?
    var action: (() -> Void)?
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        if action != nil || press != nil {
            picture.tap(press: press, label: alt) { action?() }
        } else {
            picture.accessibilityElement().accessibilityLabel(alt).accessibilityAddTraits(.isImage)
        }
    }

    private var picture: some View {
        content
            .frame(minHeight: 48)
            .box(box, color: Color(rgba: 0x80808029), minHeight: 48)
            .clipShape(RoundedRectangle(cornerRadius: box.radius ?? 0))
    }

    /// `photos/pizza.jpg` : une image livrée avec l'application.
    private func photo(_ src: String?) -> UIImage? {
        guard let src, src.hasPrefix("photos/") else { return nil }
        return UIImage(named: String(src.dropFirst(7)))
    }

    /// La photo d'exemple qui correspond à la description.
    private var sample: UIImage? {
        let words = alt.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil).lowercased()
        return photo(samples.first { words.range(of: $0.words, options: .regularExpression) != nil }?.src)
    }

    @ViewBuilder
    private var content: some View {
        if let photo = photo(src) {
            Color.clear.overlay { Image(uiImage: photo).resizable().aspectRatio(contentMode: fit) }
        } else if let src, let url = URL(string: src) {
            // L'image remplit sa boîte sans jamais l'agrandir.
            Color.clear.overlay {
                AsyncImage(url: url) { phase in
                    if let image = phase.image {
                        image.resizable().aspectRatio(contentMode: fit)
                    } else if phase.error != nil {
                        missing
                    }
                }
            }
        } else {
            missing
        }
    }

    @ViewBuilder
    private var missing: some View {
        if let sample {
            Color.clear.overlay { Image(uiImage: sample).resizable().aspectRatio(contentMode: fit) }
        } else {
            empty
        }
    }

    private var empty: some View {
        let color = ink ?? AppColors.of(scheme).muted
        return VStack(spacing: 4) {
            AppIcon("photo", size: 28, color: color)
            if (box.width ?? 100) >= 100 {
                Text(verbatim: alt)
                    .appText(AppText.caption)
                    .foregroundStyle(color)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
            }
        }
    }
}
