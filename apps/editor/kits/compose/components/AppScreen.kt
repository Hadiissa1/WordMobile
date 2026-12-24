package com.example.app.components

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import com.example.app.theme.AppColors
import com.example.app.theme.AppTheme
import com.example.app.theme.LocalDark

/** Ce qu'un écran montre : son contenu, ou un de ses états. */
enum class ScreenStatus { Ready, Loading, Empty, Error }

/**
 * Le cadre d'un écran : à l'abri de l'encoche, clair ou sombre si le design
 * l'impose, sinon comme le téléphone. Un écran [fit] remplit le téléphone, et
 * défile seulement sur un plus petit.
 */
@Composable
fun AppScreen(
    dark: Boolean? = null,
    fit: Boolean = false,
    content: @Composable (c: AppColors) -> Unit,
) {
    AppTheme(dark ?: LocalDark.current) {
        val c = AppColors.current
        val night = LocalDark.current
        val view = LocalView.current
        val window = LocalActivity.current?.window
        SideEffect {
            if (window != null) {
                WindowCompat.getInsetsController(window, view).isAppearanceLightStatusBars = !night
            }
        }
        BoxWithConstraints(Modifier.fillMaxSize().background(c.background).safeDrawingPadding()) {
            if (fit) {
                Box(
                    modifier = Modifier
                        .verticalScroll(rememberScrollState())
                        .fillMaxWidth()
                        .heightIn(min = maxHeight)
                        .height(IntrinsicSize.Min),
                ) { content(c) }
            } else {
                content(c)
            }
        }
    }
}
