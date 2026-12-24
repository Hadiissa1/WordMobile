package com.example.app.data

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.mutableStateMapOf
import androidx.core.content.edit
import org.json.JSONArray

/** Ce que l'application garde sur le téléphone : favoris, messages, panier. */
object Saved {
    private val values = mutableStateMapOf<String, String>()
    private var store: SharedPreferences? = null

    /** Relit ce qui était gardé, avant d'afficher l'application. */
    fun restore(context: Context) {
        val file = context.getSharedPreferences("saved", Context.MODE_PRIVATE)
        values.clear()
        for ((name, value) in file.all) if (value is String) values[name] = value
        store = file
    }

    operator fun get(name: String): String? = values[name]

    /** Sans mémoire (aperçu, essai), la valeur reste jusqu'à la fermeture. */
    operator fun set(name: String, value: String) {
        values[name] = value
        store?.edit { putString(name, value) }
    }

    fun isOn(name: String): Boolean = this[name] == "true"

    fun texts(name: String): List<String> {
        val list = this[name]?.let { JSONArray(it) } ?: return emptyList()
        return List(list.length()) { list.getString(it) }
    }

    fun add(name: String, text: String) {
        this[name] = JSONArray(texts(name) + text).toString()
    }
}
