package com.example.app.data

/** La fiche d'une ligne ajoutée par un formulaire : son identifiant est « + », puis son texte. */
fun addedArticle(id: String): Article? {
    if (!id.startsWith("+")) return null
    val title = id.drop(1).substringBefore('\n')
    val words = title.split(Regex("""[\s-]+""")).filter { it.firstOrNull()?.isLetter() == true }
    return Article(
        title = title,
        initials = words.takeLast(2).joinToString("") { it.take(1).uppercase() },
        detail = id.substringAfter('\n', ""),
        alt = title,
    )
}
