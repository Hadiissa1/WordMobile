import Foundation

private let separators = CharacterSet(charactersIn: ".,;:!?'’\"«»()/+-").union(.whitespacesAndNewlines)

/// Sans accents ni majuscules, coupé en mots.
private func words(_ text: String) -> [String] {
    text.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
        .components(separatedBy: separators)
        .filter { !$0.isEmpty }
}

private func stem(_ word: String) -> String {
    word.count > 3 && (word.hasSuffix("s") || word.hasSuffix("x")) ? String(word.dropLast()) : word
}

/// Chaque mot cherché commence un mot du texte ; « Pizzas » trouve « pizza ».
func matches(_ text: String, _ query: String) -> Bool {
    let all = words(text)
    return words(query).allSatisfy { q in all.contains { $0.hasPrefix(stem(q)) } }
}

/// Ce que la recherche laisse à l'écran.
struct Found {
    fileprivate let asked: [String]
    fileprivate let shown: Set<String>

    /// Vrai pour un texte que les demandes laissent.
    func fits(_ text: String) -> Bool {
        asked.allSatisfy { matches(text, $0) }
    }

    /// Vrai si l'un de ces éléments reste affiché.
    func shows(_ names: String...) -> Bool {
        names.contains(where: shown.contains)
    }

    /// On cherche, et rien ne reste.
    var none: Bool { !asked.isEmpty && shown.isEmpty }
}

/// Cherche dans les éléments d'un écran (`texts` : nom, textes où chercher).
/// Une demande vide montre tout ; plusieurs demandes s'ajoutent.
func search(_ queries: [String], in texts: [String: String]) -> Found {
    let asked = queries.filter { !words($0).isEmpty }
    let shown = texts.filter { item in asked.allSatisfy { matches(item.value, $0) } }
    return Found(asked: asked, shown: Set(shown.keys))
}
