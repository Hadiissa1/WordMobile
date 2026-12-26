package com.example.app.components

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.example.app.theme.MotionToken

enum class EnterEffect { Fade, FadeUp, SlideUp, ScaleIn, SlideLeft, SlideRight, DropIn, FlipIn }

/** La personne a coupé les animations de son téléphone. */
@Composable
internal fun reducedMotion(): Boolean {
    val resolver = LocalContext.current.contentResolver
    return remember(resolver) {
        Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
}

/** Animation d'apparition. [delay] est en millisecondes. */
@Composable
fun Modifier.enter(effect: EnterEffect, timing: MotionToken, delay: Int = 0): Modifier {
    val still = reducedMotion()
    val progress = remember { Animatable(if (still) 1f else 0f) }
    LaunchedEffect(Unit) {
        progress.animateTo(1f, tween(timing.duration, delay, timing.easing))
    }
    val screen = LocalWindowInfo.current.containerSize.height
    return graphicsLayer {
        val p = progress.value
        if (effect != EnterEffect.SlideUp) alpha = p.coerceIn(0f, 1f)
        when (effect) {
            EnterEffect.FadeUp -> translationY = 16.dp.toPx() * (1 - p)
            EnterEffect.SlideUp -> translationY = screen * (1 - p)
            EnterEffect.ScaleIn -> {
                scaleX = 0.9f + 0.1f * p
                scaleY = scaleX
            }
            EnterEffect.SlideLeft -> translationX = 40.dp.toPx() * (1 - p)
            EnterEffect.SlideRight -> translationX = -40.dp.toPx() * (1 - p)
            EnterEffect.DropIn -> translationY = -40.dp.toPx() * (1 - p)
            EnterEffect.FlipIn -> rotationX = 80f * (1 - p)
            EnterEffect.Fade -> Unit
        }
    }
}

/** Bloc de chargement : l'opacité va et vient tant qu'il est affiché. */
@Composable
fun Modifier.pulse(timing: MotionToken): Modifier {
    if (reducedMotion()) return this
    val at by backAndForth(timing)
    return graphicsLayer { alpha = 1f - 0.55f * at }
}

/** Monte et descend doucement tant qu'il est affiché. */
@Composable
fun Modifier.floating(timing: MotionToken): Modifier {
    if (reducedMotion()) return this
    val at by backAndForth(timing)
    return graphicsLayer { translationY = -8.dp.toPx() * at }
}

/** Une valeur qui va de 0 à 1 et revient. */
@Composable
private fun backAndForth(timing: MotionToken): State<Float> =
    rememberInfiniteTransition("loop").animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            tween(timing.duration, easing = timing.easing),
            RepeatMode.Reverse,
        ),
        label = "loop",
    )

/**
 * Zone à toucher. Elle rétrécit un peu sous le doigt si [press] est donné,
 * sinon elle pâlit. [label] est lu quand le contenu ne suffit pas.
 */
@Composable
fun Modifier.tap(
    press: MotionToken? = null,
    label: String? = null,
    onClick: () -> Unit = {},
): Modifier {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed && press != null) 0.97f else 1f,
        animationSpec = if (press == null || reducedMotion()) snap() else tween(press.duration, easing = press.easing),
        label = "press",
    )
    return this
        .graphicsLayer {
            scaleX = scale
            scaleY = scale
            alpha = if (pressed && press == null) 0.7f else 1f
        }
        .clickable(source, indication = null, role = Role.Button, onClick = onClick)
        .then(
            if (label == null) Modifier else Modifier.semantics { contentDescription = label },
        )
}
