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
import com.example.app.data.Cart
import com.example.app.data.amountOf
import com.example.app.data.withAmount
import com.example.app.theme.AppColors
import com.example.app.theme.AppText

/** Les articles ajoutés depuis l'application, sous ceux du design. */
@Composable
fun CartLines() {
    val c = AppColors.current
    if (Cart.isEmpty) Text(text = "Votre panier est vide.", color = c.muted)
    val added = Cart.added
    if (added.isEmpty()) return
    Column(Modifier.fillMaxWidth()) {
        for (line in added) {
            Row(
                modifier = Modifier.fillMaxWidth().topLine(c.border).padding(vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(text = line.title)
                    Text(text = if (line.option == null) "Quantité ${line.quantity}" else "${line.option}, quantité ${line.quantity}", color = c.muted, style = AppText.caption)
                }
                Text(text = withAmount(line.price, amountOf(line.price) * line.quantity))
                AppIcon(
                    icon = AppIcons.Trash,
                    modifier = Modifier
                        .tap(label = "Retirer ${line.title}") { Cart.change(line.id, 0) }
                        .padding(8.dp),
                    size = 20.dp,
                    color = c.muted,
                )
            }
        }
    }
}
