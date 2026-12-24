import Foundation

/// `id` : son rang parmi toutes les lignes du formulaire.
struct AddedLine: Identifiable {
    let id: Int
    let title: String
    let detail: String
    /// Ce que sa fiche ouvre.
    let article: String
}

/// Les lignes qu'un formulaire a ajoutées à une liste. `shows` : celles que la
/// recherche laisse.
@MainActor
struct Added {
    private let name: String
    private let shows: (String) -> Bool

    init(_ form: String, shows: @escaping (String) -> Bool = { _ in true }) {
        name = "added/\(form)"
        self.shows = shows
    }

    var lines: [AddedLine] {
        saved.texts(name).enumerated().filter { shows($0.element) }.map { i, text in
            let parts = text.components(separatedBy: "\n")
            return AddedLine(id: i, title: parts[0], detail: parts.dropFirst().joined(separator: " "), article: "+\(text)")
        }
    }

    /// Le premier texte est le titre ; sans lui, rien n'est ajouté.
    func add(_ texts: String...) {
        let all = texts.map(tidy)
        guard let title = all.first, !title.isEmpty else { return }
        saved.add("\(title)\n\(all.dropFirst().filter { !$0.isEmpty }.joined(separator: ", "))", to: name)
    }

    func remove(_ i: Int) {
        var all = saved.texts(name)
        all.remove(at: i)
        saved[name] = all
    }

    /// Un long numéro (carte, compte) ne garde que ses quatre derniers chiffres.
    private func tidy(_ text: String) -> String {
        text.split(whereSeparator: \.isWhitespace).joined(separator: " ")
            .replacing(#/\d(?:[ \-]?\d){11,}/#) { "•••• \(String($0.output.filter(\.isNumber).suffix(4)))" }
    }
}
