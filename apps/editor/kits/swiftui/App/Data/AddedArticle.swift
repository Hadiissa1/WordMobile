import Foundation

/// La fiche d'une ligne ajoutée par un formulaire : son identifiant est « + »,
/// puis son texte.
func addedArticle(_ id: String) -> Article? {
    guard id.hasPrefix("+") else { return nil }
    let parts = id.dropFirst().components(separatedBy: "\n")
    let words = parts[0].split { $0.isWhitespace || $0 == "-" }.filter { $0.first?.isLetter == true }
    return Article(
        title: parts[0],
        initials: words.suffix(2).map { $0.prefix(1).uppercased() }.joined(),
        detail: parts.dropFirst().joined(separator: " "),
        alt: parts[0]
    )
}
