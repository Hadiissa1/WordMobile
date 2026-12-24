/// <reference types="vitest/config" />
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const wasmEntry = fileURLToPath(new URL("../../crates/validator-wasm/pkg/wordmobile_validator_wasm.js", import.meta.url));

/** Comparaison du contrat de design, la même que dans le vrai projet (étape 20). */
const contractEntry = fileURLToPath(new URL("../../crates/server/contract/compare.mjs", import.meta.url));

if (!existsSync(wasmEntry)) {
  throw new Error(
    "Le validateur WebAssembly n'est pas compilé.\n" +
      "Lancez d'abord : pnpm --filter @wordmobile/editor wasm (voir docs/17-editeur.md).",
  );
}

/** Adresse de l'API par défaut (serveur Rust lancé en local). */
const DEFAULT_API_URL = "http://127.0.0.1:8080";

/** Origine d'une adresse (https://hôte:port), ou rien si l'adresse est invalide. */
function origin(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

/**
 * Content-Security-Policy stricte, ajoutée seulement à la version publiée
 * (le serveur de développement de Vite a besoin de scripts en ligne).
 * Le navigateur ne pourra parler qu'à l'API WordMobile, à Supabase Auth et à
 * l'API de GitHub (envoi du projet, src/codegen/github.ts).
 */
function contentSecurityPolicy(env: Record<string, string>): Plugin {
  const connect = ["'self'", origin(env.VITE_API_URL || DEFAULT_API_URL), origin(env.VITE_SUPABASE_URL), "https://api.github.com"].filter(Boolean).join(" ");
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connect}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
  ].join("; ");
  return {
    name: "wordmobile-csp",
    apply: "build",
    transformIndexHtml: (html) =>
      html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [react(), contentSecurityPolicy(env)],
    resolve: { alias: { "@wordmobile/validator-wasm": wasmEntry, "@wordmobile/contract": contractEntry } },
    server: { port: 5173, strictPort: true },
    build: { target: "es2022", sourcemap: true },
    test: {
      environment: "jsdom",
      include: ["test/**/*.test.{ts,tsx}"],
      setupFiles: ["test/setup.ts"],
    },
  };
});
