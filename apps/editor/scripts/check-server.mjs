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
import { fakeStripe, KEYS } from "./fake-stripe.mjs";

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
  // Un service d'e-mails pour Vercel, l'autre ailleurs.
  const mailer = hosting === "vercel" ? "resend" : "brevo";
  writeFileSync(join(cwd, ".env"), `DATABASE_URL=${url}\nCLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=${url}\nALLOWED_ORIGIN=${site}\nPUBLIC_URL=http://127.0.0.1:${port}\n${Object.entries({ ...KEYS, EMAIL_SERVICE: mailer, ...(hosting === "docker" ? { CLIENT_IP_HEADER: "X-Real-IP" } : {}) }).map(([k, v]) => `${k}=${v}\n`).join("")}`);
  const stripe = await fakeStripe();

  await npm("run", "typecheck");
  await npm("run", "db:setup");
  await npm("run", "db:setup"); // sans rien doubler

  // Render et Docker lancent le code compilé ; les autres, leur serveur d'essai.
  const built = hosting === "docker" || hosting === "render";
  if (built) await npm("run", "build");
  const [command, args] = built ? ["node", ["--env-file=.env", "dist/index.js"]] : hosting === "vercel" ? ["node", ["--env-file=.env", "--import", "tsx", "scripts/dev.ts"]] : ["npx", ["wrangler", "dev", "--port", String(port), "--inspector-port", String(port + 100)]];
  const server = spawn(command, args, { cwd, env: { ...env, ...(hosting === "cloudflare" ? {} : stripe.env), PORT: String(port), CI: "1", WRANGLER_SEND_METRICS: "false" }, detached: true });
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

    // Ce que le client a répondu part avec la commande ; sans adresse, elle ne part pas.
    const told = (text) => post({ ...order, key: "cle-de-mon-essai-adresse", details: [{ label: "Adresse", text }, { label: "Consigne", text: "" }, { label: "Note", text: "carte 4242 4242 4242 4242" }] });
    const blank = await told("  ");
    assert.deepEqual([blank.status, blank.body.error], [400, "Remplissez « Adresse »."]);
    const sent = await told(" 12 rue de l'Église ");
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    assert.deepEqual((await query(url, `select details from orders where id = '${sent.body.id}'`))[0].details, [{ label: "Adresse", text: "12 rue de l'Église" }, { label: "Note", text: "carte •••• 4242" }]);
    assert.ok(!JSON.stringify(await (await fetch(`${api}/orders/${sent.body.id}`)).json()).includes("Église"), "l'adresse ne se relit pas");

    for (const [status, body] of [
      [400, { ...order, details: "non" }],
      [400, { ...order, details: [{ label: "Adresse", text: 3 }] }],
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

    // Le paiement par carte. Le Worker, lui, ne peut pas être détourné vers le faux Stripe.
    if (hosting !== "cloudflare") {
      const back = "maboutique://paid";
      const cart = (n, more) => post({ key: `cle-de-mon-paiement-${n}`, lines: [{ title: a.title, quantity: 2 }], back, ...more });
      const status = async (id) => (await (await fetch(`${api}/orders/${id}`)).json()).status;
      const saved = async (id) => (await query(url, `select status from orders where id = '${id}'`))[0].status;

      const [one, again] = await Promise.all([cart(1), cart(1)]);
      assert.equal(one.status, 201, JSON.stringify(one.body));
      assert.equal(one.body.pay_url, again.body.pay_url, "deux envois, une seule page à payer");
      const session = stripe.at(one.body.pay_url);
      assert.equal(session.amount_total, 2 * a.price_cents);
      const home = await fetch(session.success_url.replace(/^https?:\/\/[^/]+/, api));
      assert.ok((await home.text()).includes(`url=${back}`));
      assert.equal(await status(one.body.id), "unpaid");
      assert.equal((await cart(1)).body.pay_url, one.body.pay_url, "après un abandon, la même page");
      Object.assign(session, { status: "complete", payment_status: "paid" });
      assert.equal(await status(one.body.id), "paid", "sans avis de Stripe");
      assert.equal((await cart(1)).body.pay_url, undefined, "déjà payée");

      const two = (await cart(2)).body;
      const paid = { ...stripe.at(two.pay_url), status: "complete", payment_status: "paid" };
      assert.equal(await stripe.notify(api, "checkout.session.completed", paid, "whsec_autre"), 400);
      assert.equal(await stripe.notify(api, "checkout.session.completed", { ...paid, amount_total: 1 }), 200);
      assert.equal(await saved(two.id), "unpaid", "un autre montant ne paie pas la commande");
      assert.equal(await stripe.notify(api, "checkout.session.completed", { ...paid, payment_status: "unpaid" }), 200);
      assert.equal(await saved(two.id), "processing");
      assert.equal(await stripe.notify(api, "checkout.session.async_payment_succeeded", paid), 200);
      assert.equal(await saved(two.id), "paid");
      await stripe.notify(api, "checkout.session.expired", { ...paid, status: "expired" });
      assert.equal(await saved(two.id), "paid", "un avis en retard ne défait rien");

      const three = (await cart(3)).body;
      stripe.at(three.pay_url).status = "expired";
      const renewed = (await cart(3)).body;
      assert.equal(renewed.id, three.id);
      assert.notEqual(renewed.pay_url, three.pay_url, "une page finie est remplacée");

      assert.equal(await status((await cart(4, { later: true })).body.id), "pending");
      for (const bad of ["https://ailleurs.example", "javascript://x", "https://boutique.example.ailleurs.example/", 'app://"onload', 3]) assert.equal((await cart(5, { back: bad })).status, 400, String(bad));
      assert.equal((await fetch(`${api}/paid?back=${encodeURIComponent("https://ailleurs.example")}`)).status, 400);
      assert.equal((await cart(6, { shown_cents: 1 })).status, 409, "le client n'a pas lu ce montant");
      await query(url, "insert into fees values ('livraison', 490)");
      const four = await cart(7, { shown_cents: 2 * a.price_cents + 490 });
      assert.equal(stripe.at(four.body.pay_url).amount_total, 2 * a.price_cents + 490, "avec la livraison");
      // Le franc CFA n'a pas de centimes : 5 000 F restent 5 000 F.
      await query(url, "insert into articles (id, title, price_cents, currency) values ('pagne', 'Pagne', 500000, 'XOF'); delete from fees");
      assert.equal(stripe.at((await cart(8, { lines: [{ title: "Pagne", quantity: 1 }] })).body.pay_url).amount_total, 5000);
      await query(url, "delete from orders where request_key like 'cle-de-mon-paiement-%'");
    }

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

    // La photo de profil, puis celle d'un article.
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const lina = (await call("POST", "/account", null, { ...camille, email: "lina@exemple.com" })).body.token;
    const photoOf = async (key) => (await call("GET", "/account", key)).body.account.photo;
    assert.equal(await photoOf(lina), null);
    assert.equal((await call("PUT", "/account/photo", null, { photo: png.toString("base64") })).status, 401);
    assert.equal((await call("PUT", "/account/photo", lina, { photo: Buffer.from("<svg onload=alert(1)>").toString("base64") })).status, 400);
    assert.equal((await call("PUT", "/account/photo", lina, { photo: Buffer.concat([png, Buffer.alloc(1 << 20)]).toString("base64") })).status, 413);
    const kept = (await call("PUT", "/account/photo", lina, { photo: png.toString("base64") })).body.photo;
    assert.equal(await photoOf(lina), kept);
    const shown = await fetch(api + kept);
    assert.deepEqual([shown.headers.get("content-type"), shown.headers.get("x-content-type-options")], ["image/png", "nosniff"]);
    assert.ok(Buffer.from(await shown.arrayBuffer()).equals(png));
    const next = (await call("PUT", "/account/photo", lina, { photo: png.toString("base64") })).body.photo;
    assert.notEqual(next, kept);
    assert.equal((await fetch(api + kept)).status, 404, "l'ancienne photo n'est pas gardée");
    assert.equal((await call("DELETE", "/account/photo", lina)).status, 204);
    assert.equal(await photoOf(lina), null);
    const last = (await call("PUT", "/account/photo", lina, { photo: png.toString("base64") })).body.photo;
    assert.equal((await call("DELETE", "/account", lina)).status, 204);
    assert.equal((await fetch(api + last)).status, 404, "la photo part avec le compte");
    writeFileSync(join(cwd, "photo.png"), png);
    const give = (...args) => npm("run", "photo", "--", ...args);
    await assert.rejects(give("Article inconnu", "photo.png"), /Aucun article/);
    await assert.rejects(give(a.title, "package.json"), /JPEG, PNG ou WebP/);
    await give(a.title.toUpperCase(), "photo.png");
    await give(a.id, "photo.png");
    const { image_url: picture } = await (await fetch(`${api}/articles/${a.id}`)).json();
    assert.equal((await fetch(api + picture)).status, 200);
    assert.equal((await query(url, "select id from photos")).length, 1, "l'ancienne photo de l'article est partie");

    // Mot de passe oublié. Le Worker, lui, ne peut pas être détourné vers le faux service d'e-mails.
    if (hosting !== "cloudflare") {
      const forgot = (email) => call("POST", "/password/forgot", null, { email });
      const change = (key, password, again = password) => fetch(`${api}/password`, { method: "POST", body: new URLSearchParams({ key, password, again }) });
      const keyOf = (mail) => new RegExp(`${api}/password\\?key=([\\w-]{43})\\n`).exec(mail.textContent ?? mail.text)[1];
      assert.equal((await forgot("personne@exemple.com")).status, 204, "la réponse ne dit pas qui a un compte");
      assert.equal((await forgot("pas une adresse")).status, 400);
      assert.equal(stripe.mails.length, 0);
      const asked = await Promise.all(Array.from({ length: 6 }, () => forgot("B@exemple.com")));
      assert.ok(asked.every((x) => x.status === 204), JSON.stringify(asked));
      assert.equal(stripe.mails.length, 3, "trois liens par heure");
      const { to, from, sender } = stripe.mails[0];
      if (mailer === "resend") assert.deepEqual({ to, from }, { to: ["b@exemple.com"], from: '"Ma boutique" <bonjour@exemple.com>' });
      else assert.deepEqual({ to, sender }, { to: [{ email: "b@exemple.com" }], sender: { name: "Ma boutique", email: "bonjour@exemple.com" } });
      const [first, second] = stripe.mails.map(keyOf);
      const opened = await fetch(`${api}/password?key=${first}`);
      assert.match(await opened.text(), /type="password"/);
      assert.equal(opened.headers.get("referrer-policy"), "no-referrer");
      assert.match(opened.headers.get("content-security-policy"), /default-src 'none'/);
      assert.ok(!(await (await fetch(`${api}/password?key=${encodeURIComponent('"><script>')}`)).text()).includes("<script>"));
      assert.equal((await change(first, "court")).status, 400);
      assert.equal((await change(first, "le nouveau mot", "un autre mot")).status, 400);
      assert.equal((await change("x".repeat(43), "le nouveau mot")).status, 410);
      const tries = await Promise.all([1, 2].map(() => change(first, "le nouveau mot")));
      assert.deepEqual(tries.map((x) => x.status).sort(), [200, 410], "un lien sert une fois");
      assert.equal((await change(second, "encore un autre")).status, 410, "les autres liens s'éteignent");
      assert.equal((await call("GET", "/account", other)).status, 401, "les sessions ouvertes sont fermées");
      assert.equal((await call("POST", "/session", null, { ...camille, email: "b@exemple.com" })).status, 401);
      assert.equal((await call("POST", "/session", null, { email: "b@exemple.com", password: "le nouveau mot" })).status, 200, "le blocage est levé");
      await query(url, "update resets set created_at = now() - interval '2 hours'");
      await forgot("b@exemple.com");
      await query(url, "update resets set expires_at = now() where used_at is null");
      assert.equal((await change(keyOf(stripe.mails[3]), "le nouveau mot")).status, 410, "un lien fini ne sert plus");
      const [{ kept }] = await query(url, `select count(*)::int as kept from resets where token_hash = '${first}'`);
      assert.equal(kept, 0, "la base n'a que l'empreinte du lien");
    }
    assert.equal((await call("DELETE", "/account", made.body.token)).status, 204);
    assert.equal((await call("POST", "/session", null, camille)).status, 401);
    const [{ safe }] = await query(url, "select not exists (select 1 from customers where password like '%mot de passe%') and not exists (select 1 from sessions where length(token_hash) <> 64) as safe");
    assert.ok(safe);

    const cors = (origin) => fetch(`${api}/articles`, { headers: { Origin: origin } }).then((r) => r.headers.get("access-control-allow-origin"));
    assert.equal(await cors("https://ailleurs.example"), null);
    if (hosting !== "cloudflare") assert.equal(await cors(site), site);

    // En masse : un visiteur est arrêté, les autres non. Ici, wrangler écrit lui-même l'adresse.
    if (hosting !== "cloudflare") {
      const by = async (address) => (await post("{}", { [hosting === "render" ? "CF-Connecting-IP" : "X-Real-IP"]: address })).status;
      const many = await Promise.all(Array.from({ length: 23 }, () => by("203.0.113.7")));
      assert.equal(many.filter((s) => s === 429).length, 3, "vingt commandes, puis il faut attendre");
      assert.equal(await by("203.0.113.8"), 400, "un autre visiteur passe");
      for (let i = 0; i < 20; i++) await by(`2001:db8:0:1::${i}`);
      assert.equal(await by("2001:db8:0:1:ffff::1"), 429, "le même réseau en IPv6");
      assert.equal(await by("2001:db8:0:2::1"), 400);
      await query(url, "update visits set started_at = now() - interval '11 minutes'");
      assert.equal(await by("203.0.113.7"), 400, "le temps passé, il peut revenir");
      const [{ hidden }] = await query(url, "select not exists (select 1 from visits where who like '%.%') as hidden");
      assert.ok(hidden, "l'adresse n'est pas gardée");
    }

    const [{ orders, lines }] = await query(url, "select (select count(*)::int from orders) as orders, (select count(*)::int from order_lines) as lines");
    assert.deepEqual({ orders, lines }, { orders: 4, lines: 7 });
    const open = await query(url, "select relname from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace and not relrowsecurity");
    assert.deepEqual(open, [], "chaque table est fermée à l'API de l'hébergeur");
    console.log(`✓ ${hosting}`);
  } catch (e) {
    console.error(`✗ ${hosting}\n${log.slice(-3000)}`);
    throw e;
  } finally {
    stripe.close();
    // Tout le groupe : wrangler lance d'autres programmes.
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {}
  }
}

const results = await Promise.allSettled(hostings.map(check));
for (const r of results) if (r.status === "rejected") console.error(r.reason.stderr || r.reason.stdout || r.reason);
process.exit(results.some((r) => r.status === "rejected") ? 1 : 0);
