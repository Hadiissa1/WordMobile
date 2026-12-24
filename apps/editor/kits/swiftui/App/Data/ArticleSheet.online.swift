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
    /// Son identifiant dans la table `articles`.
    var row: String?
    /// Une commande d'exemple.
    var order = false
}

/// La fiche d'un article : celui qu'on a touché, dans une fiche dessinée pour
/// un autre (`drawn`), au nom et au prix de la base.
@MainActor
struct ArticleSheet {
    let open: Article
    private let drawn: Article
    let id: String
    private let same: Bool

    init(drawn drawnId: String, article: String) {
        let found = catalog.article(article)
        drawn = articles[drawnId]!
        open = found ?? catalog.article(drawnId) ?? drawn
        id = found == nil ? drawnId : article
        same = id == drawnId
    }

    /// Un texte du dessin, pour l'article ouvert.
    func show(_ text: String) -> String {
        switch text.split(whereSeparator: \.isWhitespace).joined(separator: " ") {
        case drawn.title: return open.title
        case drawn.detail: return open.detail
        case drawn.initials: return open.initials
        case drawn.price: return open.price
        default: return open.price.isEmpty || open.price == drawn.price ? text : withAmount(text, amountOf(open.price))
        }
    }

    /// Photo de l'article, ou celle du dessin.
    func src(_ src: String? = nil) -> String? { open.src ?? (same || open.alt == nil ? src : nil) }
    func alt(_ alt: String) -> String { same ? alt : open.alt ?? alt }

    /// Chaque article a son favori.
    func saved(_ name: String) -> String { same ? name : "\(name)/\(id)" }
}
