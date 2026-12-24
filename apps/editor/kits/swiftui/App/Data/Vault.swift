import Foundation
import Security

/// Garde la clé du client dans le trousseau de l'iPhone.
enum Vault {
    private static var item: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: Bundle.main.bundleIdentifier ?? "app",
            kSecAttrAccount as String: "session",
        ]
    }

    static func read() -> String? {
        var asked = item
        asked[kSecReturnData as String] = true
        var found: CFTypeRef?
        guard SecItemCopyMatching(asked as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    /// Sans trousseau, le client reste connecté jusqu'à la fermeture.
    static func write(_ secret: String?) {
        SecItemDelete(item as CFDictionary)
        guard let secret else { return }
        var kept = item
        kept[kSecValueData as String] = Data(secret.utf8)
        kept[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(kept as CFDictionary, nil)
    }
}
