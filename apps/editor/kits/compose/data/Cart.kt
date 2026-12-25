package com.example.app.data

import org.json.JSONArray
import org.json.JSONObject

/** [price] : prix d'une unité, comme il est écrit. [option] : couleur, taille… choisie. */
data class CartLine(val id: String, val title: String, val price: String, val quantity: Int, val option: String? = null)

/**
 * Le panier, le même dans tous les écrans, gardé sur le téléphone : les lignes
 * du design ([drawn]), leurs quantités du moment et les articles ajoutés.
 */
object Cart {
    private const val KEY = "cart"

    private val changes: JSONObject
        get() = Saved[KEY]?.let { JSONObject(it) } ?: JSONObject()

    /** Articles ajoutés depuis l'application. */
    val added: List<CartLine>
        get() {
            val list = changes.optJSONArray("added") ?: return emptyList()
            return List(list.length()) {
                val line = list.getJSONObject(it)
                val title = line.getString("title")
                val option = if (line.isNull("option")) null else line.getString("option")
                CartLine(idOf(title, option), title, line.getString("price"), line.getInt("quantity"), option)
            }
        }

    /** Toutes les lignes, avec leur quantité du moment. */
    val lines: List<CartLine>
        get() {
            val now = changes.optJSONObject("quantities") ?: JSONObject()
            return drawn.map { it.copy(quantity = now.optInt(it.id, it.quantity)) } + added
        }

    val isEmpty: Boolean get() = lines.all { it.quantity == 0 }

    fun has(id: String): Boolean = lines.any { it.id == id && it.quantity > 0 }

    private fun idOf(title: String, option: String?) = if (option == null) "+$title" else "+$title/$option"

    private fun same(a: String, b: String) = a.trim().equals(b.trim(), ignoreCase = true)

    /** Le panier après le paiement. */
    fun clear() = keep(JSONObject().apply { drawn.forEach { put(it.id, 0) } }, emptyList(), sum(lines))

    /** Le même article dans une autre couleur ([option]) a sa propre ligne. */
    fun add(title: String, price: String, option: String? = null) {
        val known = lines.find { same(it.title, title) && (option == null || it.option == null || same(it.option, option)) }
        if (known != null) return change(known.id, 1)
        keep(added = added + CartLine(idOf(title, option), title, price, 1, option))
    }

    /** [by] : un de plus, un de moins, ou 0 pour retirer la ligne. */
    fun change(id: String, by: Int) {
        val line = lines.find { it.id == id } ?: return
        val next = if (by == 0) 0 else (line.quantity + by).coerceAtLeast(0)
        if (drawn.any { it.id == id }) {
            val quantities = changes.optJSONObject("quantities") ?: JSONObject()
            keep(quantities = quantities.put(id, next))
        } else {
            keep(added = added.map { if (it.id == id) it.copy(quantity = next) else it })
        }
    }

    private fun keep(
        quantities: JSONObject = changes.optJSONObject("quantities") ?: JSONObject(),
        added: List<CartLine> = this.added,
        paid: Double? = null,
    ) {
        val list = added.filter { it.quantity > 0 }.map {
            JSONObject().put("title", it.title).put("price", it.price).put("quantity", it.quantity).put("option", it.option)
        }
        Saved[KEY] = JSONObject().put("quantities", quantities).put("added", JSONArray(list)).put("paid", paid).toString()
    }

    /** Un texte d'une ligne, avec sa quantité ou son prix du moment. */
    fun line(id: String, text: String): String {
        val line = lines.find { it.id == id } ?: return text
        return withQuantity(text, line.quantity) ?: withAmount(text, amountOf(line.price) * line.quantity)
    }

    /** Un texte de la page qui suit le paiement : le montant payé. */
    fun paid(text: String): String = withAmount(text, amountOf(text) + changes.optDouble("paid", sum(lines)) - sum(drawn))

    /** Un texte qui dit le total ; les frais dessinés restent comptés, sauf pour un panier vide. */
    fun total(text: String): String {
        val sum = sum(lines)
        return withAmount(text, if (sum == 0.0) 0.0 else amountOf(text) + sum - sum(drawn))
    }

    /** Un texte qui dit les frais (livraison, service) : rien pour un panier vide. */
    fun fee(text: String): String = if (sum(lines) == 0.0) withAmount(text, 0.0) else text

    private fun sum(lines: List<CartLine>) = lines.sumOf { amountOf(it.price) * it.quantity }
}
