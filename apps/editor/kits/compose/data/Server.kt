package com.example.app.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONException
import org.json.JSONObject

/** Un article de la base ou une commande du client, prêt à s'afficher. */
data class Item(val id: String, val title: String, val price: String, val detail: String, val src: String? = null)

/** Ce que le serveur répond : [data], ou [error] à dire au client. */
class Answer(val data: JSONObject?, val error: String = "")

/** Un message affiché par-dessus l'application. [yes] : une question, et le mot qui l'accepte. */
class Message(val title: String, val text: String, val yes: String?) {
    val answer = CompletableDeferred<Boolean>()
}

/** Les demandes au serveur, et les messages au client. */
object Server {
    /** L'adresse de `ServerAddress.kt` ; un essai peut en donner une autre. */
    var address by mutableStateOf(SERVER_ADDRESS)
    val isOn: Boolean get() = address.isNotEmpty()

    /** L'adresse complète d'une photo : celles du serveur commencent par « / ». */
    fun photo(path: String?): String? = if (path?.startsWith("/") == true) address.trimEnd('/') + path else path

    /** La clé du client connecté ; `null` si personne ne l'est. */
    var session: String? = null

    /** Appelé quand le serveur ne connaît plus cette clé. */
    var onSignedOut: () -> Unit = {}

    /** Ce qu'il faut relire à l'ouverture, et au retour dans l'application. */
    var refreshers: List<suspend () -> Unit> = emptyList()

    /** Une demande finit même si le client change d'écran. */
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    fun run(work: suspend () -> Unit) {
        scope.launch { work() }
    }

    fun refresh() {
        if (isOn) refreshers.forEach(::run)
    }

    suspend fun ask(method: String, path: String, body: JSONObject? = null): Answer {
        val key = session
        val (status, text) = try {
            withContext(Dispatchers.IO) { send(method, path, key, body) }
        } catch (_: IOException) {
            return Answer(null, "Vérifiez la connexion, puis réessayez.")
        }
        // Entre-temps, le client a pu se déconnecter.
        if (status == 401 && key != null && key == session) onSignedOut()
        val data = try {
            if (text.isBlank()) JSONObject() else JSONObject(text)
        } catch (_: JSONException) {
            JSONObject()
        }
        return if (status in 200..299) Answer(data) else Answer(null, data.text("error") ?: "Le serveur a refusé la demande.")
    }

    private fun send(method: String, path: String, key: String?, body: JSONObject?): Pair<Int, String> {
        val link = URL(address.trimEnd('/') + path).openConnection() as HttpURLConnection
        try {
            link.requestMethod = method
            link.connectTimeout = 15_000
            link.readTimeout = 30_000
            if (key != null) link.setRequestProperty("Authorization", "Bearer $key")
            if (body != null) {
                link.setRequestProperty("Content-Type", "application/json")
                link.doOutput = true
                link.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val status = link.responseCode
            val answer = if (status < 400) link.inputStream else link.errorStream
            return status to answer?.use { it.readBytes().decodeToString() }.orEmpty()
        } finally {
            link.disconnect()
        }
    }

    /** Le message à l'écran, s'il y en a un. */
    var message: Message? by mutableStateOf(null)
        private set

    /** Dit quelque chose au client, et attend sa réponse. */
    suspend fun say(title: String, text: String = "", yes: String? = null): Boolean {
        message?.answer?.complete(false)
        val said = Message(title, text, yes)
        message = said
        val answer = said.answer.await()
        if (message === said) message = null
        return answer
    }
}

/** Un texte, ou `null` s'il manque : [JSONObject.optString] rendrait « null ». */
fun JSONObject.text(name: String): String? = if (isNull(name)) null else getString(name)
