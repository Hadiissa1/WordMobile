// Un client dans l'application Compose, avec le vrai serveur généré, sa base et
// un faux Stripe : articles de la base, inscription, paiement, commandes.
// Copié par check-compose.mjs quand les projets ont un serveur, et lancé par
// shop-server.mjs. Le même parcours que check-flutter/serveur_test.dart.
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.util.Base64
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import com.example.maboutique.components.ServerMessage
import com.example.maboutique.components.small
import com.example.maboutique.data.Account
import com.example.maboutique.data.Cart
import com.example.maboutique.data.Catalog
import com.example.maboutique.data.Orders
import com.example.maboutique.data.Saved
import com.example.maboutique.data.Server
import com.example.maboutique.data.Vault
import com.example.maboutique.navigation.AppNavigation
import com.example.maboutique.navigation.Route
import com.example.maboutique.theme.AppTheme
import java.io.ByteArrayOutputStream
import java.net.URL
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], qualifiers = "w393dp-h1600dp-mdpi")
class ServeurTest {
    @get:Rule
    val rule = createComposeRule()

    private var screen by mutableStateOf(0 to Route.Catalog)
    private val pages = mutableListOf<String>()

    private fun count(text: String) = rule.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().size

    /** Attend un texte, le temps que le serveur réponde. */
    private fun see(text: String) {
        try {
            rule.waitUntil(15_000) { count(text) > 0 }
        } catch (e: Throwable) {
            val shown = rule.onAllNodesWithText("", substring = true).fetchSemanticsNodes().flatMap { it.config.getOrNull(SemanticsProperties.Text).orEmpty() }
            throw AssertionError("« $text » n'est pas à l'écran, qui dit : ${shown.joinToString(" | ")}", e)
        }
    }
    /** Attend une page de paiement. Sans `waitForIdle`, Robolectric garde la réponse du serveur en attente. */
    private fun paged(count: Int) = rule.waitUntil(15_000) {
        rule.waitForIdle()
        pages.size == count
    }
    /** Attend un élément qui se dit ainsi aux lecteurs d'écran. */
    private fun described(label: String) = rule.waitUntil(15_000) { rule.onAllNodes(hasContentDescription(label)).fetchSemanticsNodes().isNotEmpty() }
    private fun gone(text: String) = assertEquals("« $text » est à l'écran", 0, count(text))
    private fun go(route: Route) {
        rule.runOnIdle { screen = screen.first + 1 to route }
        rule.waitForIdle()
    }
    /** Le dernier texte trouvé : celui de l'écran du dessus, ou du message. */
    private fun press(text: String) {
        val all = rule.onAllNodes(hasText(text, substring = true) and !hasSetTextAction())
        all[all.fetchSemanticsNodes().lastIndex].performSemanticsAction(SemanticsActions.OnClick)
        rule.waitForIdle()
    }
    private fun tap(tag: String) {
        rule.onNodeWithTag(tag).performSemanticsAction(SemanticsActions.OnClick)
        rule.waitForIdle()
    }
    private fun type(label: String, text: String) = rule.onNodeWithContentDescription(label).run {
        performScrollTo()
        performTextClearance()
        performTextInput(text)
    }

    @Test
    fun achat() {
        val phone = RuntimeEnvironment.getApplication()
        Saved.restore(phone)
        Vault.open(phone)
        Account.restore()
        Orders.back = "com.example.maboutique://paid"
        Orders.openPage = { pages.add(it) }
        Server.address = System.getenv("API_URL") ?: "http://127.0.0.1:4390"
        Server.refreshers = listOf(Catalog::refresh, Account::refresh, Orders::checkPayment)
        rule.setContent {
            AppTheme {
                key(screen.first) { AppNavigation(start = screen.second) }
                ServerMessage()
            }
        }
        rule.runOnIdle { Server.refresh() }

        // Un vrai client commence avec un panier vide.
        rule.runOnIdle { assertTrue(Cart.isEmpty) }

        // Les articles : un nom, un prix, un retrait, un ajout.
        see("Bougie")
        see("Veste en jean")
        see("42,00")
        gone("Veste légère")
        gone("Lampe de bureau")
        assertTrue(Catalog.src("coussin-en-lin")!!.startsWith("${Server.address}/photos/"))
        rule.onNode(hasSetTextAction()).performTextInput("bougie")
        gone("Coussin en lin")
        gone("Aucun résultat")
        tap("carte-produit-6/bougie")
        see("12 €")
        tap("ajouter-au-panier")
        rule.runOnIdle { assertEquals("Bougie", Cart.added.single().title) }

        // Personne n'est connecté : ni nom, ni commande d'exemple.
        go(Route.Orders)
        see("Connectez-vous pour voir vos commandes.")
        gone("1041")
        go(Route.Account)
        see("Non connecté")

        val email = "compose-${System.currentTimeMillis()}@exemple.com"
        go(Route.Signup)
        type("Nom complet", "Lina Haddad")
        type("E-mail", email)
        type("Mot de passe", "court")
        tap("creer-mon-compte")
        see("Le mot de passe a au moins 8")
        press("OK")
        type("Mot de passe", "un bon mot de passe")
        tap("creer-mon-compte")
        see("Panier")
        go(Route.Account)
        see("Lina Haddad")
        see(email)
        see("0 commande")

        // Il choisit une photo rouge, réduite et carrée, puis l'enlève. La galerie d'Android manque ici.
        described("Choisir votre photo")
        val red = ByteArrayOutputStream()
        Bitmap.createBitmap(900, 600, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }.compress(Bitmap.CompressFormat.JPEG, 90, red)
        val photo = small(red.toByteArray())!!
        val size = Base64.decode(photo, Base64.DEFAULT).let { BitmapFactory.decodeByteArray(it, 0, it.size) }
        assertEquals(400 to 400, size.width to size.height)
        rule.runOnIdle { Account.keepPhoto { photo } }
        described("Retirer votre photo")
        rule.waitUntil(15_000) {
            rule.waitForIdle()
            val seen = rule.onNodeWithTag("avatar-cm").captureToImage().asAndroidBitmap()
            seen.getPixel(seen.width / 2, seen.height / 2).let { Color.red(it) > 200 && Color.green(it) < 60 }
        }
        tap("avatar-cm")
        see("Vous pourrez en choisir une autre.")
        press("Retirer")
        described("Choisir votre photo")

        // Il ouvre la page de paiement, revient sans payer, puis la rouvre : la même.
        go(Route.Checkout)
        type("Nom complet", "Lina Haddad")
        type("Adresse", "12 rue des Lilas, Lyon")
        tap("payer-79-70")
        paged(1)
        rule.runOnIdle { Server.refresh() }
        rule.waitForIdle()
        rule.runOnIdle { assertFalse(Cart.isEmpty) }
        tap("payer-79-70")
        paged(2)
        assertEquals(1, pages.toSet().size)
        // Il paie, puis revient dans l'application.
        URL("${pages.first()}?do=pay").readText().let { assertTrue(it, "com.example.maboutique://paid" in it) }
        rule.runOnIdle { Server.refresh() }
        see("Merci")
        gone("1042")
        rule.runOnIdle { assertTrue(Cart.isEmpty) }

        go(Route.Orders)
        see("Payée, passée le")
        see("12,00")
        val number = Regex("""\d+""").find(Account.orders.single().title)!!.value
        press("Commande nº $number")
        see("12,00")

        // À la livraison : pas de page de paiement.
        rule.runOnIdle { Cart.add("Coussin en lin", "24,90 €") }
        go(Route.Checkout)
        type("Nom complet", "Lina Haddad")
        type("Adresse", "12 rue des Lilas, Lyon")
        tap("paiement-a-la-livraison-2")
        tap("payer-79-70")
        see("Merci")
        assertEquals(2, pages.size)

        go(Route.Account)
        see("2 commandes")
        press("Se déconnecter")
        rule.waitUntil(15_000) { rule.onAllNodes(hasTestTag("se-connecter")).fetchSemanticsNodes().isNotEmpty() }
        type("E-mail", email)
        type("Mot de passe", "pas le bon mot")
        tap("se-connecter")
        see("incorrect")
        press("OK")
        tap("mot-de-passe-oublie")
        see("Recevoir le lien")
        type("E-mail", email)
        tap("recevoir-le-lien")
        see("Regardez vos e-mails")
        press("OK")
        rule.waitUntil(15_000) { rule.onAllNodes(hasTestTag("se-connecter")).fetchSemanticsNodes().isNotEmpty() }
        type("E-mail", email)
        type("Mot de passe", "un bon mot de passe")
        tap("se-connecter")
        see("Panier")

        go(Route.Settings)
        tap("supprimer-mon-compte")
        see("Cette action est définitive.")
        rule.onNode(hasText("Supprimer") and hasClickAction()).performSemanticsAction(SemanticsActions.OnClick)
        rule.waitUntil(15_000) { rule.onAllNodes(hasTestTag("se-connecter")).fetchSemanticsNodes().isNotEmpty() }
        go(Route.Account)
        see("Non connecté")
    }
}
