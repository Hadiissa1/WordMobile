import AuthenticationServices
import UIKit

private struct Placed: Decodable {
    let id: String
    let number: String
    let pay_url: String?
}

private struct Payment: Decodable {
    let status: String
}

/// La commande et son paiement.
@MainActor
final class Orders {
    private var sending = false
    private var checking = false
    /// Garde la clé d'une commande restée sans réponse : la renvoyer ne la double pas.
    private var last: (key: String, body: Data)?
    /// Ce que l'écran fait une fois la commande payée.
    private var done: (() -> Void)?
    private let page = PayPage()

    /// Envoie la commande, la fait payer si le serveur prend les cartes, puis
    /// `done`. Si elle ne part pas ou n'est pas payée, l'écran et le panier
    /// restent. `later` : le client paie à la livraison. `details` : son nom,
    /// son adresse, ce qu'il a répondu.
    func send(later: Bool = false, details: KeyValuePairs<String, String> = [:], done: @escaping () -> Void) {
        guard server.isOn else { return done() }
        guard !sending else { return }
        sending = true
        server.run {
            await self.order(later, details, done)
            self.sending = false
        }
    }

    private func order(_ later: Bool, _ details: KeyValuePairs<String, String>, _ done: @escaping () -> Void) async {
        let bought = cart.lines.filter { $0.quantity > 0 }
        let cents = { (amount: Double) in Int((amount * 100).rounded()) }
        var order: [String: Any] = [
            "lines": bought.map { line in
                var sent: [String: Any] = ["title": line.title, "quantity": line.quantity]
                if let option = line.option { sent["option"] = option }
                return sent
            },
            "later": later,
            "details": details.map { ["label": $0.key, "text": $0.value] },
            "shown_cents": bought.reduce(cents(fees)) { $0 + cents(amountOf($1.price)) * $1.quantity },
            "back": "\(PayPage.scheme)://paid",
        ]
        let body = (try? JSONSerialization.data(withJSONObject: order, options: .sortedKeys)) ?? Data()
        let key = last?.body == body ? last?.key ?? UUID().uuidString : UUID().uuidString
        last = (key, body)
        order["key"] = key
        let answer = await server.ask("POST", "/orders", order)
        guard let placed = answer.read(Placed.self) else {
            await server.say("Commande non envoyée", answer.error)
            return
        }
        if let address = placed.pay_url, let url = URL(string: address) {
            self.done = done
            saved["paying"] = ["id": placed.id, "number": placed.number]
            await page.show(url)
            await checkPayment()
            return
        }
        last = nil
        saved["placed"] = placed.number
        done()
        server.refresh()
    }

    /// Un paiement laissé en route (page fermée, application arrêtée) : son
    /// résultat, dès qu'on revient.
    func checkPayment() async {
        guard !checking, let paying = saved["paying"] as? [String: String], let id = paying["id"], let number = paying["number"] else { return }
        checking = true
        let status = await server.ask("GET", "/orders/\(id)").read(Payment.self)?.status
        checking = false
        // Entre-temps, une autre commande a pu partir.
        guard let status, status != "unpaid", saved["paying"] as? [String: String] == paying else { return }
        let next = done
        done = nil
        saved["paying"] = nil
        if status == "expired" { return }
        last = nil
        saved["placed"] = number
        if let next { next() } else { cart.clear() }
        server.refresh()
        if next == nil { await server.say("Merci !", "Votre commande nº \(number) est enregistrée.") }
    }

    /// « Commande nº 1042 » dessiné, au numéro de la commande qui vient de partir.
    func placed(_ text: String) -> String {
        guard let number = saved["placed"] as? String, let drawn = text.range(of: #"\d+"#, options: .regularExpression) else { return text }
        return text.replacingCharacters(in: drawn, with: number)
    }
}

/// La page de paiement, dans une fenêtre que le client peut fermer. Elle se
/// ferme seule quand la page ramène à l'application.
@MainActor
private final class PayPage: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let scheme = "mobileapp"
    private var opened: ASWebAuthenticationSession?
    private var waiting: CheckedContinuation<Void, Never>?

    func show(_ url: URL) async {
        await withCheckedContinuation { next in
            waiting = next
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: Self.scheme) { _, _ in
                Task { @MainActor in self.closed() }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = true
            opened = session
            if !session.start() { closed() }
        }
    }

    private func closed() {
        waiting?.resume()
        waiting = nil
        opened = nil
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.compactMap(\.keyWindow).first ?? ASPresentationAnchor()
    }
}

@MainActor let orders = Orders()
