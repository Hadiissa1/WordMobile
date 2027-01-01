// Les mêmes gestes que e2e/live.mjs, faits par un doigt simulé dans la vraie
// application iPhone. Posé dans deux projets par check-swiftui-live.mjs.
import XCTest

@MainActor
class Vivant: XCTestCase {
    let app = XCUIApplication()

    override func setUp() async throws {
        continueAfterFailure = false
        app.launch()
    }

    var field: XCUIElement { app.textFields.firstMatch }

    func text(_ t: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", t)).firstMatch
    }
    func button(_ id: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "identifier == %@ OR label == %@", id, id)).firstMatch
    }
    /// Ce que l'écran montre, pour comprendre un échec sans ouvrir ses images.
    var shown: String {
        // D'un seul coup : lire un élément après l'autre échoue si l'écran change entre-temps.
        func labels(_ one: XCUIElementSnapshot) -> [String] { [one.label] + one.children.flatMap(labels) }
        let all = (try? app.snapshot()).map(labels) ?? []
        return "\nà l'écran : " + all.filter { !$0.isEmpty }.joined(separator: " | ")
    }
    func seen(_ t: String, line: UInt = #line) {
        XCTAssertTrue(text(t).waitForExistence(timeout: 10), "absent : \(t)\(shown)", line: line)
    }
    func gone(_ t: String, line: UInt = #line) {
        XCTAssertTrue(text(t).waitForNonExistence(timeout: 10), "encore là : \(t)", line: line)
    }
    func press(_ id: String, line: UInt = #line) {
        XCTAssertTrue(button(id).waitForExistence(timeout: 10), "bouton absent : \(id)\(shown)", line: line)
        still(button(id))
        button(id).tap()
    }
    /// Attend la fin de l'arrivée d'une page : un doigt ne touche pas un bouton qui glisse encore.
    private func still(_ one: XCUIElement) {
        let end = Date.now.addingTimeInterval(5)
        var before = CGRect.null
        while Date.now < end {
            if one.exists, one.isHittable, one.frame == before { return }
            before = one.exists ? one.frame : .null
            RunLoop.current.run(until: .now + 0.2)
        }
    }
    func count(_ t: String, _ times: Int, line: UInt = #line) {
        let all = app.staticTexts.matching(NSPredicate(format: "label == %@", t))
        XCTAssertTrue(all.firstMatch.waitForExistence(timeout: 10), "absent : \(t)\(shown)", line: line)
        // Pendant qu'une page arrive, celle d'avant est encore là.
        let end = Date.now.addingTimeInterval(10)
        while all.count != times, Date.now < end { RunLoop.current.run(until: .now + 0.2) }
        XCTAssertEqual(all.count, times, "\(t)\(shown)", line: line)
    }
    /// Les textes visibles seulement : sous une page montée du bas, celle qu'elle couvre compte encore.
    func visible(_ t: String, _ times: Int, line: UInt = #line) {
        let all = app.staticTexts.matching(NSPredicate(format: "label == %@", t))
        let now = { all.allElementsBoundByIndex.filter(\.isHittable).count }
        let end = Date.now.addingTimeInterval(10)
        while now() != times, Date.now < end { RunLoop.current.run(until: .now + 0.2) }
        XCTAssertEqual(now(), times, t, line: line)
    }
    /// Ferme l'application et la rouvre : ce qu'elle garde doit y être encore.
    func again() {
        app.terminate()
        app.launch()
    }
    /// Remplace ce qui est écrit. `old` : ce que le champ contient déjà.
    func ask(_ t: String, old: String = "") {
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count) + t + "\n")
    }
    /// Tape dans le champ qui porte ce nom.
    func type(_ label: String, _ t: String) {
        let one = app.textFields[label]
        XCTAssertTrue(one.waitForExistence(timeout: 10), "champ absent : \(label)")
        one.tap()
        one.typeText(t + "\n")
    }
    func shot(_ name: String) {
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
}

final class Boutique: Vivant {
    func testBoutique() {
        ask("BASKET")
        seen("Baskets blanches")
        gone("Pull en laine")
        shot("recherche")

        // Rien ici, mais le catalogue l'a : le résultat ouvre la fiche.
        ask("lampe", old: "BASKET")
        seen("Aucun résultat ici pour « lampe ».")
        text("Lampe de bureau").tap()
        XCTAssertTrue(button("ajouter-au-panier").waitForExistence(timeout: 10))
        // La fiche est celle de la lampe.
        count("Lampe de bureau", 1)
        count("45,00\u{a0}€", 1)

        // Le cœur s'allume, une couleur se choisit, puis retour : la recherche est restée.
        press("heart")
        XCTAssertTrue(button("heart").isSelected)
        press("noir")
        shot("fiche")
        press("Retour")
        seen("Aucun résultat ici pour « lampe ».")
        XCTAssertEqual(field.value as? String, "lampe")
        ask("", old: "lampe")
        seen("Pull en laine")

        // Les filtres du catalogue, puis filtre et recherche ensemble.
        press("Catalogue")
        press("sport")
        seen("Tapis de sport")
        gone("Lampe de bureau")
        ask("haltères")
        gone("Tapis de sport")
        seen("Haltères en fonte")
        press("tout")
        ask("", old: "haltères")
        seen("Lampe de bureau")

        // Chaque article a sa fiche et son cœur : celui de la lampe est resté allumé.
        text("Veste légère").tap()
        count("89,00\u{a0}€", 1)
        XCTAssertFalse(button("heart").isSelected)
        press("Retour")
        seen("Lampe de bureau")
        text("Lampe de bureau").tap()
        count("45,00\u{a0}€", 1)
        XCTAssertTrue(button("heart").isSelected)

        // La lampe va dans le panier, puis le sac ; quantité, prix et totaux suivent.
        press("ajouter-au-panier")
        count("124,70\u{a0}€", 2)
        count("Lampe de bureau", 1)
        press("Catalogue")
        seen("Sac en toile")
        text("Sac en toile").tap()
        press("ajouter-au-panier")
        count("Marin, quantité 2", 1)
        count("79,80\u{a0}€", 1)
        count("164,60\u{a0}€", 2)
        shot("panier")
        press("icon-trash-2")
        gone("Haltères en fonte")
        press("passer-au-paiement")
        seen("Payer 124,80\u{a0}€")
        // Toucher un moyen de paiement le choisit.
        let apart = { abs(self.text("Choisi").frame.midY - self.text("Paiement à la livraison").frame.midY) }
        XCTAssertGreaterThan(apart(), 40)
        text("Paiement à la livraison").tap()
        seen("Choisi")
        XCTAssertLessThan(apart(), 40)
        shot("paiement")

        again()
        press("Panier")
        count("Marin, quantité 2", 1)
        count("Lampe de bureau", 1)
        gone("Haltères en fonte")
        press("Retirer Lampe de bureau")
        // Le sac en noir a sa propre ligne ; une fois payé, le panier est vide.
        press("Catalogue")
        seen("Sac en toile")
        text("Sac en toile").tap()
        press("noir")
        press("ajouter-au-panier")
        count("Noir, quantité 1", 1)
        count("Marin, quantité 2", 1)
        press("passer-au-paiement")
        press("payer-79-70")
        seen("Merci\u{a0}!")
        count("119,70\u{a0}€", 1)
        press("retour-a-l-accueil")
        press("Panier")
        seen("Votre panier est vide.")
        count("0,00\u{a0}€", 2)
    }
}

final class Messagerie: Vivant {
    func testMessage() {
        ask("zoe")
        gone("Paul Girard")
        text("Zoé Lambert").tap()
        XCTAssertTrue(button("Envoyer").waitForExistence(timeout: 10))
        field.tap()
        field.typeText("Bonjour")
        press("Envoyer")
        XCTAssertTrue(app.staticTexts["Bonjour"].waitForExistence(timeout: 10))
        field.typeText("Garde une place\n")
        XCTAssertTrue(app.staticTexts["Garde une place"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Garde une place"].isHittable)
        shot("message")

        again()
        text("Zoé Lambert").tap()
        XCTAssertTrue(app.staticTexts["Garde une place"].waitForExistence(timeout: 10))

        // Une autre discussion porte le nom touché, et garde ses propres messages.
        press("Retour")
        seen("Paul Girard")
        text("Paul Girard").tap()
        XCTAssertTrue(button("Envoyer").waitForExistence(timeout: 10))
        count("Paul Girard", 1)
        gone("Garde une place")
        press("Retour")
        // La fiche est celle de la personne, et « Écrire » mène à sa discussion.
        press("Contacts")
        seen("Vu à 10 h 30")
        text("Paul Girard").tap()
        XCTAssertTrue(button("ecrire").waitForExistence(timeout: 10))
        count("Paul Girard", 1)
        count("PG", 1)
        count("Vu à 10 h 30", 1)
        gone("Zoé Lambert")
        shot("contact")
        press("ecrire")
        XCTAssertTrue(button("Envoyer").waitForExistence(timeout: 10))
        count("Paul Girard", 1)

        // Un formulaire ajoute sa ligne à la liste ; la recherche la trouve comme les autres.
        press("Retour")
        press("Retour")
        press("plus")
        type("Nom", "Camille Durand")
        type("Téléphone", "06 12 34 56 78")
        press("enregistrer-le-contact")
        seen("Camille Durand")
        seen("06 12 34 56 78")
        shot("contact-ajoute")
        // Touchée, elle ouvre sa propre fiche, puis sa propre discussion.
        text("Camille Durand").tap()
        XCTAssertTrue(button("ecrire").waitForExistence(timeout: 10))
        count("CD", 1)
        gone("Zoé Lambert")
        shot("fiche-ajoutee")
        press("ecrire")
        XCTAssertTrue(button("Envoyer").waitForExistence(timeout: 10))
        count("Camille Durand", 1)
        press("Retour")
        press("Retour")
        ask("camille")
        gone("Paul Girard")
        seen("Camille Durand")
        gone("Aucun résultat")
        ask("paul", old: "camille")
        gone("Camille Durand")
        again()
        press("Contacts")
        press("Retirer Camille Durand")
        gone("Camille Durand")
    }
}

final class Sante: Vivant {
    func testRendezVous() {
        // Le soignant, l'heure et le motif suivent jusqu'aux rendez-vous et à l'accueil.
        seen("Dr Paul Girard")
        text("Dr Paul Girard").tap()
        press("11-h-40")
        press("prendre-rendez-vous")
        visible("Dernière étape", 1)
        visible("Dr Paul Girard", 1)
        visible("Jeudi 12 juin à 11 h 40", 1)
        type("Motif", "Mal de dents")
        press("confirmer")
        press("voir-mes-rendez-vous")
        visible("Jeudi 12 juin à 11 h 40", 1)
        visible("Mal de dents", 1)
        visible("Dr Paul Girard", 2)
        gone("Dr Inès Moreau")
        shot("rendez-vous-pris")
        again()
        seen("Jeudi 12 juin à 11 h 40")
        gone("Jeudi 12 juin à 9 h 15")
    }
}
