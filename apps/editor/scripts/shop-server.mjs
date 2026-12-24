// Le vrai serveur généré d'une boutique, avec sa base et un faux Stripe, sur le port 4390.
//   DATABASE_URL=postgresql://... node scripts/shop-server.mjs <dossier du projet> <commande...>
// Lance la commande dans le dossier du projet, puis arrête tout. Avant elle, la base change :
// un prix, une photo, un article retiré, un article ajouté. FAKE_STRIPE donne l'adresse du faux Stripe.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fakeStripe, KEYS } from "./fake-stripe.mjs";

export const API = "http://127.0.0.1:4390";

/** `origin` : adresse de la version web. `sql` : ce qui change dans la base. */
export async function startShop(project, { origin = "", sql } = {}) {
  const { DATABASE_URL: url, ...env } = process.env;
  const cwd = join(project, "server");
  writeFileSync(join(cwd, ".env"), `DATABASE_URL=${url}\nALLOWED_ORIGIN=${origin}\nPUBLIC_URL=${API}\n${Object.entries(KEYS).map(([k, v]) => `${k}=${v}\n`).join("")}`);
  const stripe = await fakeStripe();
  const npm = (...args) => execFileSync("npm", args, { cwd, env, stdio: "pipe" });
  if (!existsSync(join(cwd, "node_modules"))) npm("install", "--no-audit", "--no-fund");
  npm("run", "db:setup");
  writeFileSync(join(cwd, "photo.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  npm("run", "photo", "--", "Coussin en lin", "photo.png");
  npm("run", "build");
  if (sql) execFileSync("node", ["--input-type=module", "-e", "import pg from 'pg'; const db = new pg.Client(process.env.DATABASE_URL); await db.connect(); await db.query(process.env.SQL); await db.end();"], { cwd, env: { ...env, DATABASE_URL: url, SQL: sql }, stdio: "inherit" });
  const server = spawn("node", ["--env-file=.env", "dist/index.js"], { cwd, env: { ...env, ...stripe.env, PORT: "4390" }, stdio: "inherit" });
  const stop = () => (server.kill(), stripe.close());
  const until = Date.now() + 20_000;
  while (!(await fetch(`${API}/health`).then((r) => r.ok, () => false))) {
    if (Date.now() > until) throw (stop(), new Error("le serveur ne répond pas"));
    await new Promise((r) => setTimeout(r, 200));
  }
  return { stripe, stop };
}

const CHANGES = `
  update articles set title = 'Veste en jean' where id = 'veste-legere';
  update articles set price = null, price_cents = 4200 where id = 'tapis-de-sport';
  update articles set available = false where id = 'lampe-de-bureau';
  insert into articles (id, title, detail, price, price_cents, currency, position) values ('bougie', 'Bougie', 'Maison', '12 €', 1200, 'EUR', 99) on conflict do nothing;`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [project, command, ...args] = process.argv.slice(2);
  if (!process.env.DATABASE_URL || !command) {
    console.error("usage : DATABASE_URL=postgresql://... node scripts/shop-server.mjs <dossier du projet> <commande...>");
    process.exit(2);
  }
  const cwd = resolve(project);
  const { stripe, stop } = await startShop(cwd, { sql: CHANGES });
  const run = spawn(command, args, { cwd, env: { ...process.env, FAKE_STRIPE: stripe.env.FAKE_STRIPE }, stdio: "inherit" });
  const code = await new Promise((ok) => run.on("close", ok));
  stop();
  process.exit(code ?? 1);
}
