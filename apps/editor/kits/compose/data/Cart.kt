package com.example.app.data

import org.json.JSONArray
import org.json.JSONObject

/** [price] : prix d'une unité, comme il est écrit. */
data class CartLine(val id: String, val title: String, val price: String, val quantity: Int)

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
                CartLine("+$title", title, line.getString("price"), line.getInt("quantity"))
            }
        }

    private val lines: List<CartLine>
        get() {
            val now = changes.optJSONObject("quantities") ?: JSONObject()
            return drawn.map { it.copy(quantity = now.optInt(it.id, it.quantity)) } + added
        }

    val isEmpty: Boolean get() = lines.all { it.quantity == 0 }

    fun has(id: String): Boolean = lines.any { it.id == id && it.quantity > 0 }

    fun add(title: String, price: String) {
        val known = lines.find { it.title.trim().equals(title.trim(), ignoreCase = true) }
        if (known != null) return change(known.id, 1)
        keep(added = added + CartLine("+$title", title, price, 1))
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
    ) {
        val list = added.filter { it.quantity > 0 }.map {
            JSONObject().put("title", it.title).put("price", it.price).put("quantity", it.quantity)
        }
        Saved[KEY] = JSONObject().put("quantities", quantities).put("added", JSONArray(list)).toString()
    }

    /** Un texte d'une ligne, avec sa quantité ou son prix du moment. */
    fun line(id: String, text: String): String {
        val line = lines.find { it.id == id } ?: return text
        return withQuantity(text, line.quantity) ?: withAmount(text, amountOf(line.price) * line.quantity)
    }

    /** Un texte qui dit le total ; les frais dessinés restent comptés. */
    fun total(text: String): String = withAmount(text, amountOf(text) + sum(lines) - sum(drawn))

    private fun sum(lines: List<CartLine>) = lines.sumOf { amountOf(it.price) * it.quantity }
}
