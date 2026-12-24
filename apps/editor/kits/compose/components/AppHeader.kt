package com.example.app.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.app.theme.AppColors
import com.example.app.theme.AppText

data class HeaderAction(
    val icon: ImageVector,
    val label: String,
    /** Un cœur ou un signet qui s'allume, au lieu d'un bouton. */
    val toggle: ToggleKind? = null,
    /** Nom sous lequel il reste sur le téléphone. */
    val saved: String? = null,
    val onClick: () -> Unit = {},
)

@Composable
fun AppHeader(
    title: String,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
    actions: List<HeaderAction> = emptyList(),
    ink: Color? = null,
    box: BoxStyle = BoxStyle(),
) {
    val c = AppColors.current
    val color = ink ?: c.text
    Row(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .box(box, c.surface)
            .then(if (box.border == null) Modifier.bottomLine(c.border) else Modifier)
            .padding(box.padding ?: PaddingValues(horizontal = 8.dp)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) BarButton(AppIcons.Back, "Retour", color, onBack)
        Text(
            text = title,
            modifier = Modifier.weight(1f).padding(horizontal = 4.dp).semantics { heading() },
            color = color,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            style = AppText.subtitle,
        )
        for (action in actions) {
            if (action.toggle != null) {
                AppToggle(action.toggle, action.label, Modifier.padding(horizontal = 4.dp, vertical = 10.dp), color = color, name = action.saved)
            } else {
                BarButton(action.icon, action.label, color, action.onClick)
            }
        }
    }
}

@Composable
private fun BarButton(icon: ImageVector, label: String, color: Color, onClick: () -> Unit) {
    Box(
        Modifier
            .tap(label = label, onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 10.dp),
    ) {
        AppIcon(icon, color = color)
    }
}
