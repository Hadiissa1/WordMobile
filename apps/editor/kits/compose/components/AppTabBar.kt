package com.example.app.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.app.theme.AppColors
import com.example.app.theme.AppText

data class AppTab(
    val icon: ImageVector,
    val label: String,
    val onClick: () -> Unit = {},
)

@Composable
fun AppTabBar(
    tabs: List<AppTab>,
    modifier: Modifier = Modifier,
    active: Int = 0,
    box: BoxStyle = BoxStyle(),
) {
    val c = AppColors.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp)
            .box(box, c.surface)
            .then(if (box.border == null) Modifier.topLine(c.border) else Modifier)
            .padding(box.padding ?: PaddingValues()),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        tabs.forEachIndexed { i, tab ->
            val color = if (i == active) c.primary else c.muted
            Column(
                modifier = Modifier
                    .weight(1f)
                    .selectable(i == active, role = Role.Tab, onClick = tab.onClick)
                    .padding(vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                AppIcon(tab.icon, size = 22.dp, color = color)
                Text(
                    text = tab.label,
                    color = color,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = AppText.caption,
                )
            }
        }
    }
}
