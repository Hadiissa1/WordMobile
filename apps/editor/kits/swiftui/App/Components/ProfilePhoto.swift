import PhotosUI
import SwiftUI

extension View {
    /// Les initiales du client connecté, ou sa photo. On les touche pour la choisir ou l'enlever.
    func profilePhoto(radius: CGFloat = 0) -> some View { modifier(ProfilePhoto(radius: radius)) }
}

private struct ProfilePhoto: ViewModifier {
    let radius: CGFloat
    @State private var choosing = false
    @State private var chosen: PhotosPickerItem?

    func body(content: Content) -> some View {
        if account.signedIn {
            let photo = account.photo
            content
                .overlay {
                    if let photo {
                        AsyncImage(url: photo) { $0.resizable().scaledToFill() } placeholder: { Color.clear }
                            .clipShape(RoundedRectangle(cornerRadius: radius))
                            .allowsHitTesting(false)
                            .accessibilityHidden(true)
                    }
                }
                .tap(label: photo == nil ? "Choisir votre photo" : "Retirer votre photo") {
                    if photo == nil {
                        // Sans cela, choisir la même photo une deuxième fois ne ferait rien.
                        chosen = nil
                        choosing = true
                    } else {
                        account.removePhoto()
                    }
                }
                .photosPicker(isPresented: $choosing, selection: $chosen, matching: .images)
                .onChange(of: chosen) {
                    guard let item = chosen else { return }
                    choosing = false
                    account.keepPhoto { (try? await item.loadTransferable(type: Data.self)).flatMap(small) }
                }
        } else {
            content
        }
    }
}

/// Coupe au milieu, réduit, et laisse de côté ce que le téléphone écrit dans une photo (lieu, date).
private func small(_ data: Data) -> Data? {
    guard let whole = UIImage(data: data), whole.size.width > 0, whole.size.height > 0 else { return nil }
    let side: CGFloat = 400
    let scale = side / min(whole.size.width, whole.size.height)
    let size = CGSize(width: whole.size.width * scale, height: whole.size.height * scale)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).jpegData(withCompressionQuality: 0.85) { _ in
        whole.draw(in: CGRect(x: (side - size.width) / 2, y: (side - size.height) / 2, width: size.width, height: size.height))
    }
}
