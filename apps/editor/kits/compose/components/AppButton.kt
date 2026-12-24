package com.example.app.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.app.theme.AppColors
import com.example.app.theme.AppRadius
import com.example.app.theme.AppText
import com.example.app.theme.MotionToken

enum class ButtonVariant { Primary, Secondary, Ghost }

/** [ink] : couleur du texte et de l'icône, à la place de celle de la variante. */
@Composable
fun AppButton(
    label: String,
    modifier: Modifier = Modifier,
    variant: ButtonVariant = ButtonVariant.Primary,
    icon: ImageVector? = null,
    ink: Color? = null,
    box: BoxStyle = BoxStyle(),
    press: MotionToken? = null,
    onClick: () -> Unit = {},
) {
    val c = AppColors.current
    val (text, fill) = when (variant) {
        ButtonVariant.Primary -> c.onPrimary to c.primary
        ButtonVariant.Secondary -> c.text to c.surface
        ButtonVariant.Ghost -> c.primary to Color.Transparent
    }
    val border = if (variant == ButtonVariant.Secondary) BorderStroke(1.dp, c.border) else null
    val color = ink ?: text
    Row(
        modifier = modifier
            .tap(press, onClick = onClick)
            .heightIn(min = 44.dp)
            .box(box, fill, AppRadius.md, border)
            .padding(box.padding ?: PaddingValues(horizontal = 16.dp)),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) AppIcon(icon, size = 18.dp, color = color)
        Text(
            text = label,
            modifier = Modifier.weight(1f, fill = false),
            color = color,
            textAlign = TextAlign.Center,
            style = AppText.button,
        )
    }
}
