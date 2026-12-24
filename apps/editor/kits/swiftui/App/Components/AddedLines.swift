import SwiftUI

/// Les lignes ajoutées par un formulaire, sous celles du design.
struct AddedLines: View {
    let added: Added
    @Environment(\.colorScheme) private var scheme

    init(_ added: Added) {
        self.added = added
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

    private func row(_ line: AddedLine, _ c: AppColors) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: line.title).appText(AppText.body)
                if !line.detail.isEmpty {
                    Text(verbatim: line.detail).appText(AppText.caption).foregroundStyle(c.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            AppIcon("trash", size: 20, color: c.muted)
                .padding(8)
                .tap(label: "Retirer \(line.title)") { added.remove(line.id) }
        }
        .padding(.vertical, 8)
        .overlay(alignment: .top) { Line(color: c.border) }
    }
}
