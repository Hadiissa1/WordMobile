import Foundation

struct Article {
    let title: String
    let price: String
    var detail = ""
    /// Sa photo : son adresse et sa description.
    var src: String?
    var alt: String?
}

/// La fiche d'un article : celui qu'on a touché, dans une fiche dessinée pour
/// un autre (`drawn`).
struct ArticleSheet {
    let open: Article
    private let drawn: Article
    private let id: String
    private let same: Bool

    init(drawn drawnId: String, article: String) {
        drawn = articles[drawnId]!
        open = articles[article] ?? drawn
        id = article
        same = article == drawnId || articles[article] == nil
    }

    /// Un texte du dessin, pour l'article ouvert.
    func show(_ text: String) -> String {
        if same { return text }
        switch text.split(whereSeparator: \.isWhitespace).joined(separator: " ") {
        case drawn.title: return open.title
        case drawn.detail: return open.detail
        default: return withAmount(text, amountOf(open.price))
        }
    }

    /// Photo de l'article, ou celle du dessin.
    func src(_ src: String? = nil) -> String? { same || open.alt == nil ? src : open.src }
    func alt(_ alt: String) -> String { same ? alt : open.alt ?? alt }

    /// Chaque article a son favori.
    func saved(_ name: String) -> String { same ? name : "\(name)/\(id)" }
}
