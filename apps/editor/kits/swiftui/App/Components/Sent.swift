import SwiftUI

/// Les messages envoyés depuis cet écran, à droite.
struct Sent: View {
    let messages: [String]
    @Environment(\.colorScheme) private var scheme

    init(_ messages: [String]) {
        self.messages = messages
    }

    var body: some View {
        let c = AppColors.of(scheme)
        if !messages.isEmpty {
            VStack(alignment: .trailing, spacing: 8) {
                ForEach(messages.indices, id: \.self) { i in
                    Text(verbatim: messages[i])
                        .appText(AppText.body)
                        .foregroundStyle(c.onPrimary)
                        .padding(EdgeInsets(x: 16, y: 12))
                        .background(c.primary, in: RoundedRectangle(cornerRadius: 18))
                        .padding(.leading, 56)
                }
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
            .id(Followed.end)
        }
    }
}

extension View {
    /// Une zone qui défile jusqu'au dernier message envoyé.
    func followed(by messages: [String]) -> some View {
        modifier(Followed(count: messages.count))
    }
}

private struct Followed: ViewModifier {
    static let end = "messages envoyés"
    let count: Int

    func body(content: Content) -> some View {
        ScrollViewReader { reader in
            content.onChange(of: count) {
                withAnimation { reader.scrollTo(Self.end, anchor: .bottom) }
            }
        }
    }
}
