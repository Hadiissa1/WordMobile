package com.example.app.data

import java.util.UUID
import kotlin.math.roundToInt
import org.json.JSONArray
import org.json.JSONObject

/** La commande et son paiement. */
object Orders {
    /** Où la page de paiement ramène : cette application. Donnée par `MainActivity`. */
    var back = "close"

    /** Ouvre la page de paiement ; faux si aucun navigateur ne le peut. */
    var openPage: (String) -> Boolean = { false }

    private var sending = false
    private var checking = false

    /** Garde la clé d'une commande restée sans réponse : la renvoyer ne la double pas. */
    private var last: Pair<String, String>? = null

    /** Ce que l'écran fait une fois la commande payée. */
    private var done: (() -> Unit)? = null

    /**
     * Envoie la commande, la fait payer si le serveur prend les cartes, puis
     * [done]. Si elle ne part pas ou n'est pas payée, l'écran et le panier
     * restent. [later] : le client paie à la livraison. [details] : son nom,
     * son adresse, ce qu'il a répondu.
     */
    fun send(later: Boolean = false, details: List<Pair<String, String>> = emptyList(), done: () -> Unit) {
        if (!Server.isOn) return done()
        if (sending) return
        sending = true
        Server.run {
            try {
                order(later, details, done)
            } finally {
                sending = false
            }
        }
    }

    private suspend fun order(later: Boolean, details: List<Pair<String, String>>, done: () -> Unit) {
        val bought = Cart.lines.filter { it.quantity > 0 }
        val shown = (FEES * 100).roundToInt() + bought.sumOf { (amountOf(it.price) * 100).roundToInt() * it.quantity }
        val order = JSONObject()
            .put("lines", JSONArray(bought.map { JSONObject().put("title", it.title).put("quantity", it.quantity).put("option", it.option) }))
            .put("later", later)
            .put("details", JSONArray(details.map { (label, text) -> JSONObject().put("label", label).put("text", text) }))
            .put("shown_cents", shown)
            .put("back", back)
        val same = last?.takeIf { it.second == order.toString() } ?: (UUID.randomUUID().toString() to order.toString())
        last = same
        val answer = Server.ask("POST", "/orders", order.put("key", same.first))
        val data = answer.data
        if (data == null) {
            Server.say("Commande non envoyée", answer.error)
            return
        }
        val page = data.text("pay_url")
        if (page != null) {
            this.done = done
            Saved["paying"] = JSONObject().put("id", data.get("id")).put("number", data.get("number")).toString()
            if (!openPage(page)) Server.say("Commande non envoyée", "La page de paiement ne s'ouvre pas. Réessayez.")
            return
        }
        last = null
        Saved["placed"] = data.get("number").toString()
        done()
        Server.refresh()
    }

    /**
     * Un paiement laissé en route (page fermée, application arrêtée) : son
     * résultat, dès qu'on revient.
     */
    suspend fun checkPayment() {
        val paying = Saved["paying"].orEmpty()
        if (checking || paying.isEmpty()) return
        checking = true
        val (id, number) = JSONObject(paying).let { it.get("id") to it.get("number").toString() }
        val status = try {
            Server.ask("GET", "/orders/$id").data?.getString("status")
        } finally {
            checking = false
        }
        // Entre-temps, une autre commande a pu partir.
        if (status == null || status == "unpaid" || Saved["paying"] != paying) return
        val next = done
        done = null
        Saved["paying"] = ""
        if (status == "expired") return
        last = null
        Saved["placed"] = number
        if (next != null) next() else Cart.clear()
        Server.refresh()
        if (next == null) Server.say("Merci !", "Votre commande nº $number est enregistrée.")
    }

    /** « Commande nº 1042 » dessiné, au numéro de la commande qui vient de partir. */
    fun placed(text: String): String {
        val number = Saved["placed"] ?: return text
        return text.replaceFirst(Regex("""\d+"""), number)
    }
}
