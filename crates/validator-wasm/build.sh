#!/usr/bin/env sh
# Compile le validateur en WebAssembly et génère le module JavaScript dans pkg/.
# Prérequis : rustup target add wasm32-unknown-unknown
#             cargo install wasm-bindgen-cli --version <celle de Cargo.toml> --locked
set -eu
cd "$(dirname "$0")/../.."
cargo build --release -p wordmobile-validator-wasm --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir crates/validator-wasm/pkg \
  target/wasm32-unknown-unknown/release/wordmobile_validator_wasm.wasm
echo "Module prêt : crates/validator-wasm/pkg/"
