import Foundation

struct CartLine {
    let id: String
    let title: String
    /// Prix d'une unité, comme il est écrit.
    let price: String
    var quantity: Int
    /// Couleur, taille… choisie.
    var option: String? = nil
}

/// Le panier, le même dans tous les écrans, gardé sur le téléphone : les lignes
/// du design (`drawn`), leurs quantités du moment et les articles ajoutés.
@MainActor
struct Cart {
    private var changes: [String: Any] { saved["cart"] as? [String: Any] ?? [:] }
    private var quantities: [String: Int] { changes["quantities"] as? [String: Int] ?? [:] }

    /// Articles ajoutés depuis l'application.
    var added: [CartLine] {
        (changes["added"] as? [[String: Any]] ?? []).compactMap { line in
            guard let title = line["title"] as? String, let price = line["price"] as? String, let quantity = line["quantity"] as? Int else { return nil }
            let option = line["option"] as? String
            return CartLine(id: id(title, option), title: title, price: price, quantity: quantity, option: option)
        }
    }

    /// Toutes les lignes, avec leur quantité du moment.
    var lines: [CartLine] {
        let now = quantities
        return drawn.map { line -> CartLine in
            var line = line
            line.quantity = now[line.id] ?? line.quantity
            return line
        } + added
    }

    var isEmpty: Bool { lines.allSatisfy { $0.quantity == 0 } }

    func has(_ id: String) -> Bool {
        lines.contains { $0.id == id && $0.quantity > 0 }
    }

    /// Le panier après le paiement.
    func clear() {
        var none: [String: Int] = [:]
        for line in drawn { none[line.id] = 0 }
        keep(none, [], paid: sum(lines))
    }

    /// Le même article dans une autre couleur (`option`) a sa propre ligne.
    func add(_ title: String, _ price: String, _ option: String? = nil) {
        if let known = lines.first(where: { name($0.title) == name(title) && fits($0.option, option) }) {
            change(known.id, by: 1)
        } else {
            keep(quantities, added + [CartLine(id: id(title, option), title: title, price: price, quantity: 1, option: option)])
        }
    }

    /// `by` : un de plus, un de moins, ou 0 pour retirer la ligne.
    func change(_ id: String, by step: Int) {
        guard let line = lines.first(where: { $0.id == id }) else { return }
        let next = step == 0 ? 0 : max(0, line.quantity + step)
        if drawn.contains(where: { $0.id == id }) {
            var now = quantities
            now[id] = next
            keep(now, added)
        } else {
            var list = added
            for i in list.indices where list[i].id == id { list[i].quantity = next }
            keep(quantities, list)
        }
    }

    private func keep(_ quantities: [String: Int], _ added: [CartLine], paid: Double? = nil) {
        let list: [[String: Any]] = added.filter { $0.quantity > 0 }.map { line in
            var kept: [String: Any] = ["title": line.title, "price": line.price, "quantity": line.quantity]
            if let option = line.option { kept["option"] = option }
            return kept
        }
        var changes: [String: Any] = ["quantities": quantities, "added": list]
        if let paid { changes["paid"] = paid }
        saved["cart"] = changes
    }

    /// Un texte d'une ligne, avec sa quantité ou son prix du moment.
    func line(_ id: String, _ text: String) -> String {
        guard let line = lines.first(where: { $0.id == id }) else { return text }
        return withQuantity(text, line.quantity) ?? withAmount(text, amountOf(line.price) * Double(line.quantity))
    }

    /// Un texte de la page qui suit le paiement : le montant payé.
    func paid(_ text: String) -> String {
        withAmount(text, amountOf(text) + (changes["paid"] as? Double ?? sum(lines)) - sum(drawn))
    }

    /// Un texte qui dit le total ; les frais dessinés restent comptés, sauf pour un panier vide.
    func total(_ text: String) -> String {
        let now = sum(lines)
        return withAmount(text, now == 0 ? 0 : amountOf(text) + now - sum(drawn))
    }

    /// Un texte qui dit les frais (livraison, service) : rien pour un panier vide.
    func fee(_ text: String) -> String {
        sum(lines) == 0 ? withAmount(text, 0) : text
    }

    private func sum(_ lines: [CartLine]) -> Double {
        lines.reduce(0) { $0 + amountOf($1.price) * Double($1.quantity) }
    }
    private func id(_ title: String, _ option: String?) -> String {
        guard let option else { return "+\(title)" }
        return "+\(title)/\(option)"
    }
    private func fits(_ line: String?, _ asked: String?) -> Bool {
        guard let line, let asked else { return true }
        return name(line) == name(asked)
    }
    private func name(_ title: String) -> String {
        title.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    }
}

@MainActor let cart = Cart()
