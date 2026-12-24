package com.example.app.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.example.app.theme.AppColors
import com.example.app.theme.AppText

/** Un élément d'une autre page, que la recherche trouve aussi. */
class OtherPage(val title: String, val page: String, val text: String, val onClick: () -> Unit)

/** Sous la recherche : dit que rien n'est trouvé ici, et ce qui l'est dans les autres pages. */
@Composable
fun SearchResults(none: Boolean, query: String = "", others: List<OtherPage> = emptyList()) {
    val c = AppColors.current
    val asked = query.trim()
    val found = if (asked.isEmpty()) emptyList() else others.filter { matches(it.text, asked) }.take(5)
    if (!none && found.isEmpty()) return
    Column(
        modifier = Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (none) {
            Text(
                text = if (asked.isEmpty()) "Aucun résultat." else "Aucun résultat ici pour « $asked ».",
                color = c.muted,
            )
        }
        if (found.isNotEmpty()) {
            Text(text = "Dans les autres pages", color = c.muted, style = AppText.caption)
        }
        for (other in found) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .tap(onClick = other.onClick)
                    .topLine(c.border)
                    .heightIn(min = 44.dp)
                    .padding(top = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(text = other.title)
                    Text(text = other.page, color = c.muted, style = AppText.caption)
                }
                AppIcon(AppIcons.ChevronRight, size = 20.dp, color = c.muted)
            }
        }
    }
}
