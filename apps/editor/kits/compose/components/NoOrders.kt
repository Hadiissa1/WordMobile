package com.example.app.components

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import com.example.app.data.Account
import com.example.app.data.Server
import com.example.app.theme.AppColors

/** À la place des commandes, quand le client n'en a pas. */
@Composable
fun NoOrders() {
    if (!Server.isOn || Account.orders.isNotEmpty()) return
    Text(
        text = if (Account.signedIn) "Vous n'avez pas encore de commande." else "Connectez-vous pour voir vos commandes.",
        color = AppColors.current.muted,
    )
}
