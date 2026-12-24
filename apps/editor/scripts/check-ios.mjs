// Ouvre les applications React Native générées dans Expo Go, sur un iPhone
// simulé, puis y touche et y tape avec Maestro. Il faut un Mac avec Xcode.
//   node scripts/generate.mjs react-native <dossier> ecommerce messaging
//   (cd <dossier>/<modèle> && npm install), puis
//   node scripts/check-ios.mjs <dossier>
// Captures : <dossier>/_iphone. Les gestes : check-ios/*.yaml.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = resolve(process.argv[2] ?? "");
const out = join(dir, "_iphone");
mkdirSync(out, { recursive: true });
const run = (...args) => spawnSync("xcrun", ["simctl", ...args], { stdio: "inherit" }).status;
const stop = (p) => {
  try {
    process.kill(-p.pid);
  } catch {
    // Déjà arrêté.
  }
};
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

const devices = JSON.parse(execFileSync("xcrun", ["simctl", "list", "devices", "available", "-j"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })).devices;
const phone = Object.entries(devices).filter(([os]) => os.includes("iOS")).flatMap(([, d]) => d).findLast((d) => d.name.startsWith("iPhone"));
console.log(`iPhone simulé : ${phone.name}`);
// Le clavier du Mac cacherait celui du téléphone.
spawnSync("defaults", ["write", "com.apple.iphonesimulator", "ConnectHardwareKeyboard", "-bool", "false"]);
if (phone.state !== "Booted") run("boot", phone.udid);
run("bootstatus", phone.udid, "-b");
// Pas de visite guidée d'Expo Go par-dessus l'application.
run("spawn", phone.udid, "defaults", "write", "host.exp.Exponent", "EXDevMenuIsOnboardingFinished", "-bool", "YES");

let failed = false;
for (const [i, id] of ["ecommerce", "messaging"].entries()) {
  let expo;
  let log = "";
  // Le premier lancement d'Expo Go sur un iPhone neuf dépasse parfois le délai d'Apple : on rouvre.
  for (let go = 1; go <= 3 && !/iOS Bundled/.test(log); go++) {
    if (go > 1) console.log(`${id} : nouvel essai d'ouverture (${go})`);
    expo = spawn("npx", ["expo", "start", "--ios", "--port", String(8081 + i)], { cwd: join(dir, id), detached: true, env: { ...process.env, CI: "1" } });
    for (const s of [expo.stdout, expo.stderr]) s.on("data", (b) => void ((log += b), process.stdout.write(b)));
    const until = Date.now() + 5 * 60_000;
    while (!/iOS Bundled/.test(log) && Date.now() < until && expo.exitCode === null) await wait(1000);
    if (!/iOS Bundled/.test(log)) {
      stop(expo);
      await wait(3000);
    }
  }
  const { status } = spawnSync("maestro", ["--device", phone.udid, "test", fileURLToPath(new URL(`check-ios/${id}.yaml`, import.meta.url))], { cwd: out, stdio: "inherit" });
  run("io", phone.udid, "screenshot", join(out, `${id}-fin.png`));
  // Une erreur de l'application s'écrit dans le journal d'Expo, même si l'écran répond.
  await wait(500);
  const errors = log.split("\n").filter((l) => /^\s*(ERROR|WARN)\b/.test(l));
  console.log(`${id} : ${status === 0 ? "tout répond" : "ERREUR"}${errors.length ? `\n${errors.join("\n")}` : ""}`);
  failed ||= status !== 0 || errors.some((l) => /ERROR/.test(l));
  stop(expo);
}
// Selon sa version, Maestro range ses captures ici ou dans son dossier.
const theirs = join(homedir(), ".maestro/tests");
if (existsSync(theirs)) for (const f of readdirSync(theirs, { recursive: true })) if (/^(ecommerce|messaging)-\d.*\.png$/.test(basename(f))) cpSync(join(theirs, f), join(out, basename(f)));
if (!readdirSync(out).some((f) => f.endsWith(".png"))) failed = true;
// WM_IMAGES=1 : de petites captures dans le journal, lisibles là où les fichiers d'un essai ne se téléchargent pas.
if (process.env.WM_IMAGES)
  for (const f of readdirSync(out).filter((x) => x.endsWith(".png"))) {
    const small = join(out, f.replace(".png", ".jpg"));
    spawnSync("sips", ["-Z", "800", "-s", "format", "jpeg", "-s", "formatOptions", "45", join(out, f), "--out", small], { stdio: "ignore" });
    if (existsSync(small)) console.log(`IMAGE ${f} ${readFileSync(small).toString("base64")}`);
  }
process.exit(failed ? 1 : 0);
