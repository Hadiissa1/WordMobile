package com.example.app.components

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import com.example.app.theme.AppColors
import com.example.app.theme.AppText

@Composable
fun AppTable(
    columns: List<String>,
    rows: List<List<String>>,
    modifier: Modifier = Modifier,
    ink: Color? = null,
) {
    val c = AppColors.current
    Column(modifier) {
        Cells(columns, AppText.caption, c.muted)
        for (row in rows) Cells(row, AppText.body, ink ?: c.text, Modifier.topLine(c.border))
    }
}

@Composable
private fun Cells(cells: List<String>, style: TextStyle, color: Color, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth()) {
        for (cell in cells) {
            Text(
                text = cell,
                modifier = Modifier.weight(1f).padding(horizontal = 10.dp, vertical = 9.dp),
                color = color,
                style = style,
            )
        }
    }
}
