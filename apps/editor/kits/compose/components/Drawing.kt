package com.example.app.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import com.example.app.theme.AppText

enum class Anchor { Start, Middle, End }

/** Une forme, dans le repère du dessin. */
sealed interface Shape {
    val fill: Color?
    val stroke: Color?
    val strokeWidth: Float
    val opacity: Float

    /** Tracé écrit comme en SVG. */
    data class Line(
        val path: String,
        override val fill: Color? = null,
        override val stroke: Color? = null,
        override val strokeWidth: Float = 2f,
        override val opacity: Float = 1f,
    ) : Shape

    /** Texte ; [y] est sa ligne de base. */
    data class Label(
        val text: String,
        val x: Float,
        val y: Float,
        val size: Float,
        val anchor: Anchor = Anchor.Start,
        override val fill: Color? = null,
        override val stroke: Color? = null,
        override val strokeWidth: Float = 2f,
        override val opacity: Float = 1f,
    ) : Shape
}

/** Dessin vectoriel : des formes dans un repère de [width] × [height]. */
@Composable
fun Drawing(
    alt: String,
    width: Float,
    height: Float,
    shapes: List<Shape>,
    modifier: Modifier = Modifier,
    maxWidth: Dp = Dp.Unspecified,
) {
    val measurer = rememberTextMeasurer()
    val paths = remember(shapes) {
        shapes.map { if (it is Shape.Line) PathParser().parsePathString(it.path).toPath() else null }
    }
    val spoken = modifier.semantics {
        contentDescription = alt
        role = Role.Image
    }
    Box(spoken, contentAlignment = Alignment.Center) {
        Canvas(Modifier.widthIn(max = maxWidth).aspectRatio(width / height)) {
            val k = size.width / width
            shapes.forEachIndexed { i, shape ->
                when (shape) {
                    is Shape.Line -> scale(k, pivot = Offset.Zero) { line(shape, paths[i]!!) }
                    is Shape.Label -> label(shape, k, measurer)
                }
            }
        }
    }
}

private fun outline(width: Float) = Stroke(width, cap = StrokeCap.Round, join = StrokeJoin.Round)

private fun DrawScope.line(shape: Shape.Line, path: Path) {
    shape.fill?.let { drawPath(path, it, shape.opacity) }
    shape.stroke?.let { drawPath(path, it, shape.opacity, outline(shape.strokeWidth)) }
}

private fun DrawScope.label(shape: Shape.Label, k: Float, measurer: TextMeasurer) {
    val style = TextStyle(fontFamily = AppText.body.fontFamily, fontSize = (shape.size * k).toSp())
    val text = measurer.measure(shape.text, style, softWrap = false)
    val left = shape.x * k - when (shape.anchor) {
        Anchor.Start -> 0f
        Anchor.Middle -> text.size.width / 2f
        Anchor.End -> text.size.width.toFloat()
    }
    val at = Offset(left, shape.y * k - text.firstBaseline)
    shape.stroke?.let {
        drawText(text, it, at, shape.opacity, drawStyle = outline(shape.strokeWidth * k))
    }
    shape.fill?.let { drawText(text, it, at, shape.opacity) }
}
