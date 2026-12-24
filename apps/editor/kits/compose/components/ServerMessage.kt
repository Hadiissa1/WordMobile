package com.example.app.components

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import com.example.app.data.Server

/** Ce que le serveur a à dire, par-dessus l'écran. */
@Composable
fun ServerMessage() {
    val message = Server.message ?: return
    AlertDialog(
        onDismissRequest = { message.answer.complete(false) },
        title = { Text(message.title) },
        text = if (message.text.isEmpty()) null else ({ Text(message.text) }),
        confirmButton = {
            TextButton(onClick = { message.answer.complete(true) }) { Text(message.yes ?: "OK") }
        },
        dismissButton = if (message.yes == null) null else ({
            TextButton(onClick = { message.answer.complete(false) }) { Text("Annuler") }
        }),
    )
}
