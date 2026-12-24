package com.example.app.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.example.app.data.Added
import com.example.app.theme.AppColors
import com.example.app.theme.AppText

/** Les lignes ajoutées par un formulaire, sous celles du design. [onOpen] : ouvre la fiche de l'une d'elles. */
@Composable
fun AddedLines(added: Added, onOpen: ((String) -> Unit)? = null) {
    val c = AppColors.current
    val lines = added.lines
    if (lines.isEmpty()) return
    Column(Modifier.fillMaxWidth()) {
        for (line in lines) {
            Row(
                modifier = Modifier.fillMaxWidth().topLine(c.border).padding(vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f).then(if (onOpen == null) Modifier else Modifier.tap { onOpen(line.article) })) {
                    Text(text = line.title)
                    if (line.detail.isNotEmpty()) Text(text = line.detail, color = c.muted, style = AppText.caption)
                }
                AppIcon(
                    icon = AppIcons.Trash,
                    modifier = Modifier
                        .tap(label = "Retirer ${line.title}") { added.remove(line.i) }
                        .padding(8.dp),
                    size = 20.dp,
                    color = c.muted,
                )
            }
        }
    }
}
