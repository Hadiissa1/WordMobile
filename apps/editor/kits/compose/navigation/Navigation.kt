package com.example.app.navigation

import android.net.Uri
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument

/** Comment l'écran arrive. */
enum class Transition { Push, Modal, Fade, None }

/** Passe d'un écran à l'autre. Sans `host` (aperçu, test), il ne fait rien. */
class Navigator(private val host: NavHostController? = null) {
    /** Ouvre un écran par-dessus celui-ci. [article] : celui que montre une fiche. */
    fun open(route: Route, transition: Transition = Transition.Push, article: String = "") {
        host?.navigate("${route.name}?with=${transition.name}&article=${Uri.encode(article)}")
    }

    /** Un onglet change de section : il remplace la pile d'écrans. */
    fun openTab(route: Route) {
        host?.navigate("${route.name}?with=${Transition.None.name}") {
            popUpTo(host.graph.id) { inclusive = true }
        }
    }

    fun back() {
        if (host?.previousBackStackEntry != null) host.popBackStack()
    }
}

val LocalNavigator = staticCompositionLocalOf { Navigator() }

/** L'application entière, à partir de l'écran [start]. */
@Composable
fun AppNavigation(start: Route) {
    val host = rememberNavController()
    val navigator = remember(host) { Navigator(host) }
    CompositionLocalProvider(LocalNavigator provides navigator) {
        NavHost(
            navController = host,
            startDestination = start.path,
            enterTransition = {
                when (targetState.transition) {
                    Transition.Push -> slideInHorizontally { it }
                    Transition.Modal -> slideInVertically { it }
                    Transition.Fade -> fadeIn()
                    Transition.None -> EnterTransition.None
                }
            },
            // L'écran d'avant reste dessous jusqu'à la fin.
            exitTransition = {
                if (targetState.transition == Transition.None) ExitTransition.None
                else ExitTransition.KeepUntilTransitionsFinished
            },
            popEnterTransition = { EnterTransition.None },
            popExitTransition = {
                when (initialState.transition) {
                    Transition.Push -> slideOutHorizontally { it }
                    Transition.Modal -> slideOutVertically { it }
                    Transition.Fade -> fadeOut()
                    Transition.None -> ExitTransition.None
                }
            },
        ) {
            for (route in Route.entries) {
                composable(
                    route = route.path,
                    arguments = listOf(
                        navArgument("with") { defaultValue = Transition.None.name },
                        navArgument("article") { defaultValue = "" },
                    ),
                ) { page ->
                    ScreenOf(route, page.arguments?.getString("article").orEmpty())
                }
            }
        }
    }
}

private val Route.path: String get() = "$name?with={with}&article={article}"

private val NavBackStackEntry.transition: Transition
    get() = Transition.entries.find { it.name == arguments?.getString("with") } ?: Transition.None
