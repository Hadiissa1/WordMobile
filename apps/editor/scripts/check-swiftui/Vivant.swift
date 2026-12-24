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
    func seen(_ t: String, line: UInt = #line) {
        XCTAssertTrue(text(t).waitForExistence(timeout: 10), "absent : \(t)", line: line)
    }
    func gone(_ t: String, line: UInt = #line) {
        XCTAssertTrue(text(t).waitForNonExistence(timeout: 10), "encore là : \(t)", line: line)
    }
    func press(_ id: String, line: UInt = #line) {
        XCTAssertTrue(button(id).waitForExistence(timeout: 10), "bouton absent : \(id)", line: line)
        button(id).tap()
    }
    /// Remplace ce qui est écrit. `old` : ce que le champ contient déjà.
    func ask(_ t: String, old: String = "") {
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: old.count) + t + "\n")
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
        ask("gourde")
        gone("Tapis de sport")
        seen("Gourde isotherme")
        press("tout")
        ask("", old: "gourde")
        seen("Lampe de bureau")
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
    }
}
