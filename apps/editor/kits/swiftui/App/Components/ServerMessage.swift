import SwiftUI

/// Ce que le serveur a à dire, par-dessus l'écran. `on` : cet écran est celui du dessus.
struct ServerMessage: ViewModifier {
    let on: Bool

    func body(content: Content) -> some View {
        content.alert(
            Text(verbatim: server.message?.title ?? ""),
            // Seuls ses boutons ferment un message.
            isPresented: Binding(get: { on && server.message != nil }, set: { _ in }),
            presenting: server.message
        ) { message in
            if let yes = message.yes {
                Button(role: .destructive) { server.answer(true) } label: { Text(verbatim: yes) }
                Button(role: .cancel) { server.answer(false) } label: { Text(verbatim: "Annuler") }
            } else {
                Button { server.answer(true) } label: { Text(verbatim: "OK") }
            }
        } message: { message in
            if !message.text.isEmpty { Text(verbatim: message.text) }
        }
    }
}
