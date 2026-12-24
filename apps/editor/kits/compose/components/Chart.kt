package com.example.app.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.app.theme.AppColors
import com.example.app.theme.AppText
import com.example.app.theme.LocalDark
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale

enum class ChartKind { Bar, Line, Area, Donut }

data class ChartPoint(val label: String, val value: Double, val color: Color? = null)

/** Couleurs des parts d'un anneau, lisibles aussi par une personne daltonienne. */
private val lightParts = listOf(
    Color(0xFF257DE0), Color(0xFFF47230), Color(0xFF00B894), Color(0xFFF2A600),
    Color(0xFFEE7FAC), Color(0xFF008A17), Color(0xFF6A4CE2), Color(0xFFEC4647),
)
private val darkParts = listOf(
    Color(0xFF338CED), Color(0xFFE76624), Color(0xFF00A888), Color(0xFFD28E05),
    Color(0xFFE24D8B), Color(0xFF0AAC23), Color(0xFF9887EF), Color(0xFFEB6263),
)

/** 1234.5 → « 1 234,5 ». */
private fun format(value: Double): String =
    DecimalFormat("#,##0.##", DecimalFormatSymbols(Locale.FRANCE)).format(value)

/** Graphique ; il remplit la hauteur que lui donne l'écran. [alt] dit ce qu'il montre. */
@Composable
fun Chart(
    kind: ChartKind,
    data: List<ChartPoint>,
    alt: String,
    modifier: Modifier = Modifier,
    color: Color = AppColors.current.primary,
) {
    val spoken = modifier.clearAndSetSemantics {
        contentDescription = alt
        role = Role.Image
    }
    if (kind == ChartKind.Donut) Donut(data, spoken) else Axes(kind, data, color, spoken)
}

@Composable
private fun Axes(kind: ChartKind, data: List<ChartPoint>, color: Color, modifier: Modifier) {
    val c = AppColors.current
    val max = data.maxOf { it.value }.takeIf { it > 0 } ?: 1.0
    // Beaucoup de points : un nom sur deux, sur trois...
    val every = (data.size + 6) / 7
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("max. ${format(max)}", color = c.muted, style = AppText.caption)
        Canvas(Modifier.weight(1f).fillMaxWidth().topLine(c.border).bottomLine(c.border)) {
            val step = size.width / data.size
            val points = data.mapIndexed { i, d ->
                Offset((i + 0.5f) * step, ((1 - d.value / max) * size.height).toFloat())
            }
            if (kind == ChartKind.Bar) {
                val corner = CornerRadius(4.dp.toPx())
                data.forEachIndexed { i, d ->
                    val bar = Rect(Offset(points[i].x - step * 0.31f, points[i].y), Size(step * 0.62f, size.height - points[i].y))
                    val path = Path().apply { addRoundRect(RoundRect(bar, topLeft = corner, topRight = corner)) }
                    drawPath(path, d.color ?: color)
                }
                return@Canvas
            }
            val line = Path().apply {
                points.forEachIndexed { i, p -> if (i == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y) }
            }
            if (kind == ChartKind.Area) {
                val area = Path().apply {
                    addPath(line)
                    lineTo(points.last().x, size.height)
                    lineTo(points.first().x, size.height)
                    close()
                }
                drawPath(area, color.copy(alpha = 0.18f))
            }
            drawPath(line, color, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            if (data.size <= 14) {
                points.forEachIndexed { i, p -> drawCircle(data[i].color ?: color, 4.dp.toPx(), p) }
            }
        }
        Row {
            for (i in data.indices step every) {
                Text(
                    text = data[i].label,
                    modifier = Modifier.weight(minOf(every, data.size - i).toFloat()),
                    color = c.muted,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = AppText.caption,
                )
            }
        }
    }
}

@Composable
private fun Donut(data: List<ChartPoint>, modifier: Modifier) {
    val c = AppColors.current
    val parts = if (LocalDark.current) darkParts else lightParts
    val colors = data.mapIndexed { i, d -> d.color ?: parts.getOrElse(i) { c.muted } }
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Canvas(Modifier.weight(45f).fillMaxHeight()) {
            val unit = size.minDimension / 100
            val corner = Offset(center.x - 38 * unit, center.y - 38 * unit)
            val ring = Size(76 * unit, 76 * unit)
            val stroke = Stroke(16 * unit)
            drawArc(c.border, 0f, 360f, false, corner, ring, style = stroke)
            val total = data.sumOf { it.value }
            if (total <= 0) return@Canvas
            val gap = if (data.count { it.value > 0 } > 1) 0.008 else 0.0
            var from = 0.0
            data.forEachIndexed { i, d ->
                val share = d.value / total
                if (share > gap) {
                    val start = (from * 360 - 90).toFloat()
                    drawArc(colors[i], start, ((share - gap) * 360).toFloat(), false, corner, ring, style = stroke)
                }
                from += share
            }
        }
        Column(Modifier.weight(55f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            data.forEachIndexed { i, d ->
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(10.dp).background(colors[i], RoundedCornerShape(3.dp)))
                    Text(
                        text = d.label,
                        modifier = Modifier.weight(1f),
                        color = c.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = AppText.caption,
                    )
                    Text(format(d.value), color = c.text, style = AppText.caption)
                }
            }
        }
    }
}
