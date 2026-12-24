import SwiftUI

struct AppTable: View {
    let columns: [String]
    let rows: [[String]]
    var ink: Color?
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let c = AppColors.of(scheme)
        VStack(spacing: 0) {
            line(columns, AppText.caption, c.muted)
            ForEach(rows.indices, id: \.self) { i in
                Line(color: c.border)
                line(rows[i], AppText.body, ink ?? c.text)
            }
        }
    }

    private func line(_ cells: [String], _ font: TextToken, _ color: Color) -> some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(cells.indices, id: \.self) { i in
                Text(verbatim: cells[i])
                    .appText(font)
                    .foregroundStyle(color)
                    .padding(EdgeInsets(x: 10, y: 9))
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}
