import SwiftUI

/// Comment l'écran arrive.
enum Transition {
    case push, modal, fade, none
}

/// Un écran ouvert. Le même écran peut l'être deux fois.
struct Page: Identifiable, Hashable {
    let id = UUID()
    let route: Route
    /// Celui que montre une fiche.
    var article = ""
    var fades = false
}

/// Passe d'un écran à l'autre.
@MainActor
@Observable
final class Navigator {
    fileprivate(set) var root: Page
    var path: [Page] = []
    /// Écran monté du bas, avec sa propre pile.
    var cover: Page?
    private let parent: Navigator?

    init(_ route: Route) {
        root = Page(route: route)
        parent = nil
    }

    fileprivate init(cover: Page, over parent: Navigator) {
        root = cover
        self.parent = parent
    }

    /// Ouvre un écran par-dessus celui-ci.
    func open(_ route: Route, _ transition: Transition = .push, article: String = "") {
        switch transition {
        case .push: path.append(Page(route: route, article: article))
        case .modal: cover = Page(route: route, article: article)
        case .fade: still { path.append(Page(route: route, article: article, fades: true)) }
        case .none: still { path.append(Page(route: route, article: article)) }
        }
    }

    /// Un onglet change de section : il remplace la pile d'écrans.
    func openTab(_ route: Route) {
        if let parent {
            parent.openTab(route)
            return
        }
        still {
            cover = nil
            path = []
            root = Page(route: route)
        }
    }

    func back() {
        if let last = path.last {
            if last.fades {
                still { path.removeLast() }
            } else {
                path.removeLast()
            }
        } else {
            parent?.cover = nil
        }
    }

    private func still(_ change: () -> Void) {
        var transaction = SwiftUI.Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction, change)
    }
}

/// L'application entière, à partir d'un écran.
struct AppNavigation: View {
    @State private var nav: Navigator

    init(start: Route) {
        _nav = State(initialValue: Navigator(start))
    }

    fileprivate init(cover: Page, over parent: Navigator) {
        _nav = State(initialValue: Navigator(cover: cover, over: parent))
    }

    var body: some View {
        NavigationStack(path: $nav.path) {
            PageView(page: nav.root)
                .id(nav.root.id)
                .navigationDestination(for: Page.self) { PageView(page: $0) }
        }
        .fullScreenCover(item: $nav.cover) { AppNavigation(cover: $0, over: nav) }
        .environment(nav)
    }
}

private struct PageView: View {
    let page: Page
    @State private var shown = false

    var body: some View {
        page.route.screen(article: page.article)
            .opacity(page.fades && !shown ? 0 : 1)
            .onAppear { withAnimation(.easeInOut(duration: 0.3)) { shown = true } }
            // La barre de titre est celle du design.
            .toolbar(.hidden, for: .navigationBar)
    }
}
