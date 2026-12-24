package com.example.app.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseOutCubic
import androidx.compose.animation.core.tween
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import com.example.app.theme.MotionToken
import kotlin.math.roundToLong

/** Texte dont le nombre défile de zéro à sa valeur. [delay] est en millisecondes. */
@Composable
fun CountUp(
    text: String,
    timing: MotionToken,
    modifier: Modifier = Modifier,
    delay: Int = 0,
    style: TextStyle = LocalTextStyle.current,
    color: Color = Color.Unspecified,
) {
    val still = reducedMotion()
    val progress = remember { Animatable(if (still) 1f else 0f) }
    LaunchedEffect(Unit) {
        progress.animateTo(1f, tween(timing.duration, delay, EaseOutCubic))
    }
    Text(
        text = countAt(text, progress.value),
        modifier = modifier.semantics { contentDescription = text },
        style = style.copy(fontFeatureSettings = "tnum"),
        color = color,
    )
}

private val number = Regex("""\d(?:[\d\s.,]*\d)?""")
private val decimals = Regex("""[.,](\d{1,2})$""")

/** Le premier nombre à la part [p] de sa valeur ; espaces, virgule et unité restent. */
internal fun countAt(text: String, p: Float): String {
    val found = number.find(text) ?: return text
    val digits = found.value.filter { it in '0'..'9' }
    if (p >= 1f || digits.length > 15) return text
    val kept = (decimals.find(found.value)?.groupValues?.get(1)?.length ?: 0) + 1
    var left = (digits.toLong() * p.toDouble()).roundToLong().toString().padStart(kept, '0')
    val out = StringBuilder()
    for (char in found.value.reversed()) {
        if (left.isEmpty()) break
        if (char in '0'..'9') {
            out.append(left.last())
            left = left.dropLast(1)
        } else {
            out.append(char)
        }
    }
    return text.replaceRange(found.range, out.reverse())
}
