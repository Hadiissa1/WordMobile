import Foundation

/// Ce qu'on a choisi ou tapé, gardé en validant, et redit par les pages d'après.
@MainActor
struct Answers {
    func keep(_ answers: [String: String]) {
        for (name, value) in answers { saved["answers/\(name)"] = value }
    }

    func read(_ name: String) -> String { saved["answers/\(name)"] as? String ?? "" }

    /// `drawn` est la réponse écrite dans le dessin : celle gardée sous `name` la remplace.
    func say(_ text: String, _ name: String, _ drawn: String) -> String {
        let said = (saved["answers/\(name)"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !said.isEmpty, let place = text.range(of: drawn) else { return text }
        guard isPriced(drawn) else { return text.replacingCharacters(in: place, with: said) }
        guard said.contains(where: \.isNumber) else { return text }
        return text.replacingCharacters(in: place, with: withAmount(drawn, amountOf("\(said) €")))
    }
}

@MainActor let answers = Answers()
