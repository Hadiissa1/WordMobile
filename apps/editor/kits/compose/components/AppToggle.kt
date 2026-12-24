package com.example.app.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.example.app.data.Saved
import com.example.app.theme.AppColors
import com.example.app.theme.MotionToken

/** Cœur et signet se remplissent ; lecture et pause s'échangent. */
enum class ToggleKind(val off: ImageVector, val on: ImageVector, val fills: Boolean) {
    Heart(AppIcons.Heart, AppIcons.HeartFilled, true),
    Bookmark(AppIcons.Bookmark, AppIcons.BookmarkFilled, true),
    Play(AppIcons.Play, AppIcons.Pause, false),
    Pause(AppIcons.Pause, AppIcons.Play, false),
}

/**
 * Icône qui bascule au toucher. Avec [name], son état reste sur le téléphone ;
 * sans lui, il s'oublie avec l'écran.
 */
@Composable
fun AppToggle(
    kind: ToggleKind,
    label: String,
    modifier: Modifier = Modifier,
    size: Dp = 24.dp,
    color: Color = AppColors.current.text,
    press: MotionToken? = null,
    name: String? = null,
) {
    var own by rememberSaveable { mutableStateOf(false) }
    val active = if (name == null) own else Saved.isOn(name)
    AppIcon(
        icon = if (active) kind.on else kind.off,
        modifier = Modifier
            .tap(press, label) {
                if (name == null) own = !active else Saved[name] = "${!active}"
            }
            .semantics { toggleableState = ToggleableState(active) }
            .then(modifier),
        size = size,
        color = if (active && kind.fills) AppColors.current.primary else color,
    )
}
