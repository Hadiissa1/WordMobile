package com.example.app.data

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.core.content.edit
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Garde un secret chiffré. La clé qui le chiffre reste dans le coffre du
 * téléphone (Android Keystore) et n'en sort pas.
 */
object Vault {
    private const val STORE = "AndroidKeyStore"
    private const val CIPHER = "AES/GCM/NoPadding"
    private const val NAME = "session"
    private var file: SharedPreferences? = null

    fun open(context: Context) {
        file = context.getSharedPreferences("vault", Context.MODE_PRIVATE)
    }

    /** `null` si rien n'est gardé, ou si ce téléphone ne sait pas le relire. */
    fun read(): String? = file?.getString(NAME, null)?.let { kept ->
        runCatching {
            val (iv, text) = kept.split(":").map { Base64.decode(it, Base64.NO_WRAP) }
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
            cipher.doFinal(text).decodeToString()
        }.getOrNull()
    }

    /** Sans coffre, rien n'est écrit : le client reste connecté jusqu'à la fermeture. */
    fun write(secret: String?) {
        val kept = secret?.let {
            runCatching {
                val cipher = Cipher.getInstance(CIPHER)
                cipher.init(Cipher.ENCRYPT_MODE, key())
                listOf(cipher.iv, cipher.doFinal(it.toByteArray())).joinToString(":") { part -> Base64.encodeToString(part, Base64.NO_WRAP) }
            }.getOrNull()
        }
        file?.edit { putString(NAME, kept) }
    }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        (store.getKey(NAME, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).run {
            init(
                KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build(),
            )
            generateKey()
        }
    }
}
