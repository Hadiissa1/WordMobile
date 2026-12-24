// Envoie au vrai Claude les demandes préparées dans « requests », et range les
// réponses dans « replies ». La clé est tapée ici, gardée en mémoire seulement :
// jamais écrite, jamais affichée, envoyée seulement à api.anthropic.com.
// S'arrête avant de dépasser PLAFOND dollars. Node 20 ou plus, rien à installer.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PLAFOND = 2;
const API = "https://api.anthropic.com/v1/messages";
const ATTENTE_MAX = 60 * 60_000;
const DELAI = 280_000;
const ENSEMBLE = 3;

const dir = dirname(fileURLToPath(import.meta.url));
const requests = join(dir, "requests");
const replies = join(dir, "replies");
for (const d of [requests, replies]) mkdirSync(d, { recursive: true });

// Dollars par million de jetons : [lus, écrits]. Inconnu : le plus cher des Opus.
const price = (model) => (/^claude-opus-5-[56]/.test(model) ? [4, 20] : [5, 25]);
const worst = (body) => {
  const text = JSON.stringify({ ...body, messages: body.messages.map((m) => (typeof m.content === "string" ? m : m.content.filter((c) => c.type === "text"))) });
  return ((text.length / 2.5 + 6000) * 6.25 + body.max_tokens * 25) / 1e6;
};
const cost = (r) => {
  const u = r.usage ?? {};
  const [i, o] = price(r.model ?? "");
  return ((u.input_tokens ?? 0) * i + (u.cache_creation_input_tokens ?? 0) * i * 1.25 + (u.cache_read_input_tokens ?? 0) * i * 0.1 + (u.output_tokens ?? 0) * o) / 1e6;
};

function askKey() {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      console.log("Ouvrez ce fichier avec un double-clic sur essai-ia.cmd.");
      process.exit(1);
    }
    stdout.write("Collez la clé « wordmobile » (clic droit), puis Entrée. Elle ne s'affiche pas : ");
    let key = "";
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    const onData = (s) => {
      for (const c of s) {
        if (c === "\u0003") process.exit(0);
        if (c === "\r" || c === "\n") {
          stdin.off("data", onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write("\n");
          return resolve(key.trim());
        }
        if (c === "\u007f" || c === "\b") key = key.slice(0, -1);
        else if (c > " " && c <= "~") key += c;
      }
    };
    stdin.on("data", onData);
  });
}

let key = "";
async function newKey() {
  do {
    key = await askKey();
    if (!key.startsWith("sk-ant-")) console.log("Ce n'est pas une clé de l'API Claude (elle commence par sk-ant-).");
  } while (!key.startsWith("sk-ant-"));
}

let spent = 0;
let reserved = 0;
let checked = false;
const skipped = new Set();

function waiting() {
  const out = [];
  for (const f of readdirSync(requests).filter((f) => /^[0-9a-f]{16}\.json$/.test(f)).sort()) {
    if (skipped.has(f) || existsSync(join(replies, f))) continue;
    try {
      const r = JSON.parse(readFileSync(join(requests, f), "utf8"));
      if (!String(r.body.model).startsWith("claude-") || !(r.body.max_tokens <= 32_000)) throw new Error("demande inattendue");
      out.push({ file: f, ...r });
    } catch (e) {
      // Fichier encore en cours d'écriture : relu au tour suivant.
      if (!(e instanceof SyntaxError)) skipped.add(f);
    }
  }
  return out;
}

/** Rend « key » si la clé ou le compte bloque : rien n'est enregistré. */
async function send(r) {
  const most = worst(r.body);
  reserved += most;
  const start = Date.now();
  try {
    const res = await fetch(API, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(DELAI),
      headers: { ...r.headers, "content-type": "application/json", "x-api-key": key },
      body: JSON.stringify(r.body),
    });
    const body = await res.json();
    const ms = Date.now() - start;
    const message = String(body?.error?.message ?? "");
    if (res.status === 401 || res.status === 403 || res.status === 402 || /credit balance|usage limits?/i.test(message)) {
      console.log(`  L'API refuse : ${message.slice(0, 300)}`);
      return "key";
    }
    if (res.status === 429 || res.status >= 500) {
      console.log(`  Claude est occupé (${res.status}), nouvel essai dans 20 s.`);
      await new Promise((ok) => setTimeout(ok, 20_000));
      return "retry";
    }
    checked = true;
    const dollars = res.ok ? cost(body) : 0;
    spent += dollars;
    const headers = {};
    for (const h of ["request-id", "retry-after"]) if (res.headers.get(h)) headers[h] = res.headers.get(h);
    const target = join(replies, r.file);
    writeFileSync(`${target}.tmp`, JSON.stringify({ status: res.status, headers, ms, dollars, body }));
    renameSync(`${target}.tmp`, target);
    console.log(`  ${r.id} : ${res.ok ? body.stop_reason : `erreur ${res.status}`}, ${Math.round(ms / 1000)} s, ${dollars.toFixed(3)} $ (total ${spent.toFixed(2)} $)`);
    return "ok";
  } catch (e) {
    // La réponse a pu être facturée : on compte le pire et on n'insiste pas.
    spent += most;
    skipped.add(r.file);
    console.log(`  ${r.id} : pas de réponse (${e.name}). Demande laissée de côté.`);
    return "ok";
  } finally {
    reserved -= most;
  }
}

if (Number(process.versions.node.split(".")[0]) < 20) {
  console.log("Il faut Node 20 ou plus.");
  process.exit(1);
}
// Une fenêtre rouverte repart de ce qui a déjà été dépensé.
for (const f of readdirSync(replies).filter((f) => f.endsWith(".json"))) {
  try {
    spent += JSON.parse(readFileSync(join(replies, f), "utf8")).dollars ?? 0;
  } catch {}
}
console.log(`Essai de l'IA de WordMobile. ${waiting().length} demandes prêtes, ${spent.toFixed(2)} $ déjà dépensés, plafond ${PLAFOND} $.\n`);
await newKey();
let idle = Date.now();
let told = false;
while (Date.now() - idle < ATTENTE_MAX && !existsSync(join(dir, "fini.txt"))) {
  const todo = waiting();
  const batch = [];
  let planned = spent + reserved;
  for (const r of todo.slice(0, checked ? ENSEMBLE : 1)) {
    if (planned + worst(r.body) > PLAFOND) break;
    planned += worst(r.body);
    batch.push(r);
  }
  if (todo.length && !batch.length) {
    console.log(`Plafond de ${PLAFOND} $ presque atteint : arrêt.`);
    break;
  }
  if (!batch.length) {
    if (!told) console.log("Tout est envoyé. Laissez cette fenêtre ouverte : d'autres demandes peuvent arriver. (Ctrl+C pour arrêter)");
    told = true;
    await new Promise((ok) => setTimeout(ok, 3000));
    continue;
  }
  told = false;
  console.log(`Envoi de ${batch.length} demande(s)…`);
  const ends = await Promise.all(batch.map(send));
  idle = Date.now();
  if (ends.includes("key")) await newKey();
}
key = "";
console.log(`Terminé. Dépensé : environ ${spent.toFixed(2)} $. Vous pouvez fermer cette fenêtre.`);
