import Foundation
import Observation

/// Ce que l'application garde sur le téléphone : favoris, messages, panier.
@MainActor
@Observable
final class Saved {
    private static let key = "saved"
    private var values = UserDefaults.standard.dictionary(forKey: Saved.key) ?? [:]

    subscript(name: String) -> Any? {
        get { values[name] }
        set {
            values[name] = newValue
            UserDefaults.standard.set(values, forKey: Self.key)
        }
    }

    func isOn(_ name: String) -> Bool {
        self[name] as? Bool ?? false
    }

    func texts(_ name: String) -> [String] {
        self[name] as? [String] ?? []
    }

    func add(_ text: String, to name: String) {
        self[name] = texts(name) + [text]
    }
}

@MainActor let saved = Saved()
