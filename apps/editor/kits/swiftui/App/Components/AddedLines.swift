import SwiftUI

/// Les lignes ajoutées par un formulaire, sous celles du design.
struct AddedLines: View {
    let added: Added
    /// Ouvre la fiche d'une ligne.
    let onOpen: ((String) -> Void)?
    @Environment(\.colorScheme) private var scheme

    init(_ added: Added, onOpen: ((String) -> Void)? = nil) {
        self.added = added
        self.onOpen = onOpen
    }

    var body: some View {
        let c = AppColors.of(scheme)
        let lines = added.lines
        if !lines.isEmpty {
            VStack(spacing: 0) {
                ForEach(lines) { row($0, c) }
            }
        }
    }

    private func texts(_ line: AddedLine, _ c: AppColors) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: line.title).appText(AppText.body)
            if !line.detail.isEmpty {
                Text(verbatim: line.detail).appText(AppText.caption).foregroundStyle(c.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func row(_ line: AddedLine, _ c: AppColors) -> some View {
        HStack(spacing: 12) {
            if let onOpen {
                texts(line, c).tap { onOpen(line.article) }
            } else {
                texts(line, c)
            }
            AppIcon("trash", size: 20, color: c.muted)
                .padding(8)
                .tap(label: "Retirer \(line.title)") { added.remove(line.id) }
        }
        .padding(.vertical, 8)
        .overlay(alignment: .top) { Line(color: c.border) }
    }
}
