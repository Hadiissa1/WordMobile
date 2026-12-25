package com.example.app.data

import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject

/** Un article, tel que le serveur le donne (`GET /articles`). */
class Listed(json: JSONObject) {
    val id: String = json.getString("id")
    val title: String = json.getString("title")
    val detail: String? = json.text("detail")
    val cents: Int? = if (json.isNull("price_cents")) null else json.getInt("price_cents")
    val image: String? = Server.photo(json.text("image_url"))

    /** Le prix écrit dans la base, avec le montant que le serveur fera payer. */
    val price: String = run {
        val said = json.text("price").orEmpty()
        when {
            cents == null -> ""
            isPriced(said) -> withAmount(said, cents / 100.0)
            else -> written(cents, json.text("currency") ?: "EUR")
        }
    }
}

/** Les articles de la base, les mêmes dans tous les écrans ; sans elle, ceux du dessin. */
object Catalog {
    private var read: String? = null
    private var listed: List<Listed> = emptyList()

    private val all: List<Listed>
        get() {
            val text = if (Server.isOn) Saved["catalog"] else null
            if (text != read) {
                listed = text?.let { JSONArray(it) }?.let { list -> List(list.length()) { Listed(list.getJSONObject(it)) } }.orEmpty()
                read = text
            }
            return listed
        }

    /**
     * Relit les articles. Sans connexion, les derniers lus restent ; un serveur
     * gratuit endormi met une minute à se réveiller, alors on redemande.
     */
    suspend fun refresh() {
        for (attempt in 1..5) {
            val rows = Server.ask("GET", "/articles").data?.optJSONArray("articles")
            if (rows != null) {
                Saved["catalog"] = rows.toString()
                return
            }
            if (attempt < 5) delay(5_000)
        }
    }

    private fun row(id: String): Listed? {
        val known = articles[id]?.row ?: id
        return all.find { it.id == known }
    }

    /**
     * Faux pour un article retiré de la base. Une base vide ne retire rien, et
     * les commandes d'exemple laissent la place aux vraies.
     */
    fun has(id: String): Boolean {
        val drawn = articles[id]
        if (drawn != null && drawn.order) return !Server.isOn
        return all.isEmpty() || (drawn != null && drawn.row == null) || row(id) != null
    }

    /** L'article du moment ; sans la base, celui du dessin. */
    fun article(id: String, orders: List<Item> = emptyList()): Article? {
        val drawn = articles[id]
        val row = row(id)
            ?: return orders.find { it.id == id }?.let { Article(it.title, it.price, detail = it.detail) } ?: drawn
        return Article(
            title = row.title,
            price = row.price,
            initials = drawn?.initials.orEmpty(),
            detail = row.detail ?: drawn?.detail.orEmpty(),
            src = row.image ?: drawn?.src,
            alt = drawn?.takeIf { it.title == row.title }?.alt ?: row.title,
        )
    }

    fun title(id: String, text: String): String = row(id)?.title ?: text

    /** Une légende ne change que si elle a changé dans la base. */
    fun detail(id: String, text: String): String =
        row(id)?.detail?.takeIf { it != articles[id]?.detail } ?: text

    fun price(id: String, text: String): String {
        val row = row(id)
        val cents = row?.cents ?: return text
        return if (text.trim() == articles[id]?.price) row.price else withAmount(text, cents / 100.0)
    }

    /** La description d'une photo suit le nom de l'article, s'il a changé dans la base. */
    fun alt(id: String, text: String): String {
        val now = row(id)?.title ?: return text
        val old = articles[id]?.title ?: return text
        return if (now == old) text else if (old in text) text.replace(old, now) else now
    }

    fun src(id: String, src: String? = null): String? = row(id)?.image ?: src

    /** Le texte où chercher cet article ; rien s'il n'est plus là. */
    fun text(id: String, text: String): String {
        if (!has(id)) return ""
        val drawn = articles[id] ?: return text
        val now = article(id) ?: return text
        var said = text.replaceFirst(drawn.title, now.title)
        if (drawn.detail.isNotEmpty()) said = said.replaceFirst(drawn.detail, now.detail)
        return if (drawn.price.isEmpty() || now.price.isEmpty()) said else said.replaceFirst(drawn.price, now.price)
    }

    /** Les articles mis dans la base après le dessin, que [fits] laisse. */
    fun added(fits: (String) -> Boolean = { true }): List<Item> {
        val ours = articles.values.mapNotNull { it.row }.toSet()
        return all.filter { it.id !in ours && fits("${it.title} ${it.detail.orEmpty()} ${it.price}") }
            .map { Item(it.id, it.title, it.price, it.detail.orEmpty(), it.image) }
    }

    /** Le nom et le prix du moment, pour une ligne du panier. */
    fun line(title: String, price: String): Pair<String, String> {
        fun same(other: String) = other.trim().equals(title.trim(), ignoreCase = true)
        val row = articles.entries.find { same(it.value.title) }?.let { row(it.key) } ?: all.find { same(it.title) }
        return if (row?.cents == null) title to price else row.title to row.price
    }
}
