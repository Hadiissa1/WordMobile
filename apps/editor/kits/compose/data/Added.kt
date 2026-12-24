package com.example.app.data

import org.json.JSONArray

/** [i] : son rang parmi toutes les lignes du formulaire. [article] : ce que sa fiche ouvre. */
class AddedLine(val i: Int, val title: String, val detail: String, val article: String)

private val spaces = Regex("""[\s\u00a0\u202f]+""")
private val longNumber = Regex("""\d(?:[ -]?\d){11,}""")

/** Un long numéro (carte, compte) ne garde que ses quatre derniers chiffres. */
private fun tidy(text: String): String =
    longNumber.replace(text.replace(spaces, " ").trim()) { "•••• " + it.value.filter(Char::isDigit).takeLast(4) }

/** Les lignes qu'un formulaire a ajoutées à une liste. [shows] : celles que la recherche laisse. */
class Added(form: String, private val shows: (String) -> Boolean = { true }) {
    private val name = "added/$form"

    val lines: List<AddedLine>
        get() = Saved.texts(name).mapIndexedNotNull { i, text ->
            if (shows(text)) AddedLine(i, text.substringBefore('\n'), text.substringAfter('\n', ""), "+$text") else null
        }

    /** Le premier texte est le titre ; sans lui, rien n'est ajouté. */
    fun add(vararg texts: String) {
        val all = texts.map(::tidy)
        if (all.first().isEmpty()) return
        Saved.add(name, all.first() + "\n" + all.drop(1).filter { it.isNotEmpty() }.joinToString(", "))
    }

    fun remove(i: Int) {
        Saved[name] = JSONArray(Saved.texts(name).filterIndexed { n, _ -> n != i }).toString()
    }
}
