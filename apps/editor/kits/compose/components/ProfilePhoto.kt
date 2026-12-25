package com.example.app.components

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import com.example.app.data.Account
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val SIDE = 400

/** Les initiales du client connecté, ou sa photo. On les touche pour la choisir ou l'enlever. */
@Composable
fun Modifier.profilePhoto(radius: Dp = 0.dp): Modifier {
    if (!Account.signedIn) return this
    val context = LocalContext.current.applicationContext
    val chooser = rememberLauncherForActivityResult(PickVisualMedia()) { uri ->
        if (uri != null) Account.keepPhoto { withContext(Dispatchers.IO) { small(context, uri) } }
    }
    val photo = Account.photo
    val painter = rememberAsyncImagePainter(photo)
    val state by painter.state.collectAsState()
    return this
        .tap(label = if (photo == null) "Choisir votre photo" else "Retirer votre photo") {
            if (photo == null) chooser.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) else Account.removePhoto()
        }
        .clip(RoundedCornerShape(radius))
        .drawWithContent {
            drawContent()
            if (photo != null && state is AsyncImagePainter.State.Success) {
                // La photo est carrée : elle couvre la boîte sans se déformer.
                val side = size.maxDimension
                translate((size.width - side) / 2, (size.height - side) / 2) {
                    with(painter) { draw(Size(side, side)) }
                }
            }
        }
}

/** Coupe au milieu, réduit, et laisse de côté ce que le téléphone écrit dans une photo (lieu, date). */
private fun small(context: Context, uri: Uri): String? = try {
    context.contentResolver.openInputStream(uri)?.use { it.readBytes() }?.let(::small)
} catch (_: java.io.IOException) {
    null
}

internal fun small(bytes: ByteArray): String? {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
    val room = BitmapFactory.Options().apply { inSampleSize = maxOf(1, minOf(size.outWidth, size.outHeight) / SIDE) }
    val whole = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, room) ?: return null
    val turn = when (ExifInterface(ByteArrayInputStream(bytes)).getAttributeInt(ExifInterface.TAG_ORIENTATION, 0)) {
        ExifInterface.ORIENTATION_ROTATE_90 -> 90f
        ExifInterface.ORIENTATION_ROTATE_180 -> 180f
        ExifInterface.ORIENTATION_ROTATE_270 -> 270f
        else -> 0f
    }
    val side = minOf(whole.width, whole.height)
    val fit = Matrix().apply {
        postScale(SIDE.toFloat() / side, SIDE.toFloat() / side)
        postRotate(turn)
    }
    val cut = Bitmap.createBitmap(whole, (whole.width - side) / 2, (whole.height - side) / 2, side, side, fit, true)
    val out = ByteArrayOutputStream()
    cut.compress(Bitmap.CompressFormat.JPEG, 85, out)
    return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
}
