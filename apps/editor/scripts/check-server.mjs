// Lance le serveur écrit avec l'application, pour chaque hébergement, sur une
// vraie base PostgreSQL, et lui passe des commandes.
//   DATABASE_URL=postgresql://... node scripts/check-server.mjs <dossier> [hébergement...]
// <dossier>/<hébergement>/ecommerce vient de generate.mjs avec SERVICES=postgresql,<hébergement>.
// Chaque essai a sa base, « essai_<hébergement> », refaite à neuf.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

// L'adresse donnée ici ne doit pas remplacer celle du .env de chaque serveur.
const { DATABASE_URL: admin, ...env } = process.env;
const run = promisify(execFile);
const [root, ...asked] = process.argv.slice(2);
const hostings = asked.length ? asked : ["docker", "vercel", "cloudflare", "render"];
if (!root || !admin) {
  console.error("usage : DATABASE_URL=postgresql://... node scripts/check-server.mjs <dossier> [hébergement...]");
  process.exit(2);
}

async function check(hosting, index) {
  const cwd = join(resolve(root), hosting, "ecommerce/server");
  const npm = (...args) => run("npm", args, { cwd, env, maxBuffer: 1 << 26 });
  if (!existsSync(join(cwd, "node_modules"))) await npm("install", "--no-audit", "--no-fund");
  const { Client } = createRequire(join(cwd, "package.json"))("pg");
  const query = async (url, text) => {
    const db = new Client({ connectionString: url });
    await db.connect();
    try {
      return (await db.query(text)).rows;
    } finally {
      await db.end();
    }
  };
  const name = `essai_${hosting}`;
  await query(admin, `drop database if exists ${name} with (force)`);
  await query(admin, `create database ${name}`);
  const own = new URL(admin);
  own.pathname = `/${name}`;
  const url = own.toString();
  const port = 4310 + index;
  const site = "https://boutique.example";
  writeFileSync(join(cwd, ".env"), `DATABASE_URL=${url}\nCLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=${url}\nALLOWED_ORIGIN=${site}\n`);

  await npm("run", "typecheck");
  await npm("run", "db:setup");
  await npm("run", "db:setup"); // sans rien doubler

  // Render et Docker lancent le code compilé ; les autres, leur serveur d'essai.
  const built = hosting === "docker" || hosting === "render";
  if (built) await npm("run", "build");
  const [command, args] = built ? ["node", ["--env-file=.env", "dist/index.js"]] : hosting === "vercel" ? ["node", ["--env-file=.env", "--import", "tsx", "scripts/dev.ts"]] : ["npx", ["wrangler", "dev", "--port", String(port), "--inspector-port", String(port + 100)]];
  const server = spawn(command, args, { cwd, env: { ...env, PORT: String(port), CI: "1", WRANGLER_SEND_METRICS: "false" }, detached: true });
  let log = "";
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  try {
    const api = `http://127.0.0.1:${port}`;
    const until = Date.now() + 60_000;
    while (!(await fetch(`${api}/health`).then((r) => r.ok, () => false))) {
      assert.ok(Date.now() < until, "le serveur ne répond pas");
      await new Promise((r) => setTimeout(r, 300));
    }
    const post = async (body, headers = {}) => {
      const r = await fetch(`${api}/orders`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    };
    const { articles } = await (await fetch(`${api}/articles`)).json();
    assert.ok(articles.length > 5);
    assert.ok(!articles.some((a) => /^commande/i.test(a.title)), "une commande passée n'est pas un article");
    const [a, b] = articles;
    assert.equal((await (await fetch(`${api}/articles/${a.id}`)).json()).title, a.title);
    assert.equal((await fetch(`${api}/articles/inconnu`)).status, 404);

    const key = "cle-de-mon-essai-0001";
    const order = { key, lines: [{ title: a.title.toUpperCase(), quantity: 2, option: "L'été", price_cents: 1 }, { title: b.title, quantity: 1 }] };
    const placed = await post(order);
    assert.equal(placed.status, 201, JSON.stringify(placed.body));
    assert.equal(placed.body.total_cents, 2 * a.price_cents + b.price_cents, "le prix envoyé ne compte pas");
    assert.equal((await post(order)).body.id, placed.body.id, "la même commande, renvoyée");
    const both = await Promise.all([1, 2].map(() => post({ ...order, key: "cle-de-mon-essai-0002" })));
    assert.equal(both[0].body.id, both[1].body.id, "deux envois en même temps");

    for (const [status, body] of [
      [400, "pas du json"],
      [400, { key, lines: [] }],
      [400, { key, lines: [{ title: a.title, quantity: -1 }] }],
      [400, { key, lines: [{ title: a.title, quantity: 1.5 }] }],
      [400, { lines: order.lines }],
      [409, { key: "cle-de-mon-essai-0003", lines: [{ title: "'; drop table orders; --", quantity: 1 }] }],
      [413, { key, lines: "x".repeat(40_000) }],
    ])
      assert.equal((await post(body)).status, status, JSON.stringify(body).slice(0, 80));
    assert.equal((await fetch(`${api}/orders`)).status, 404, "les commandes ne se lisent pas");

    // Les comptes : chacun ne voit que ses commandes.
    const call = async (method, path, token, body) => {
      const r = await fetch(`${api}${path}`, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: r.status, body: r.status === 204 ? null : await r.json() };
    };
    const camille = { email: "Camille@exemple.com", password: "mot de passe", name: "Camille" };
    const made = await call("POST", "/account", null, camille);
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.deepEqual(made.body.account, { email: "camille@exemple.com", name: "Camille" });
    assert.equal((await call("POST", "/account", null, camille)).status, 409);
    assert.equal((await call("POST", "/account", null, { ...camille, email: "b@exemple.com", password: "court" })).status, 400);
    const other = (await call("POST", "/account", null, { ...camille, email: "b@exemple.com" })).body.token;
    assert.equal((await call("POST", "/session", null, { ...camille, password: "pas le bon" })).status, 401);
    const { token } = (await call("POST", "/session", null, camille)).body;
    const mine = await call("POST", "/orders", token, { key: "cle-de-mon-essai-0004", lines: [{ title: a.title, quantity: 1 }] });
    assert.equal(mine.status, 201);
    const { orders: seen } = (await call("GET", "/account", token)).body;
    assert.equal(seen.length, 1);
    assert.equal(seen[0].total_cents, a.price_cents);
    assert.ok(Number(seen[0].number) > 1000);
    assert.deepEqual((await call("GET", "/account", other)).body.orders, []);
    assert.equal((await call("GET", "/account")).status, 401);
    assert.equal((await call("GET", "/account", "x".repeat(43))).status, 401);
    assert.equal((await call("POST", "/orders", "x".repeat(43), { key: "cle-de-mon-essai-0005", lines: [{ title: a.title, quantity: 1 }] })).status, 401);
    assert.equal((await call("DELETE", "/session", token)).status, 204);
    assert.equal((await call("GET", "/account", token)).status, 401, "une session fermée ne sert plus");
    const guesses = await Promise.all(Array.from({ length: 14 }, () => call("POST", "/session", null, { ...camille, email: "b@exemple.com", password: "au hasard" })));
    assert.equal(guesses.filter((g) => g.status === 401).length, 10, "dix essais, puis il faut attendre");
    assert.equal((await call("POST", "/session", null, { ...camille, email: "b@exemple.com" })).status, 429);
    assert.equal((await call("DELETE", "/account", made.body.token)).status, 204);
    assert.equal((await call("POST", "/session", null, camille)).status, 401);
    const [{ safe }] = await query(url, "select not exists (select 1 from customers where password like '%mot de passe%') and not exists (select 1 from sessions where length(token_hash) <> 64) as safe");
    assert.ok(safe);

    const cors = (origin) => fetch(`${api}/articles`, { headers: { Origin: origin } }).then((r) => r.headers.get("access-control-allow-origin"));
    assert.equal(await cors("https://ailleurs.example"), null);
    if (hosting !== "cloudflare") assert.equal(await cors(site), site);

    const [{ orders, lines }] = await query(url, "select (select count(*)::int from orders) as orders, (select count(*)::int from order_lines) as lines");
    assert.deepEqual({ orders, lines }, { orders: 3, lines: 5 });
    const open = await query(url, "select relname from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace and not relrowsecurity");
    assert.deepEqual(open, [], "chaque table est fermée à l'API de l'hébergeur");
    console.log(`✓ ${hosting}`);
  } catch (e) {
    console.error(`✗ ${hosting}\n${log.slice(-3000)}`);
    throw e;
  } finally {
    // Tout le groupe : wrangler lance d'autres programmes.
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {}
  }
}

const results = await Promise.allSettled(hostings.map(check));
for (const r of results) if (r.status === "rejected") console.error(r.reason.stderr || r.reason.stdout || r.reason);
process.exit(results.some((r) => r.status === "rejected") ? 1 : 0);
