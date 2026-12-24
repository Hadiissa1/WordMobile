package com.example.app.data

/** [src] et [alt] : sa photo, son adresse et sa description. */
class Article(
    val title: String,
    /** Vide pour ce qui ne se vend pas : une personne, une discussion. */
    val price: String = "",
    val initials: String = "",
    val detail: String = "",
    val src: String? = null,
    val alt: String? = null,
)

/**
 * La fiche d'un article : celui qu'on a touché ([article]), dans une fiche
 * dessinée pour un autre ([drawnId]).
 */
class ArticleSheet(drawnId: String, article: String) {
    private val drawn = articles.getValue(drawnId)
    private val found = find(article)
    val id = if (found == null) drawnId else article
    private val same = id == drawnId

    val open: Article = found ?: drawn

    private fun find(id: String): Article? = articles[id]

    /** Un texte du dessin, pour l'article ouvert. */
    fun show(text: String): String =
        if (same) text
        else when (text.trim().replace(Regex("""[\s\u00a0\u202f]+"""), " ")) {
            drawn.title -> open.title
            drawn.detail -> open.detail
            drawn.initials -> open.initials
            else -> if (open.price.isEmpty()) text else withAmount(text, amountOf(open.price))
        }

    /** Photo de l'article, ou celle du dessin. */
    fun src(src: String? = null): String? = if (same || open.alt == null) src else open.src
    fun alt(alt: String): String = if (same) alt else open.alt ?: alt

    /** Chaque article a son favori. */
    fun saved(name: String): String = if (same) name else "$name/$id"
}
