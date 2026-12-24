package com.example.app.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.app.theme.AppColors
import com.example.app.theme.AppRadius
import com.example.app.theme.AppText

enum class InputKind { Text, Email, Password, Number, Search }

/** Champ de saisie. Sans [value], il garde lui-même ce qui est écrit. [onSubmit] : touche « Envoyer » du clavier. */
@Composable
fun AppInput(
    modifier: Modifier = Modifier,
    kind: InputKind = InputKind.Text,
    label: String? = null,
    placeholder: String = "",
    value: String? = null,
    onValueChange: (String) -> Unit = {},
    onSubmit: (() -> Unit)? = null,
    box: BoxStyle = BoxStyle(),
) {
    val c = AppColors.current
    var own by rememberSaveable { mutableStateOf("") }
    val text = value ?: own
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val radius = box.radius ?: AppRadius.md
    Column(
        modifier = modifier
            .then(if (box == BoxStyle()) Modifier else Modifier.box(box, radius = radius))
            .padding(box.padding ?: PaddingValues()),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (label != null) Text(text = label, color = c.text, style = AppText.caption)
        BasicTextField(
            value = text,
            onValueChange = {
                own = it
                onValueChange(it)
            },
            modifier = Modifier
                .fillMaxWidth()
                .semantics { contentDescription = label ?: placeholder },
            textStyle = AppText.body.copy(color = c.text),
            singleLine = true,
            interactionSource = source,
            cursorBrush = SolidColor(c.primary),
            visualTransformation = if (kind == InputKind.Password) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = when (kind) {
                InputKind.Email -> KeyboardOptions(keyboardType = KeyboardType.Email)
                InputKind.Password -> KeyboardOptions(keyboardType = KeyboardType.Password)
                InputKind.Number -> KeyboardOptions(keyboardType = KeyboardType.Number)
                InputKind.Search -> KeyboardOptions(imeAction = ImeAction.Search)
                InputKind.Text -> if (onSubmit == null) KeyboardOptions.Default else KeyboardOptions(imeAction = ImeAction.Send)
            },
            keyboardActions = if (onSubmit == null) KeyboardActions.Default else KeyboardActions(onSend = { onSubmit() }),
            decorationBox = { field ->
                val shape = RoundedCornerShape(radius)
                Row(
                    modifier = Modifier
                        .heightIn(min = 44.dp)
                        .background(box.color ?: c.surface, shape)
                        .border(BorderStroke(1.dp, if (focused) c.primary else c.border), shape)
                        .padding(horizontal = 14.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (kind == InputKind.Search) AppIcon(AppIcons.Search, size = 18.dp, color = c.muted)
                    Box(Modifier.weight(1f)) {
                        if (text.isEmpty()) {
                            Text(
                                text = placeholder,
                                color = c.muted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                style = AppText.body,
                            )
                        }
                        field()
                    }
                }
            },
        )
    }
}
