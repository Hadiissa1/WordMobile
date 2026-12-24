import Foundation
import Observation

/// Un article de la base ou une commande du client, prêt à s'afficher.
struct Item: Identifiable {
    let id: String
    let title: String
    let price: String
    let detail: String
    var src: String?
}

/// Des cartes côte à côte.
struct ItemRow: Identifiable {
    let items: [Item]
    var id: String { items[0].id }
}

/// Coupe une liste en rangées.
func rowsOf(_ list: [Item], _ size: Int) -> [ItemRow] {
    stride(from: 0, to: list.count, by: size).map { ItemRow(items: Array(list[$0..<min($0 + size, list.count)])) }
}

/// Ce que le serveur répond : `data`, ou `error` à dire au client.
struct Answer {
    var data: Data?
    var error = ""

    func read<T: Decodable>(_ type: T.Type) -> T? {
        data.flatMap { try? JSONDecoder().decode(type, from: $0) }
    }
}

/// Un message affiché par-dessus l'écran. `yes` : une question, et le mot qui l'accepte.
struct Message {
    let title: String
    let text: String
    let yes: String?
}

/// Les demandes au serveur, et les messages au client.
@MainActor
@Observable
final class Server {
    let address: String
    var isOn: Bool { !address.isEmpty }
    private(set) var message: Message?

    /// La clé du client connecté ; `nil` si personne ne l'est.
    @ObservationIgnored var session: String?
    /// Appelé quand le serveur ne connaît plus cette clé.
    @ObservationIgnored var onSignedOut: () -> Void = {}
    /// Ce qu'il faut relire à l'ouverture, et au retour dans l'application.
    @ObservationIgnored var refreshers: [() async -> Void] = []
    @ObservationIgnored private var waiting: CheckedContinuation<Bool, Never>?

    init() {
        var address = serverAddress
        #if DEBUG
            // Pendant le travail, Xcode peut en donner une autre (Product > Scheme > Edit Scheme).
            address = ProcessInfo.processInfo.environment["API_URL"] ?? address
        #endif
        while address.hasSuffix("/") { address.removeLast() }
        self.address = address
    }

    /// L'adresse complète d'une photo : celles du serveur commencent par « / ».
    func photo(_ path: String?) -> String? {
        path.map { $0.hasPrefix("/") ? address + $0 : $0 }
    }

    /// Une demande finit même si le client change d'écran.
    func run(_ work: @escaping () async -> Void) {
        Task { await work() }
    }

    func refresh() {
        guard isOn else { return }
        for read in refreshers { run(read) }
    }

    func ask(_ method: String, _ path: String, _ body: [String: Any]? = nil) async -> Answer {
        guard let url = URL(string: address + path) else { return Answer(error: "L'adresse du serveur est incorrecte.") }
        let key = session
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        request.httpMethod = method
        if let key { request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        }
        guard let (data, response) = try? await URLSession.shared.data(for: request), let status = (response as? HTTPURLResponse)?.statusCode else {
            return Answer(error: "Vérifiez la connexion, puis réessayez.")
        }
        // Entre-temps, le client a pu se déconnecter.
        if status == 401 && key != nil && key == session { onSignedOut() }
        if (200..<300).contains(status) { return Answer(data: data) }
        let refused = Answer(data: data).read([String: String].self)?["error"]
        return Answer(error: refused ?? "Le serveur a refusé la demande.")
    }

    /// Dit quelque chose au client, et attend sa réponse.
    @discardableResult
    func say(_ title: String, _ text: String = "", yes: String? = nil) async -> Bool {
        answer(false)
        return await withCheckedContinuation { next in
            waiting = next
            message = Message(title: title, text: text, yes: yes)
        }
    }

    func answer(_ yes: Bool) {
        message = nil
        waiting?.resume(returning: yes)
        waiting = nil
    }
}

@MainActor let server = Server()
