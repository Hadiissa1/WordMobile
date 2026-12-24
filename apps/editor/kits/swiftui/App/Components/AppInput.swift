import SwiftUI

enum InputKind {
    case text, email, password, number, search
}

/// Champ de saisie. Sans `text`, il garde lui-même ce qui est écrit.
struct AppInput: View {
    var kind = InputKind.text
    var label: String?
    var placeholder = ""
    var text: Binding<String>?
    /// Touche « Envoyer » du clavier.
    var onSubmit: (() -> Void)?
    var box = BoxStyle()
    @State private var own = ""
    @FocusState private var focused: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let c = AppColors.of(scheme)
        let radius = box.radius ?? AppRadius.md
        VStack(alignment: .leading, spacing: 6) {
            if let label {
                Text(verbatim: label).appText(AppText.caption).foregroundStyle(c.text)
            }
            HStack(spacing: 8) {
                if kind == .search { AppIcon("magnifyingglass", size: 18, color: c.muted) }
                field(c)
                    .font(AppText.body.font)
                    .foregroundStyle(c.text)
                    .tint(c.primary)
                    .focused($focused)
                    .accessibilityLabel(label ?? placeholder)
            }
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(box.color ?? c.surface, in: RoundedRectangle(cornerRadius: radius))
            .appBorder(focused ? c.primary : c.border, radius: radius)
            .contentShape(Rectangle())
            .onTapGesture { focused = true }
        }
        .box(box, radius: radius, alignment: .leading)
    }

    @ViewBuilder
    private func field(_ c: AppColors) -> some View {
        let value = text ?? $own
        let prompt = Text(verbatim: placeholder).foregroundStyle(c.muted)
        switch kind {
        case .password:
            SecureField("", text: value, prompt: prompt).textContentType(.password)
        case .email:
            TextField("", text: value, prompt: prompt)
                .keyboardType(.emailAddress)
                .textContentType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
        case .number:
            TextField("", text: value, prompt: prompt).keyboardType(.decimalPad)
        case .search:
            TextField("", text: value, prompt: prompt).submitLabel(.search).autocorrectionDisabled()
        case .text:
            if let onSubmit {
                TextField("", text: value, prompt: prompt).submitLabel(.send).onSubmit(onSubmit)
            } else {
                TextField("", text: value, prompt: prompt)
            }
        }
    }
}
