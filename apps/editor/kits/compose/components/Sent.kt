package com.example.app.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.example.app.theme.AppColors

/** Les messages envoyés depuis cet écran, à droite. Le dernier vient à l'écran. */
@Composable
fun Sent(messages: List<String>) {
    if (messages.isEmpty()) return
    val c = AppColors.current
    val last = remember { BringIntoViewRequester() }
    LaunchedEffect(messages.size) {
        // La bulle doit d'abord être placée.
        withFrameNanos {}
        last.bringIntoView()
    }
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        messages.forEachIndexed { i, message ->
            Box(
                modifier = Modifier
                    .align(Alignment.End)
                    .fillMaxWidth(0.82f)
                    .then(if (i == messages.lastIndex) Modifier.bringIntoViewRequester(last) else Modifier),
                contentAlignment = Alignment.CenterEnd,
            ) {
                Text(
                    text = message,
                    modifier = Modifier
                        .background(c.primary, RoundedCornerShape(18.dp))
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    color = c.onPrimary,
                )
            }
        }
    }
}
