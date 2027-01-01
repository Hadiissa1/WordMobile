package com.example.app.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.example.app.data.SAMPLES
import com.example.app.theme.AppColors
import com.example.app.theme.AppText
import com.example.app.theme.MotionToken
import java.text.Normalizer

private val ACCENTS = Regex("[\\u0300-\\u036f]")

/** La photo d'exemple qui correspond à la description d'une image. */
private fun sampleFor(alt: String): String? {
    val words = Normalizer.normalize(alt.lowercase(), Normalizer.Form.NFD).replace(ACCENTS, "")
    return SAMPLES.firstOrNull { (known, _) -> known.containsMatchIn(words) }?.second
}

/** Image : une adresse, ou une photo du dossier `assets/photos`. Sans l'une ni l'autre, une photo d'exemple ou un emplacement coloré. */
@Composable
fun AppPicture(
    alt: String,
    modifier: Modifier = Modifier,
    src: String? = null,
    fit: ContentScale = ContentScale.Crop,
    small: Boolean = false,
    ink: Color? = null,
    box: BoxStyle = BoxStyle(),
    press: MotionToken? = null,
    onClick: (() -> Unit)? = null,
) {
    var failed by remember(src) { mutableStateOf(false) }
    val sample = remember(alt) { sampleFor(alt) }
    val shown = if (failed) sample else src ?: sample
    val color = ink ?: AppColors.current.muted
    val touch = if (onClick == null && press == null) Modifier else Modifier.tap(press) { onClick?.invoke() }
    Box(
        modifier = modifier
            .then(touch)
            .semantics {
                contentDescription = alt
                role = Role.Image
            }
            .heightIn(min = 48.dp)
            .box(box, Color(0x29808080))
            .clip(RoundedCornerShape(box.radius ?: 0.dp))
            .padding(box.padding ?: PaddingValues()),
        contentAlignment = Alignment.Center,
    ) {
        if (shown != null) {
            AsyncImage(
                model = if (shown.startsWith("photos/")) "file:///android_asset/$shown" else shown,
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = fit,
                onError = { failed = true },
            )
        } else {
            Column(
                modifier = Modifier.clearAndSetSemantics {},
                verticalArrangement = Arrangement.spacedBy(4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                AppIcon(AppIcons.Image, size = 28.dp, color = color)
                if (!small) {
                    Text(
                        text = alt,
                        color = color,
                        textAlign = TextAlign.Center,
                        overflow = TextOverflow.Ellipsis,
                        maxLines = 2,
                        style = AppText.caption,
                    )
                }
            }
        }
    }
}
