// Un client dans l'application iPhone, avec le vrai serveur généré, sa base et
// un faux Stripe : articles de la base, inscription, paiement, commandes. Lancé
// par shop-server.mjs. Le même parcours que check-flutter/serveur_test.dart.
import XCTest

final class Achat: Vivant {
    override func setUp() async throws {
        continueAfterFailure = false
        app.launchEnvironment["API_URL"] = "http://localhost:4390"
        app.launch()
    }

    /// Quand une page avec un mot de passe s'en va, iOS propose de le garder, par-dessus l'application.
    private func keepNothing(wait: TimeInterval) {
        for owner in [app, XCUIApplication(bundleIdentifier: "com.apple.springboard")] {
            let later = owner.buttons.matching(NSPredicate(format: "label IN %@", ["Not Now", "Plus tard"])).firstMatch
            if later.waitForExistence(timeout: wait) { later.tap() }
        }
    }
    /// Remplit un champ, mot de passe compris.
    private func fill(_ label: String, _ text: String, over old: String = "") {
        // Pendant qu'une page arrive, le même champ de celle d'avant est encore là, dessous.
        let same = NSPredicate(format: "label == %@", label)
        let all = { [self.app.secureTextFields, self.app.textFields].flatMap { $0.matching(same).allElementsBoundByIndex } }
        let end = Date.now.addingTimeInterval(20)
        while !all().contains(where: \.isHittable), Date.now < end { keepNothing(wait: 1) }
        guard let one = all().first(where: \.isHittable) else { return XCTFail("aucun champ à toucher : \(label)\(shown)") }
        one.tap()
        one.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count) + text + "\n")
    }
    /// Répond à un message du serveur.
    private func answer(_ title: String, _ word: String, line: UInt = #line) {
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 15), "aucun message", line: line)
        let said = alert.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", title)).firstMatch
        XCTAssertTrue(said.exists, "le message ne dit pas : \(title)", line: line)
        alert.buttons[word].tap()
        XCTAssertTrue(alert.waitForNonExistence(timeout: 10), line: line)
    }
    /// Connecté, il arrive à l'accueil, où iOS propose de garder le mot de passe ;
    /// cette question peut venir tard et prendre pour elle l'appui sur « Compte ».
    private func intoAccount(line: UInt = #line) {
        seen("Nouveautés", line: line)
        for _ in 1...3 {
            keepNothing(wait: 2)
            press("Compte", line: line)
            if text("Mes commandes").waitForExistence(timeout: 5) { return }
            shot("pas-encore-le-compte")
        }
        XCTFail("le compte ne s'ouvre pas\(shown)", line: line)
    }
    /// Touche un lien de la page de paiement.
    private func onPage(_ link: String, line: UInt = #line) {
        let owners = [app, XCUIApplication(bundleIdentifier: "com.apple.SafariViewService")]
        let end = Date.now.addingTimeInterval(30)
        while Date.now < end {
            for owner in owners {
                let one = owner.links[link]
                if one.exists, one.isHittable { return one.tap() }
            }
            RunLoop.current.run(until: .now + 0.3)
        }
        shot("page-de-paiement")
        XCTFail("page de paiement absente : \(link)", line: line)
    }

    func testAchat() {
        // Un vrai client commence avec un panier vide.
        press("Panier")
        seen("Votre panier est vide.")

        // Les articles : un nom, un prix, un retrait, un ajout.
        press("Catalogue")
        // Une demande manquée est refaite cinq secondes plus tard.
        XCTAssertTrue(text("Bougie").waitForExistence(timeout: 60), "articles de la base absents\(shown)")
        seen("Veste en jean")
        seen("42,00")
        seen("Photo : Veste en jean")
        gone("Veste légère")
        gone("Lampe de bureau")
        shot("catalogue")
        ask("bougie")
        gone("Coussin en lin")
        gone("Aucun résultat")
        press("carte-produit-6/bougie")
        // Une seule fois : le catalogue, qui dit aussi ce prix, est parti.
        count("12 €", 1)
        press("ajouter-au-panier")
        count("12,00\u{a0}€", 2)

        // Personne n'est connecté : ni nom, ni commande d'exemple.
        press("Compte")
        seen("Non connecté")
        press("mes-commandes-2")
        seen("Connectez-vous pour voir vos commandes.")
        gone("1041")
        press("Retour")

        let email = "iphone-\(Int(Date.now.timeIntervalSince1970))@exemple.com"
        press("se-deconnecter")
        press("creer-un-compte")
        fill("Nom complet", "Lina Haddad")
        fill("E-mail", email)
        fill("Mot de passe", "court")
        press("creer-mon-compte")
        answer("Le mot de passe a au moins 8", "OK")
        fill("Mot de passe", "un bon mot de passe", over: "court")
        press("creer-mon-compte")
        intoAccount()
        seen("Lina Haddad")
        seen(email)
        seen("0 commande")
        shot("compte")

        // Il choisit une photo dans celles du téléphone, puis l'enlève.
        press("Choisir votre photo")
        let one = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo,'")).firstMatch
        XCTAssertTrue(one.waitForExistence(timeout: 120), "aucune photo : \(app.images.allElementsBoundByIndex.map(\.label))\(shown)")
        // La galerie d'iOS montre ses photos avant d'écouter le doigt : tant qu'elle reste, on touche encore.
        // Ses photos ne se disent jamais « touchables » (isHittable) : elles vivent dans une autre application.
        for _ in 1...4 where one.exists {
            one.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            if one.waitForNonExistence(timeout: 10) { break }
        }
        XCTAssertTrue(button("Retirer votre photo").waitForExistence(timeout: 40), "la photo n'est pas partie\(shown)")
        shot("photo")
        let end = Date.now.addingTimeInterval(15)
        while !button("Retirer votre photo").isHittable, Date.now < end { RunLoop.current.run(until: .now + 0.3) }
        XCTAssertTrue(button("Retirer votre photo").isHittable, "la photo est couverte\(shown)")
        press("Retirer votre photo")
        answer("Retirer votre photo", "Retirer")
        XCTAssertTrue(button("Choisir votre photo").waitForExistence(timeout: 15))

        // Il ouvre la page de paiement, revient sans payer, puis la rouvre et paie.
        press("Panier")
        press("passer-au-paiement")
        fill("Nom complet", "Lina Haddad")
        fill("Adresse", "12 rue des Lilas, Lyon")
        press("payer-79-70")
        onPage("Annuler")
        seen("Payer 12,00")
        press("payer-79-70")
        onPage("Payer")
        seen("Merci\u{a0}!")
        gone("1042")
        shot("paye")
        press("retour-a-l-accueil")
        press("Panier")
        seen("Votre panier est vide.")

        // Fermée puis rouverte, l'application le connaît encore.
        again()
        press("Compte")
        seen("1 commande")
        press("mes-commandes-2")
        seen("Payée, passée le")
        seen("12,00")
        text("Commande nº").tap()
        XCTAssertTrue(text("Payée, passée le").waitForNonExistence(timeout: 10) || text("12,00").exists)
        press("Retour")
        press("Retour")

        // À la livraison : pas de page de paiement.
        press("Catalogue")
        text("Coussin en lin").tap()
        press("ajouter-au-panier")
        press("passer-au-paiement")
        fill("Nom complet", "Lina Haddad")
        fill("Adresse", "12 rue des Lilas, Lyon")
        text("Paiement à la livraison").tap()
        press("payer-79-70")
        seen("Merci\u{a0}!")
        press("retour-a-l-accueil")

        press("Compte")
        seen("2 commandes")
        press("se-deconnecter")
        fill("E-mail", email)
        fill("Mot de passe", "pas le bon mot")
        press("se-connecter")
        answer("incorrect", "OK")
        press("mot-de-passe-oublie")
        XCTAssertTrue(button("recevoir-le-lien").waitForExistence(timeout: 10))
        fill("E-mail", email)
        press("recevoir-le-lien")
        answer("Regardez vos e-mails", "OK")
        XCTAssertTrue(button("recevoir-le-lien").waitForNonExistence(timeout: 10))
        fill("Mot de passe", "un bon mot de passe", over: "pas le bon mot")
        press("se-connecter")
        intoAccount()
        seen("Lina Haddad")
        press("settings")
        press("supprimer-mon-compte")
        answer("Supprimer votre compte", "Annuler")
        press("supprimer-mon-compte")
        answer("Supprimer votre compte", "Supprimer")
        XCTAssertTrue(button("se-connecter").waitForExistence(timeout: 15))
        again()
        press("Compte")
        seen("Non connecté")
    }
}
