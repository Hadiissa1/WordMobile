import Foundation

private struct Profile: Codable {
    let email: String
    let name: String
    var photo: String?
}

private struct PastOrder: Codable {
    let number: String
    let status: String
    let total_cents: Int
    let currency: String
    let created_at: String
}

private struct Entered: Decodable {
    let token: String
    let account: Profile
}

private struct Known: Decodable {
    let account: Profile
    let orders: [PastOrder]
}

/// Le client connecté ; certaines méthodes changent un texte du dessin en le sien.
@MainActor
final class Account {
    private static let statuses = [
        "pending": "Reçue",
        "processing": "Paiement en cours",
        "paid": "Payée",
        "shipped": "Envoyée",
        "cancelled": "Annulée",
    ]
    private var busy = false

    private func kept<T: Decodable>(_ name: String, _ type: T.Type) -> T? {
        guard server.isOn, let data = saved[name] as? Data else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
    private var mine: Profile? { kept("account", Profile.self) }
    var signedIn: Bool { mine != nil }
    /// L'adresse de sa photo de profil, s'il en a une.
    var photo: URL? { server.photo(mine?.photo).flatMap { URL(string: $0) } }
    private var ownName: String {
        guard let mine else { return "" }
        return mine.name.isEmpty ? mine.email : mine.name
    }

    /// Ses commandes, de la plus récente à la plus ancienne.
    var orders: [Item] {
        (kept("orders", [PastOrder].self) ?? []).map { order in
            Item(
                id: "commande-\(order.number)",
                title: "Commande nº \(order.number)",
                price: written(order.total_cents, order.currency),
                detail: "\(Self.statuses[order.status] ?? order.status), passée le \(day(order.created_at))"
            )
        }
    }

    private func day(_ created: String) -> String {
        let reader = ISO8601DateFormatter()
        reader.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let date = reader.date(from: created) else { return created }
        let writer = DateFormatter()
        writer.locale = Locale(identifier: "fr_FR")
        writer.dateFormat = "d MMMM"
        return writer.string(from: date)
    }

    /// Relit la clé du client dans le trousseau, avant d'afficher l'application.
    func restore() {
        server.onSignedOut = { account.forget() }
        server.session = Vault.read()
    }

    private func hold(_ key: String?) {
        server.session = key
        Vault.write(key)
    }

    private func keep(_ profile: Profile) {
        saved["account"] = try? JSONEncoder().encode(profile)
    }

    /// Oublie le client sur ce téléphone.
    func forget() {
        saved["account"] = nil
        saved["orders"] = nil
        hold(nil)
    }

    /// Relit le compte et ses commandes.
    func refresh() async {
        guard server.isOn, let key = server.session else { return }
        guard let known = await server.ask("GET", "/account").read(Known.self), server.session == key else { return }
        keep(known.account)
        saved["orders"] = try? JSONEncoder().encode(known.orders)
    }

    private func enter(_ path: String, _ form: [String: Any], _ done: () -> Void) async {
        let answer = await server.ask("POST", path, form)
        guard let entered = answer.read(Entered.self) else {
            await server.say(answer.error.isEmpty ? "Le serveur a mal répondu." : answer.error)
            return
        }
        saved["orders"] = nil
        hold(entered.token)
        keep(entered.account)
        await refresh()
        done()
    }

    /// Un appui de trop pendant que le serveur répond ne fait rien.
    private func once(_ work: @escaping () async -> Void) {
        guard !busy else { return }
        busy = true
        server.run {
            await work()
            self.busy = false
        }
    }

    /// Connecte, puis `done`. Si le serveur refuse, l'écran reste et dit pourquoi.
    func signIn(email: String, password: String, done: @escaping () -> Void) {
        guard server.isOn else { return done() }
        once { await self.enter("/session", ["email": email, "password": password], done) }
    }

    /// Crée le compte et connecte, puis `done`. `again` : le mot de passe répété.
    func signUp(name: String = "", email: String, password: String, again: String? = nil, done: @escaping () -> Void) {
        guard server.isOn else { return done() }
        once {
            if let again, again != password {
                await server.say("Les deux mots de passe sont différents.")
            } else {
                await self.enter("/account", ["email": email, "password": password, "name": name.trimmingCharacters(in: .whitespaces)], done)
            }
        }
    }

    /// Demande un lien pour choisir un nouveau mot de passe, puis `done`.
    func forgotPassword(email: String, done: @escaping () -> Void) {
        guard server.isOn else { return done() }
        once {
            let answer = await server.ask("POST", "/password/forgot", ["email": email])
            if answer.data == nil {
                await server.say(answer.error)
            } else {
                await server.say("Regardez vos e-mails", "Si cette adresse a un compte, un lien pour choisir un nouveau mot de passe vient de partir.")
                done()
            }
        }
    }

    func signOut(done: @escaping () -> Void) {
        guard server.isOn, server.session != nil else { return done() }
        once {
            _ = await server.ask("DELETE", "/session")
            self.forget()
            done()
        }
    }

    /// Efface le compte, après une question.
    func remove(done: @escaping () -> Void) {
        guard server.isOn else { return done() }
        once {
            guard server.session != nil else {
                await server.say("Connectez-vous pour supprimer votre compte.")
                return
            }
            guard await server.say("Supprimer votre compte ?", "Cette action est définitive.", yes: "Supprimer") else { return }
            let answer = await server.ask("DELETE", "/account")
            if answer.data == nil {
                await server.say(answer.error)
            } else {
                self.forget()
                done()
            }
        }
    }

    /// Envoie la photo que rend `choose`.
    func keepPhoto(_ choose: @escaping () async -> Data?) {
        once {
            guard let photo = await choose() else {
                await server.say("Cette photo ne s'ouvre pas. Choisissez-en une autre.")
                return
            }
            let answer = await server.ask("PUT", "/account/photo", ["photo": photo.base64EncodedString()])
            if answer.data == nil { await server.say(answer.error) } else { await self.refresh() }
        }
    }

    /// Enlève la photo du client, après une question.
    func removePhoto() {
        once {
            guard await server.say("Retirer votre photo ?", "Vous pourrez en choisir une autre.", yes: "Retirer") else { return }
            let answer = await server.ask("DELETE", "/account/photo")
            if answer.data == nil { await server.say(answer.error) } else { await self.refresh() }
        }
    }

    private func own(_ drawn: String, _ nobody: String, _ mine: String) -> String {
        !server.isOn ? drawn : signedIn ? mine : nobody
    }

    func name(_ text: String) -> String { own(text, "Non connecté", ownName) }
    func email(_ text: String) -> String { own(text, "", mine?.email ?? "") }
    func initials(_ text: String) -> String {
        own(text, "?", ownName.split { $0 == " " || $0 == "-" }.prefix(2).map { $0.prefix(1).uppercased() }.joined())
    }
    func count(_ text: String) -> String {
        let count = orders.count
        return own(text, "Connectez-vous pour les voir", "\(count) commande\(count > 1 ? "s" : "")")
    }
    /// Le bouton qui déconnecte mène à la connexion quand personne ne l'est.
    func exit(_ text: String) -> String { own(text, "Se connecter", text) }
}

@MainActor let account = Account()
