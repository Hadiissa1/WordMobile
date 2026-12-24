import Foundation

struct Article {
    let title: String
    /// Vide pour ce qui ne se vend pas : une personne, une discussion.
    var price = ""
    var initials = ""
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
    let id: String
    private let same: Bool

    init(drawn drawnId: String, article: String) {
        drawn = articles[drawnId]!
        let found = articles[article]
        open = found ?? drawn
        id = found == nil ? drawnId : article
        same = id == drawnId
    }

    /// Un texte du dessin, pour l'article ouvert.
    func show(_ text: String) -> String {
        if same { return text }
        switch text.split(whereSeparator: \.isWhitespace).joined(separator: " ") {
        case drawn.title: return open.title
        case drawn.detail: return open.detail
        case drawn.initials: return open.initials
        default: return open.price.isEmpty ? text : withAmount(text, amountOf(open.price))
        }
    }

    /// Photo de l'article, ou celle du dessin.
    func src(_ src: String? = nil) -> String? { same || open.alt == nil ? src : open.src }
    func alt(_ alt: String) -> String { same ? alt : open.alt ?? alt }

    /// Chaque article a son favori.
    func saved(_ name: String) -> String { same ? name : "\(name)/\(id)" }
}
