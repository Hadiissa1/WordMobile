// Relais de l'essai avec le vrai Claude (docs/20-ia.md, « Essai avec le vrai
// Claude »). Le serveur Rust s'y branche avec ANTHROPIC_BASE_URL. Chaque requête
// est rangée dans <dossier>/requests ; si sa vraie réponse est déjà dans
// <dossier>/replies, elle est rejouée telle quelle. Aucune clé ne passe ici.
//
//   node trial/relay-claude.mjs <dossier> [port]      (8791 par défaut)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("dossier manquant");
const port = Number(process.argv[3] ?? 8791);
for (const d of ["requests", "replies"]) mkdirSync(join(dir, d), { recursive: true });

createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const send = (status, body, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(JSON.stringify(body));
    };
    if (req.method !== "POST" || req.url !== "/v1/messages") return send(404, { type: "error", error: { type: "not_found_error", message: "inconnu" } });
    const raw = Buffer.concat(chunks).toString("utf8");
    const id = createHash("sha256").update(raw).digest("hex").slice(0, 16);
    const reply = join(dir, "replies", `${id}.json`);
    if (existsSync(reply)) {
      const r = JSON.parse(readFileSync(reply, "utf8"));
      console.log(`${id} rejouée (${r.status})`);
      return send(r.status, r.body, r.headers);
    }
    const headers = { "anthropic-version": req.headers["anthropic-version"] };
    if (req.headers["anthropic-beta"]) headers["anthropic-beta"] = req.headers["anthropic-beta"];
    writeFileSync(join(dir, "requests", `${id}.json`), JSON.stringify({ id, headers, body: JSON.parse(raw) }));
    console.log(`${id} enregistrée, sans réponse`);
    // 400 : le serveur n'insiste pas, l'essai passe à la demande suivante.
    send(400, { type: "error", error: { type: "invalid_request_error", message: "réponse pas encore enregistrée" } });
  });
}).listen(port, "127.0.0.1", () => console.log(`relais sur http://127.0.0.1:${port}, dossier ${dir}`));
