package com.example.app.components

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import com.example.app.data.PHOTOS
import java.text.Normalizer

/** Une forme d'un dessin d'exemple. */
data class PhotoShape(
    val path: String,
    val fill: Color? = null,
    val stroke: Color? = null,
    val width: Float = 1f,
    val opacity: Float = 1f,
)

/** Dessin d'exemple d'une photo, dans un repère de 100 × 100. */
data class PhotoDrawingData(
    /** Mots qui l'appellent, sans accents ni majuscules. */
    val words: Regex,
    /** Dégradé du fond. */
    val sky: List<Color>,
    /** Le dessin remplit le cadre ; sinon il y tient en entier. */
    val scene: Boolean = false,
    val shapes: List<PhotoShape>,
)

private val ACCENTS = Regex("[\\u0300-\\u036f]")

/** Le dessin d'exemple qui correspond à la description d'une photo. */
fun drawingFor(alt: String): PhotoDrawingData? {
    val words = Normalizer.normalize(alt.lowercase(), Normalizer.Form.NFD).replace(ACCENTS, "")
    return PHOTOS.firstOrNull { it.words.containsMatchIn(words) }
}

/** Dessin d'exemple, tant que la vraie photo manque. */
@Composable
fun PhotoDrawing(drawing: PhotoDrawingData, modifier: Modifier = Modifier) {
    val paths = remember(drawing) {
        drawing.shapes.map { PathParser().parsePathString(it.path).toPath() }
    }
    Canvas(modifier) {
        val (w, h) = size
        drawRect(Brush.linearGradient(drawing.sky, Offset(w * 0.25f, 0f), Offset(w * 0.75f, h)))
        val k = if (drawing.scene) maxOf(w, h) / 100f else minOf(w, h) / 116f
        withTransform({
            translate(w / 2 - 50 * k, h / 2 - 50 * k)
            scale(k, k, Offset.Zero)
        }) {
            drawing.shapes.forEachIndexed { i, shape ->
                shape.fill?.let { drawPath(paths[i], it, shape.opacity) }
                shape.stroke?.let {
                    val line = Stroke(shape.width, cap = StrokeCap.Round, join = StrokeJoin.Round)
                    drawPath(paths[i], it, shape.opacity, line)
                }
            }
        }
    }
}
