package com.example.app.data

import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

/** Le client connecté ; certaines méthodes changent un texte du dessin en le sien. */
object Account {
    private val statuses = mapOf(
        "pending" to "Reçue",
        "processing" to "Paiement en cours",
        "paid" to "Payée",
        "shipped" to "Envoyée",
        "cancelled" to "Annulée",
    )
    private val day = DateTimeFormatter.ofPattern("d MMMM", Locale.FRENCH)
    private var busy = false

    private val mine: JSONObject?
        get() = Saved["account"]?.takeIf { Server.isOn && it.isNotEmpty() }?.let { JSONObject(it) }
    val signedIn: Boolean get() = mine != null
    /** L'adresse de sa photo de profil, s'il en a une. */
    val photo: String? get() = Server.photo(mine?.takeIf { it.has("photo") }?.text("photo"))
    private val ownEmail: String get() = mine?.text("email").orEmpty()
    private val ownName: String get() = mine?.text("name")?.ifBlank { null } ?: ownEmail

    /** Ses commandes, de la plus récente à la plus ancienne. */
    val orders: List<Item>
        get() {
            val list = Saved["orders"]?.takeIf { Server.isOn && it.isNotEmpty() }?.let { JSONArray(it) } ?: return emptyList()
            return List(list.length()) {
                val order = list.getJSONObject(it)
                val number = order.get("number")
                val status = order.getString("status")
                val passed = OffsetDateTime.parse(order.getString("created_at")).atZoneSameInstant(ZoneId.systemDefault())
                Item(
                    id = "commande-$number",
                    title = "Commande nº $number",
                    price = written(order.getInt("total_cents"), order.getString("currency")),
                    detail = "${statuses[status] ?: status}, passée le ${passed.format(day)}",
                )
            }
        }

    /** Relit la clé du client dans le coffre du téléphone, avant d'afficher l'application. */
    fun restore() {
        Server.onSignedOut = ::forget
        Server.session = Vault.read()
    }

    private fun hold(key: String?) {
        Server.session = key
        Vault.write(key)
    }

    /** Oublie le client sur ce téléphone. */
    fun forget() {
        Saved["account"] = ""
        Saved["orders"] = ""
        hold(null)
    }

    /** Relit le compte et ses commandes. */
    suspend fun refresh() {
        val key = Server.session
        if (!Server.isOn || key == null) return
        val data = Server.ask("GET", "/account").data ?: return
        if (Server.session != key) return
        Saved["account"] = data.getJSONObject("account").toString()
        Saved["orders"] = data.getJSONArray("orders").toString()
    }

    private suspend fun enter(path: String, form: JSONObject, done: () -> Unit) {
        val answer = Server.ask("POST", path, form)
        val data = answer.data
        if (data == null) {
            Server.say(answer.error)
            return
        }
        Saved["orders"] = ""
        hold(data.getString("token"))
        Saved["account"] = data.getJSONObject("account").toString()
        refresh()
        done()
    }

    /** Un appui de trop pendant que le serveur répond ne fait rien. */
    private fun once(work: suspend () -> Unit) {
        if (busy) return
        busy = true
        Server.run {
            try {
                work()
            } finally {
                busy = false
            }
        }
    }

    /** Connecte, puis [done]. Si le serveur refuse, l'écran reste et dit pourquoi. */
    fun signIn(email: String, password: String, done: () -> Unit) {
        if (!Server.isOn) return done()
        once { enter("/session", JSONObject().put("email", email).put("password", password), done) }
    }

    /** Crée le compte et connecte, puis [done]. [again] : le mot de passe répété. */
    fun signUp(email: String, password: String, again: String = password, name: String = "", done: () -> Unit) {
        if (!Server.isOn) return done()
        once {
            if (again != password) Server.say("Les deux mots de passe sont différents.")
            else enter("/account", JSONObject().put("email", email).put("password", password).put("name", name.trim()), done)
        }
    }

    /** Demande un lien pour choisir un nouveau mot de passe, puis [done]. */
    fun forgotPassword(email: String, done: () -> Unit) {
        if (!Server.isOn) return done()
        once {
            val answer = Server.ask("POST", "/password/forgot", JSONObject().put("email", email))
            if (answer.data == null) {
                Server.say(answer.error)
            } else {
                Server.say("Regardez vos e-mails", "Si cette adresse a un compte, un lien pour choisir un nouveau mot de passe vient de partir.")
                done()
            }
        }
    }

    fun signOut(done: () -> Unit) {
        if (!Server.isOn || Server.session == null) return done()
        once {
            Server.ask("DELETE", "/session")
            forget()
            done()
        }
    }

    /** Efface le compte, après une question. */
    fun remove(done: () -> Unit) {
        if (!Server.isOn) return done()
        once {
            if (Server.session == null) {
                Server.say("Connectez-vous pour supprimer votre compte.")
            } else if (Server.say("Supprimer votre compte ?", "Cette action est définitive.", yes = "Supprimer")) {
                val answer = Server.ask("DELETE", "/account")
                if (answer.data == null) {
                    Server.say(answer.error)
                } else {
                    forget()
                    done()
                }
            }
        }
    }

    /** Envoie la photo que rend [choose]. */
    fun keepPhoto(choose: suspend () -> String?) = once {
        val photo = choose()
        if (photo == null) {
            Server.say("Cette photo ne s'ouvre pas. Choisissez-en une autre.")
        } else {
            val answer = Server.ask("PUT", "/account/photo", JSONObject().put("photo", photo))
            if (answer.data == null) Server.say(answer.error) else refresh()
        }
    }

    /** Enlève la photo du client, après une question. */
    fun removePhoto() = once {
        if (Server.say("Retirer votre photo ?", "Vous pourrez en choisir une autre.", yes = "Retirer")) {
            val answer = Server.ask("DELETE", "/account/photo")
            if (answer.data == null) Server.say(answer.error) else refresh()
        }
    }

    private fun own(drawn: String, nobody: String, mine: () -> String): String = when {
        !Server.isOn -> drawn
        signedIn -> mine()
        else -> nobody
    }

    fun name(text: String): String = own(text, "Non connecté") { ownName }
    fun email(text: String): String = own(text, "") { ownEmail }
    fun initials(text: String): String = own(text, "?") {
        ownName.split(' ', '-').filter { it.isNotBlank() }.take(2).joinToString("") { it.first().uppercase() }
    }
    fun count(text: String): String = own(text, "Connectez-vous pour les voir") {
        orders.size.let { "$it commande${if (it > 1) "s" else ""}" }
    }

    /** Le bouton qui déconnecte mène à la connexion quand personne ne l'est. */
    fun exit(text: String): String = own(text, "Se connecter") { text }
}
