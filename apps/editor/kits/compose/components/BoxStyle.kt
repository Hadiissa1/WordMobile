package com.example.app.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

/** Ce qu'un écran change à l'aspect d'un composant. */
data class BoxStyle(
    val color: Color? = null,
    val radius: Dp? = null,
    val border: BorderStroke? = null,
    val shadow: AppShadow? = null,
    val padding: PaddingValues? = null,
)

enum class AppShadow(val radius: Dp, val y: Dp, val alpha: Float) {
    Sm(3.dp, 1.dp, 0.10f),
    Md(10.dp, 4.dp, 0.10f),
    Lg(28.dp, 12.dp, 0.16f),
}

fun Modifier.appShadow(shadow: AppShadow, radius: Dp = 0.dp): Modifier = dropShadow(
    shape = RoundedCornerShape(radius),
    shadow = Shadow(
        radius = shadow.radius,
        color = Color.Black.copy(alpha = shadow.alpha),
        offset = DpOffset(0.dp, shadow.y),
    ),
)

/** Ombre, fond et bordure d'un composant. */
internal fun Modifier.box(
    box: BoxStyle,
    color: Color = Color.Transparent,
    radius: Dp = 0.dp,
    border: BorderStroke? = null,
): Modifier {
    val corner = box.radius ?: radius
    val shape = RoundedCornerShape(corner)
    val stroke = box.border ?: border
    return this
        .then(if (box.shadow != null) Modifier.appShadow(box.shadow, corner) else Modifier)
        .background(box.color ?: color, shape)
        .then(if (stroke != null) Modifier.border(stroke, shape) else Modifier)
}

/** Trait fin en haut : il sépare deux éléments d'une liste. */
fun Modifier.topLine(color: Color): Modifier = drawBehind {
    val width = 1.dp.toPx()
    drawLine(color, Offset(0f, width / 2), Offset(size.width, width / 2), width)
}

/** Trait fin en bas. */
fun Modifier.bottomLine(color: Color): Modifier = drawBehind {
    val width = 1.dp.toPx()
    val y = size.height - width / 2
    drawLine(color, Offset(0f, y), Offset(size.width, y), width)
}

/** Répartit la place entre les enfants, avec au moins [gap] entre eux. */
fun spaceBetween(gap: Dp): Arrangement.HorizontalOrVertical = Spaced(Arrangement.SpaceBetween, gap)

fun spaceAround(gap: Dp): Arrangement.HorizontalOrVertical = Spaced(Arrangement.SpaceAround, gap)

private class Spaced(
    private val share: Arrangement.HorizontalOrVertical,
    override val spacing: Dp,
) : Arrangement.HorizontalOrVertical {
    override fun Density.arrange(
        totalSize: Int,
        sizes: IntArray,
        layoutDirection: LayoutDirection,
        outPositions: IntArray,
    ) {
        val density = this
        with(share) { density.arrange(totalSize, sizes, layoutDirection, outPositions) }
    }

    override fun Density.arrange(totalSize: Int, sizes: IntArray, outPositions: IntArray) {
        val density = this
        with(share) { density.arrange(totalSize, sizes, outPositions) }
    }
}
