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
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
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
    private fun seen(text: String) = rule.onNodeWithText(text).assertExists()
    private fun gone(text: String) = rule.onAllNodesWithText(text).assertCountEquals(0)

    @Test
    fun boutique() {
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

        // Le cœur s'allume, une couleur se choisit, puis retour : la recherche est restée.
        val heart = rule.onNodeWithContentDescription("heart")
        heart.performClick()
        heart.assert(SemanticsMatcher.expectValue(SemanticsProperties.ToggleableState, ToggleableState.On))
        rule.onNodeWithTag("noir").performScrollTo().performClick()
        rule.onNodeWithContentDescription("Retour").performClick()
        seen("Aucun résultat ici pour « lampe ».")
        field().assert(hasText("lampe"))
        ask("")
        seen("Pull en laine")

        // Les filtres du catalogue, puis filtre et recherche ensemble.
        rule.onNodeWithText("Catalogue").performClick()
        rule.onNodeWithTag("sport").performClick()
        seen("Tapis de sport")
        gone("Lampe de bureau")
        ask("gourde")
        gone("Tapis de sport")
        seen("Gourde isotherme")
        rule.onNodeWithTag("tout").performClick()
        ask("")
        seen("Lampe de bureau")
    }

    @Test
    fun messagerie() {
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
    }
}
