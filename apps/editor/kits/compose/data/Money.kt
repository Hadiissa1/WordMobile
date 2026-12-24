package com.example.app.data

import java.util.Locale

// Montants et quantités, tels qu'ils sont écrits dans un texte.

private const val SPACE = """\s\u00a0\u202f"""
private val price = Regex(
    """[€$£][$SPACE]?\d(?:[\d.,]*\d)?|\d(?:[\d$SPACE.,]*\d)?[$SPACE]?(?:[€$£]|(?:eur|usd|da|dh|mad|dzd|tnd|fcfa)\b)""",
    RegexOption.IGNORE_CASE,
)
private val number = Regex("""\d(?:[\d$SPACE.,]*\d)?""")
private val cents = Regex("""([.,])(\d{1,2})$""")
private val thousands = Regex("""\d([$SPACE.,])\d{3}(?!\d)""")
private val quantity = Regex(
    """((?:quantit[ée]|quantity|qt[ée]|qty)\s*:?\s*)\d+|^([x×]\s?)\d+$""",
    RegexOption.IGNORE_CASE,
)

/** Vrai si le texte dit un prix. */
fun isPriced(text: String): Boolean = price.containsMatchIn(text)

/** « Payer 1 299,90 € » → 1299.9 */
fun amountOf(text: String): Double {
    val written = price.find(text)?.let { number.find(it.value) }?.value ?: return 0.0
    val decimals = cents.find(written)?.groupValues?.get(2).orEmpty()
    return written.filter(Char::isDigit).toDouble() / listOf(1, 10, 100)[decimals.length]
}

/** Le même texte avec un autre montant, écrit de la même façon. */
fun withAmount(text: String, amount: Double): String {
    val at = price.find(text) ?: return text
    val written = number.find(at.value) ?: return text
    val decimals = cents.find(written.value)
    val mark = decimals?.groupValues?.get(1) ?: ","
    val parts = String.format(Locale.ROOT, "%.2f", amount.coerceAtLeast(0.0)).split(".")
    val between = thousands.find(written.value)?.groupValues?.get(1) ?: if (mark == ",") "\u00a0" else ","
    val whole = parts[0].reversed().chunked(3).joinToString(between).reversed()
    val from = at.range.first + written.range.first
    val said = if (decimals != null || parts[1] != "00") whole + mark + parts[1] else whole
    return text.replaceRange(from, from + written.value.length, said)
}

/** Le même texte avec une autre quantité, ou `null` s'il n'en dit pas. */
fun withQuantity(text: String, count: Int): String? {
    val at = quantity.find(text) ?: return null
    return text.replaceRange(at.range, at.groupValues[1] + at.groupValues[2] + count)
}

/** Un montant en centimes, comme « 12,50 € ». */
fun written(cents: Int, currency: String): String =
    withAmount("0,00\u00a0€", cents / 100.0).replace("€", mapOf("EUR" to "€", "USD" to "$", "GBP" to "£")[currency] ?: currency)
