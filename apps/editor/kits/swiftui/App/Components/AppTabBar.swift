import SwiftUI

struct AppTab {
    let icon: String
    let label: String
    var action: () -> Void = {}
}

struct AppTabBar: View {
    let tabs: [AppTab]
    var active = 0
    var box = BoxStyle()
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let c = AppColors.of(scheme)
        HStack(spacing: 0) {
            ForEach(tabs.indices, id: \.self) { i in
                let color = i == active ? c.primary : c.muted
                VStack(spacing: 2) {
                    AppIcon(tabs[i].icon, size: 22, color: color)
                    Text(verbatim: tabs[i].label)
                        .appText(AppText.caption)
                        .foregroundStyle(color)
                        .lineLimit(1)
                }
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity)
                .tap(action: tabs[i].action)
                .accessibilityAddTraits(i == active ? .isSelected : [])
            }
        }
        .box(box, color: c.surface, minHeight: 64)
        .overlay(alignment: .top) {
            if box.border == nil { Line(color: c.border) }
        }
    }
}
