package com.example.app.components

import java.text.Normalizer

private val marks = Regex("""[\u0300-\u036f]""")
private val separators = Regex("""[\s\u00a0\u202f.,;:!?'’"«»()/+-]+""")

/** Sans accents ni majuscules, coupé en mots. */
private fun words(text: String): List<String> =
    marks.replace(Normalizer.normalize(text, Normalizer.Form.NFD), "")
        .lowercase()
        .split(separators)
        .filter { it.isNotEmpty() }

private fun stem(word: String): String =
    if (word.length > 3 && (word.endsWith('s') || word.endsWith('x'))) word.dropLast(1) else word

/** Chaque mot cherché commence un mot du texte ; « Pizzas » trouve « pizza ». */
fun matches(text: String, query: String): Boolean {
    val all = words(text)
    return words(query).all { q -> all.any { it.startsWith(stem(q)) } }
}

/** Ce que la recherche laisse à l'écran. */
class Found(private val asked: List<String>, private val shown: Set<String>) {
    /** Vrai pour un texte que les demandes laissent. */
    fun fits(text: String): Boolean = asked.all { matches(text, it) }

    /** Vrai si l'un de ces éléments reste affiché. */
    fun shows(vararg names: String): Boolean = names.any { it in shown }

    /** On cherche, et rien ne reste. */
    val none: Boolean get() = asked.isNotEmpty() && shown.isEmpty()
}

/**
 * Cherche dans les éléments d'un écran ([texts] : nom, textes où chercher).
 * Une demande vide montre tout ; plusieurs demandes s'ajoutent.
 */
fun search(queries: List<String>, vararg texts: Pair<String, String>): Found {
    val asked = queries.filter { it.isNotBlank() }
    val shown = texts.filter { (_, text) -> asked.all { matches(text, it) } }.map { it.first }
    return Found(asked, shown.toSet())
}
