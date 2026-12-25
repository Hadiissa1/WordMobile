package com.example.app.data

/** Ce qu'on a choisi ou tapé, gardé en validant, et redit par les pages d'après. */
object Answers {
    fun keep(vararg answers: Pair<String, String>) {
        for ((name, value) in answers) Saved["answers/$name"] = value
    }

    fun read(name: String): String = Saved["answers/$name"].orEmpty()

    /** [drawn] est la réponse écrite dans le dessin : celle gardée sous [name] la remplace. */
    fun say(text: String, name: String, drawn: String): String {
        val said = Saved["answers/$name"]?.trim().orEmpty()
        return when {
            said.isEmpty() -> text
            !isPriced(drawn) -> text.replaceFirst(drawn, said)
            said.none(Char::isDigit) -> text
            else -> text.replaceFirst(drawn, withAmount(drawn, amountOf("$said €")))
        }
    }
}
