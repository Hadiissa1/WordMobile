#!/usr/bin/env sh
# Construit l'éditeur web chez un hébergeur (Vercel, Cloudflare, Render), dans
# apps/editor/dist. Installe Rust et wasm-bindgen s'ils manquent : le validateur
# est compilé en WebAssembly. Voir docs/16-mise-en-ligne.md, partie 2 bis.
set -eu
cd "$(dirname "$0")/.."

# Les adresses de WordMobile en ligne, sauf celles que l'hébergeur donne déjà.
while IFS='=' read -r name value; do
  case "$name" in VITE_*) eval "[ -n \"\${$name:-}\" ] || export $name='$value'" ;; esac
done < scripts/editor-online.env

# Sans ces adresses, l'éditeur en ligne chercherait un serveur sur l'ordinateur du visiteur.
for name in VITE_API_URL VITE_SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY; do
  eval "value=\${$name:-}"
  case "$value" in
    "") echo "Réglage manquant : $name (voir docs/16-mise-en-ligne.md)" >&2; exit 1 ;;
    sb_secret_*) echo "$name contient une clé secrète : il faut la clé publique (sb_publishable_...)" >&2; exit 1 ;;
  esac
done

command -v cargo >/dev/null 2>&1 || {
  installer=$(mktemp -d)/rustup-init
  curl --proto '=https' --tlsv1.2 -sSfL -o "$installer" https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init
  chmod +x "$installer"
  "$installer" -y --profile minimal --no-modify-path
  . "${CARGO_HOME:-$HOME/.cargo}/env"
}
rustup target add wasm32-unknown-unknown

version=$(sed -n 's/^wasm-bindgen = "=\(.*\)"/\1/p' crates/validator-wasm/Cargo.toml)
if [ "$(wasm-bindgen --version 2>/dev/null)" != "wasm-bindgen $version" ]; then
  tools=$(mktemp -d)
  name="wasm-bindgen-$version-x86_64-unknown-linux-musl"
  curl --proto '=https' -sSfL "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/$version/$name.tar.gz" | tar -xz -C "$tools"
  PATH="$tools/$name:$PATH"
fi

pnpm --filter @wordmobile/editor wasm
pnpm --filter @wordmobile/editor build
