import SwiftUI

/// Un élément d'une autre page, que la recherche trouve aussi.
struct OtherPage {
    let title: String
    let page: String
    let text: String
    let action: () -> Void
}

/// Sous la recherche : dit que rien n'est trouvé ici, et ce qui l'est dans les autres pages.
struct SearchResults: View {
    let none: Bool
    var query = ""
    var others: [OtherPage] = []
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let c = AppColors.of(scheme)
        let asked = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let found = asked.isEmpty ? [] : Array(others.filter { matches($0.text, asked) }.prefix(5))
        if none || !found.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                if none {
                    Text(verbatim: asked.isEmpty ? "Aucun résultat." : "Aucun résultat ici pour « \(asked) ».")
                        .appText(AppText.body)
                        .foregroundStyle(c.muted)
                }
                if !found.isEmpty {
                    Text(verbatim: "Dans les autres pages")
                        .appText(AppText.caption)
                        .foregroundStyle(c.muted)
                }
                ForEach(found.indices, id: \.self) { i in
                    row(found[i], c)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func row(_ other: OtherPage, _ c: AppColors) -> some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: other.title).appText(AppText.body).foregroundStyle(c.text)
                Text(verbatim: other.page).appText(AppText.caption).foregroundStyle(c.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            AppIcon("chevron.right", size: 20, color: c.muted)
        }
        .padding(.top, 8)
        .frame(minHeight: 44)
        .overlay(alignment: .top) { Line(color: c.border) }
        .tap(action: other.action)
        .accessibilityIdentifier("resultat")
    }
}
