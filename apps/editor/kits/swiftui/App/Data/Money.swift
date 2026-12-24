import Foundation

// Montants et quantités, tels qu'ils sont écrits dans un texte.

private let priceIn = #/[€$£]\s?\d(?:[\d.,]*\d)?|\d(?:[\d\s.,]*\d)?\s?(?:[€$£]|(?:eur|usd|da|dh|mad|dzd|tnd|fcfa)\b)/#.ignoresCase()
private let numberIn = #/\d(?:[\d\s.,]*\d)?/#
private let centsIn = #/([.,])(\d{1,2})$/#
private let thousandsIn = #/\d([\s.,])\d{3}(?!\d)/#
private let quantityIn = #/((?:quantit[ée]|quantity|qt[ée]|qty)\s*:?\s*)\d+|^([x×]\s?)\d+$/#.ignoresCase()

/// Vrai si le texte dit un prix.
func isPriced(_ text: String) -> Bool { text.contains(priceIn) }

/// « Payer 1 299,90 € » → 1299.9
func amountOf(_ text: String) -> Double {
    guard let price = text.firstMatch(of: priceIn), let number = price.output.firstMatch(of: numberIn)?.output else { return 0 }
    let decimals = number.firstMatch(of: centsIn)?.output.2.count ?? 0
    return (Double(number.filter(\.isNumber)) ?? 0) / [1, 10, 100][decimals]
}

/// Le même texte avec un autre montant, écrit de la même façon.
func withAmount(_ text: String, _ amount: Double) -> String {
    guard let price = text.firstMatch(of: priceIn), let number = price.output.firstMatch(of: numberIn) else { return text }
    let decimals = number.output.firstMatch(of: centsIn)
    let mark = decimals.map { String($0.output.1) } ?? ","
    let parts = String(format: "%.2f", max(0, amount)).split(separator: ".")
    let between = number.output.firstMatch(of: thousandsIn).map { String($0.output.1) } ?? (mark == "," ? "\u{a0}" : ",")
    var said = ""
    for (i, digit) in parts[0].enumerated() {
        if i > 0 && (parts[0].count - i) % 3 == 0 { said += between }
        said.append(digit)
    }
    if decimals != nil || parts[1] != "00" { said += "\(mark)\(parts[1])" }
    return text.replacingCharacters(in: number.range, with: said)
}

/// Le même texte avec une autre quantité, ou `nil` s'il n'en dit pas.
func withQuantity(_ text: String, _ count: Int) -> String? {
    guard let found = text.firstMatch(of: quantityIn) else { return nil }
    let before = found.output.1 ?? found.output.2 ?? ""
    return text.replacingCharacters(in: found.range, with: "\(before)\(count)")
}

/// Un montant en centimes, comme « 12,50 € ».
func written(_ cents: Int, _ currency: String) -> String {
    withAmount("0,00\u{a0}€", Double(cents) / 100)
        .replacingOccurrences(of: "€", with: ["EUR": "€", "USD": "$", "GBP": "£"][currency] ?? currency)
}
