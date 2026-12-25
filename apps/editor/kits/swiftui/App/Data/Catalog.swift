import Foundation

/// Un article, tel que le serveur le donne (`GET /articles`).
struct Listed: Codable {
    let id: String
    let title: String
    let detail: String?
    let price: String?
    let price_cents: Int?
    let currency: String?
    let image_url: String?

    /// Le prix écrit dans la base, avec le montant que le serveur fera payer.
    var said: String {
        guard let price_cents else { return "" }
        if let price, isPriced(price) { return withAmount(price, Double(price_cents) / 100) }
        return written(price_cents, currency ?? "EUR")
    }
}

private struct Listing: Decodable {
    let articles: [Listed]
}

/// Les articles de la base, les mêmes dans tous les écrans ; sans elle, ceux du dessin.
@MainActor
final class Catalog {
    private var read: Data?
    private var listed: [Listed] = []

    private var all: [Listed] {
        let data = server.isOn ? saved["catalog"] as? Data : nil
        if data != read {
            listed = data.flatMap { try? JSONDecoder().decode([Listed].self, from: $0) } ?? []
            read = data
        }
        return listed
    }

    /// Relit les articles. Sans connexion, les derniers lus restent ; un serveur
    /// gratuit endormi met une minute à se réveiller, alors on redemande.
    func refresh() async {
        for attempt in 1...5 {
            if let listing = await server.ask("GET", "/articles").read(Listing.self) {
                saved["catalog"] = try? JSONEncoder().encode(listing.articles)
                return
            }
            if attempt < 5 { try? await Task.sleep(for: .seconds(5)) }
        }
    }

    private func row(_ id: String) -> Listed? {
        let known = articles[id]?.row ?? id
        return all.first { $0.id == known }
    }

    /// Faux pour un article retiré de la base. Une base vide ne retire rien, et
    /// les commandes d'exemple laissent la place aux vraies.
    func has(_ id: String) -> Bool {
        if let drawn = articles[id] {
            if drawn.order { return !server.isOn }
            if drawn.row == nil { return true }
        }
        return all.isEmpty || row(id) != nil
    }

    /// L'article du moment ; sans la base, celui du dessin.
    func article(_ id: String, orders: [Item] = []) -> Article? {
        let drawn = articles[id]
        guard let row = row(id) else {
            guard let order = orders.first(where: { $0.id == id }) else { return drawn }
            return Article(title: order.title, price: order.price, detail: order.detail)
        }
        return Article(
            title: row.title,
            price: row.said,
            initials: drawn?.initials ?? "",
            detail: row.detail ?? drawn?.detail ?? "",
            src: server.photo(row.image_url) ?? drawn?.src,
            alt: drawn?.title == row.title ? drawn?.alt ?? row.title : row.title
        )
    }

    func title(_ id: String, _ text: String) -> String { row(id)?.title ?? text }

    /// Une légende ne change que si elle a changé dans la base.
    func detail(_ id: String, _ text: String) -> String {
        guard let now = row(id)?.detail, now != articles[id]?.detail else { return text }
        return now
    }

    func price(_ id: String, _ text: String) -> String {
        guard let row = row(id), let cents = row.price_cents else { return text }
        return text == articles[id]?.price ? row.said : withAmount(text, Double(cents) / 100)
    }

    /// La description d'une photo suit le nom de l'article, s'il a changé dans la base.
    func alt(_ id: String, _ text: String) -> String {
        guard let now = row(id)?.title, let old = articles[id]?.title, now != old else { return text }
        return text.contains(old) ? text.replacingOccurrences(of: old, with: now) : now
    }

    func src(_ id: String, _ src: String? = nil) -> String? { server.photo(row(id)?.image_url) ?? src }

    /// Le texte où chercher cet article ; rien s'il n'est plus là.
    func text(_ id: String, _ text: String) -> String {
        guard has(id) else { return "" }
        guard let drawn = articles[id], let now = article(id) else { return text }
        var said = text
        for (old, new) in [(drawn.title, now.title), (drawn.detail, now.detail), (drawn.price, now.price)] where !old.isEmpty && !new.isEmpty {
            if let place = said.range(of: old) { said.replaceSubrange(place, with: new) }
        }
        return said
    }

    /// Les articles mis dans la base après le dessin, que `fits` laisse.
    func added(_ fits: (String) -> Bool = { _ in true }) -> [Item] {
        let ours = Set(articles.values.compactMap(\.row))
        return all
            .filter { !ours.contains($0.id) && fits("\($0.title) \($0.detail ?? "") \($0.said)") }
            .map { Item(id: $0.id, title: $0.title, price: $0.said, detail: $0.detail ?? "", src: server.photo($0.image_url)) }
    }

    /// Le nom et le prix du moment, pour une ligne du panier.
    func line(_ title: String, _ price: String) -> (title: String, price: String) {
        let name = title.trimmingCharacters(in: .whitespaces).lowercased()
        let known = articles.first { $0.value.title.lowercased() == name }.flatMap { row($0.key) }
        guard let row = known ?? all.first(where: { $0.title.lowercased() == name }), row.price_cents != nil else { return (title, price) }
        return (row.title, row.said)
    }
}

@MainActor let catalog = Catalog()
