// Les mêmes gestes que e2e/live.mjs, dans l'application Compose entière.
// Copié par check-compose.mjs dans l'application qui réunit les projets.
import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import org.junit.Assert.assertEquals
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
@Config(sdk = [36], qualifiers = "w393dp-h852dp-mdpi")
class VivantTest {
    @get:Rule
    val rule = createComposeRule()

    private fun open(app: @Composable () -> Unit) = rule.setContent { app() }
    private fun field() = rule.onNode(hasSetTextAction())
    private fun ask(text: String) {
        field().performTextClearance()
        if (text.isNotEmpty()) field().performTextInput(text)
    }
    private fun type(label: String, text: String) = rule.onNodeWithContentDescription(label).performScrollTo().performTextInput(text)
    private fun seen(text: String) = rule.onNodeWithText(text).assertExists()
    private fun seen(text: String, times: Int) = rule.onAllNodesWithText(text).assertCountEquals(times)
    private fun heart(on: Boolean) = rule.onNodeWithContentDescription("heart")
        .assert(SemanticsMatcher.expectValue(SemanticsProperties.ToggleableState, ToggleableState(on)))
    private fun card(title: String) = rule.onNodeWithText(title).performScrollTo().performClick()
    private fun tap(tag: String) = rule.onNodeWithTag(tag).performScrollTo().performClick()
    /** Un bouton toujours visible, en bas de l'écran. */
    private fun press(tag: String) = rule.onNodeWithTag(tag).assertIsDisplayed().performClick()
    private fun back() = rule.onNodeWithContentDescription("Retour").performClick()
    private fun gone(text: String) = rule.onAllNodesWithText(text).assertCountEquals(0)

    @Test
    fun boutique() {
        val phone = RuntimeEnvironment.getApplication()
        val saved = com.example.maboutique.data.Saved
        saved.restore(phone)
        open {
            com.example.maboutique.theme.AppTheme {
                com.example.maboutique.navigation.AppNavigation(com.example.maboutique.navigation.Route.Home)
            }
        }
        ask("BASKET")
        seen("Baskets blanches")
        gone("Pull en laine")
        // La ligne vide a disparu avec ses deux cartes.
        rule.onNodeWithTag("produits-2").assertDoesNotExist()

        // Rien ici, mais le catalogue l'a : le résultat ouvre la fiche.
        ask("lampe")
        seen("Aucun résultat ici pour « lampe ».")
        rule.onNodeWithText("Lampe de bureau").performClick()
        rule.onNodeWithTag("ajouter-au-panier").assertIsDisplayed()
        // La fiche est celle de la lampe.
        seen("Lampe de bureau")
        seen("45,00\u00a0€")

        // Le cœur s'allume, une couleur se choisit, puis retour : la recherche est restée.
        rule.onNodeWithContentDescription("heart").performClick()
        heart(on = true)
        tap("noir")
        back()
        seen("Aucun résultat ici pour « lampe ».")
        field().assert(hasText("lampe"))
        ask("")
        seen("Pull en laine")

        // Les filtres du catalogue, puis filtre et recherche ensemble.
        rule.onNodeWithText("Catalogue").performClick()
        rule.onNodeWithTag("sport").performClick()
        seen("Tapis de sport")
        gone("Lampe de bureau")
        ask("haltères")
        gone("Tapis de sport")
        seen("Haltères en fonte")
        rule.onNodeWithTag("tout").performClick()
        ask("")

        // Chaque article a sa fiche et son cœur : celui de la lampe est resté allumé.
        card("Veste légère")
        seen("89,00\u00a0€")
        heart(on = false)
        back()
        card("Lampe de bureau")
        heart(on = true)

        // La lampe va dans le panier, puis le sac ; quantité, prix et totaux suivent.
        rule.onNodeWithTag("ajouter-au-panier").performClick()
        seen("Lampe de bureau")
        seen("45,00 €")
        seen("124,70\u00a0€", times = 2)
        rule.onNodeWithText("Catalogue").performClick()
        card("Sac en toile")
        rule.onNodeWithTag("ajouter-au-panier").performClick()
        seen("Marin, quantité 2")
        seen("79,80\u00a0€")
        seen("164,60\u00a0€", times = 2)
        rule.onNodeWithTag("icon-trash-2").performClick()
        gone("Haltères en fonte")
        tap("passer-au-paiement")
        seen("Payer 124,80\u00a0€")
        // Toucher un moyen de paiement le choisit.
        rule.onNodeWithTag("carte-bancaire-2").assert(hasText("Choisi"))
        tap("paiement-a-la-livraison-2")
        rule.onNodeWithTag("paiement-a-la-livraison-2").assert(hasText("Choisi"))
        rule.onNodeWithTag("carte-bancaire-2").assert(!hasText("Choisi"))
        back()

        // L'application se ferme et se rouvre : tout est encore là.
        saved.restore(phone)
        seen("Marin, quantité 2")
        seen("Lampe de bureau")
        gone("Haltères en fonte")
        assertTrue(saved.isOn("product/header-0/lampe-de-bureau"))
        rule.onNodeWithContentDescription("Retirer Lampe de bureau").performClick()
        gone("Lampe de bureau")
        // Le sac en noir a sa propre ligne ; une fois payé, le panier est vide.
        rule.onNodeWithText("Catalogue").performClick()
        card("Sac en toile")
        tap("noir")
        rule.onNodeWithTag("ajouter-au-panier").performClick()
        seen("Noir, quantité 1")
        seen("Marin, quantité 2")
        tap("passer-au-paiement")
        rule.onNodeWithTag("payer-79-70").performClick()
        seen("Merci\u00a0!")
        seen("119,70\u00a0€")
        rule.onNodeWithTag("retour-a-l-accueil").performClick()
        rule.onNodeWithText("Panier").performClick()
        seen("Votre panier est vide.")
        seen("0,00\u00a0€", times = 2)
    }

    @Test
    fun montants() {
        for ((text, other, written) in listOf(
            Triple("Payer 1 299,90 €", 2599.8, "Payer 2 599,80 €"),
            Triple("$1,299.90", 12.5, "$12.50"),
            Triple("2.500 DA", 12500.0, "12.500 DA"),
            Triple("12 €", 18.5, "18,50 €"),
            Triple("12 €", 1200.0, "1\u00a0200 €"),
        )) assertEquals(written, com.example.maboutique.data.withAmount(text, other))
        assertEquals(1299.9, com.example.maboutique.data.amountOf("Payer 1 299,90 €"), 0.0)
        assertEquals("Taille 42, quantité 3", com.example.maboutique.data.withQuantity("Taille 42, quantité 1", 3))
        assertEquals("x3", com.example.maboutique.data.withQuantity("x2", 3))
    }

    @Test
    fun messagerie() {
        val phone = RuntimeEnvironment.getApplication()
        com.example.allo.data.Saved.restore(phone)
        open {
            com.example.allo.theme.AppTheme {
                com.example.allo.navigation.AppNavigation(com.example.allo.navigation.Route.Home)
            }
        }
        ask("zoe")
        rule.onNodeWithText("Zoé Lambert").performClick()
        ask("J'arrive !")
        rule.onNodeWithContentDescription("Envoyer").performClick()
        rule.onNodeWithText("J'arrive !").assertIsDisplayed()
        field().performTextInput("Garde-moi une place.")
        field().performImeAction()
        rule.onNodeWithText("Garde-moi une place.").assertIsDisplayed()
        com.example.allo.data.Saved.restore(phone)
        seen("J'arrive !")
        seen("Garde-moi une place.")

        // Une autre discussion porte le nom touché, et garde ses propres messages.
        back()
        ask("")
        card("Paul Girard")
        seen("Paul Girard")
        gone("J'arrive !")
        back()
        // La fiche est celle de la personne, et « Écrire » mène à sa discussion.
        rule.onNodeWithText("Contacts").performClick()
        card("Paul Girard")
        seen("Contact")
        seen("Paul Girard")
        seen("PG")
        seen("Vu à 10 h 30")
        gone("Zoé Lambert")
        tap("ecrire")
        seen("Paul Girard")
        gone("Zoé Lambert")

        // Un formulaire ajoute sa ligne à la liste ; la recherche la trouve comme les autres.
        back()
        back()
        rule.onNodeWithContentDescription("plus").performClick()
        type("Nom", "Camille Durand")
        type("Téléphone", "06 12 34 56 78")
        press("enregistrer-le-contact")
        seen("Camille Durand")
        seen("06 12 34 56 78")
        // Touchée, elle ouvre sa propre fiche, puis sa propre discussion.
        card("Camille Durand")
        seen("CD")
        gone("Zoé Lambert")
        tap("ecrire")
        seen("Camille Durand")
        back()
        back()
        ask("camille")
        seen("Camille Durand")
        gone("Paul Girard")
        gone("Aucun résultat ici pour « camille ».")
        ask("paul")
        gone("Camille Durand")
        ask("")
        com.example.allo.data.Saved.restore(phone)
        rule.onNodeWithContentDescription("Retirer Camille Durand").performScrollTo().performClick()
        gone("Camille Durand")
    }

    @Test
    fun rendezVous() {
        com.example.biensuivi.data.Saved.restore(RuntimeEnvironment.getApplication())
        open {
            com.example.biensuivi.theme.AppTheme {
                com.example.biensuivi.navigation.AppNavigation(com.example.biensuivi.navigation.Route.Home)
            }
        }
        // Le soignant, l'heure et le motif suivent jusqu'aux rendez-vous et à l'accueil.
        card("Dr Paul Girard")
        tap("11-h-40")
        press("prendre-rendez-vous")
        seen("Dernière étape")
        seen("Dr Paul Girard")
        seen("Jeudi 12 juin à 11 h 40")
        type("Motif", "Mal de dents")
        press("confirmer")
        press("voir-mes-rendez-vous")
        seen("Jeudi 12 juin à 11 h 40")
        seen("Mal de dents")
        gone("Dr Inès Moreau")
        rule.onNodeWithText("Accueil").performClick()
        seen("Jeudi 12 juin à 11 h 40")
        gone("Jeudi 12 juin à 9 h 15")
    }

    @Test
    fun reponses() {
        val answers = com.example.mabanque.data.Answers
        com.example.mabanque.data.Saved.restore(RuntimeEnvironment.getApplication())
        val text = "Paul recevra 50,00 €."
        assertEquals(text, answers.say(text, "montant", "50,00 €"))
        answers.keep("montant" to "1080,5")
        assertEquals("Paul recevra 1\u00a0080,50 €.", answers.say(text, "montant", "50,00 €"))
        answers.keep("montant" to "beaucoup")
        assertEquals(text, answers.say(text, "montant", "50,00 €"))
    }

    @Test
    fun lignes() {
        com.example.maboutique.data.Saved.restore(RuntimeEnvironment.getApplication())
        val cards = com.example.maboutique.data.Added("carte")
        cards.add("4242 4242 4242 1881", "", "09/28")
        cards.add(" ", "rien")
        assertEquals(listOf("•••• 1881" to "09/28"), cards.lines.map { it.title to it.detail })
    }
}
