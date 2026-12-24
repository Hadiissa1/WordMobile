// Compile le code SwiftUI généré, puis dessine chaque écran dans le simulateur.
// Il faut un Mac avec Xcode.
//   node scripts/generate.mjs swiftui <dossier>
//   node scripts/check-swiftui.mjs <dossier>            compile tout, puis dessine
//   node scripts/check-swiftui.mjs <dossier> --compiler compile seulement
// Les images vont dans <dossier>/_ecrans : grand et petit téléphone, clair et sombre.
import { execFile, execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const dir = resolve(process.argv[2] ?? "");
const draw = !process.argv.includes("--compiler");
const ids = readdirSync(dir).filter((d) => !d.startsWith("_")).sort();
const work = join(dir, "_apps");
rmSync(work, { recursive: true, force: true });
const big = { maxBuffer: 64 * 1024 * 1024 };
const sdk = execFileSync("xcrun", ["--sdk", "iphonesimulator", "--show-sdk-path"], { encoding: "utf8" }).trim();
const arch = process.arch === "arm64" ? "arm64" : "x86_64";
const swift = (d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith(".swift")).map((f) => join(f.parentPath, f.name));

/** Ouvre tous les écrans d'un coup, attend la fin des animations, et garde une image de chacun. */
const harness = (names, symbols) => `import SwiftUI
import UIKit

private let screens: [(String, () -> AnyView)] = [
${names.map((n) => `    ("${n}", { AnyView(${n}()) }),`).join("\n")}
]
private let symbols: [String] = ${JSON.stringify(symbols)}

/// Place de chaque élément : identifiant, gauche, haut, largeur, hauteur.
@MainActor
private var places: [String: [String: CGRect]] = [:]

private struct ScreenKey: EnvironmentKey {
    static let defaultValue = ""
}

private extension EnvironmentValues {
    var screenName: String {
        get { self[ScreenKey.self] }
        set { self[ScreenKey.self] = newValue }
    }
}

private struct Probe: ViewModifier {
    let id: String
    @Environment(\\.screenName) private var screen

    func body(content: Content) -> some View {
        content.background(GeometryReader { space in
            let frame = space.frame(in: .global)
            Color.clear
                .onAppear { places[screen, default: [:]][id] = frame }
                .onChange(of: frame) { places[screen, default: [:]][id] = frame }
        })
    }
}

extension View {
    /// Remplace \`accessibilityIdentifier\` dans la copie qu'on dessine.
    func probe(_ id: String) -> some View {
        modifier(Probe(id: id))
    }
}

@main
final class Harness: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        let root = UIViewController()
        window.rootViewController = root
        window.makeKeyAndVisible()
        self.window = window
        for name in symbols where UIImage(systemName: name) == nil { print("SYMBOLE INCONNU \\(name)") }
        var hosts: [(String, UIView)] = []
        for (name, make) in screens {
            for (size, box) in [("grand", CGSize(width: 393, height: 852)), ("petit", CGSize(width: 320, height: 568))] {
                for (look, style) in [("clair", UIUserInterfaceStyle.light), ("sombre", .dark)] {
                    let host = UIHostingController(rootView: make().environment(Navigator(Route.allCases[0])).environment(\\.screenName, "\\(name)-\\(size)-\\(look)"))
                    host.overrideUserInterfaceStyle = style
                    host.safeAreaRegions = []
                    root.addChild(host)
                    host.view.frame = CGRect(origin: .zero, size: box)
                    root.view.addSubview(host.view)
                    host.didMove(toParent: root)
                    hosts.append(("\\(name)-\\(size)-\\(look)", host.view))
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) {
            let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            for (name, view) in hosts {
                root.view.bringSubviewToFront(view)
                let image = UIGraphicsImageRenderer(size: view.bounds.size, format: format).pngData { _ in
                    view.drawHierarchy(in: view.bounds, afterScreenUpdates: true)
                }
                let lines = (places[name] ?? [:]).sorted { ($0.value.minY, $0.value.minX, $0.key) < ($1.value.minY, $1.value.minX, $1.key) }.map { id, f in
                    "\\(id) \\(Int(f.minX)) \\(Int(f.minY)) \\(Int(f.width)) \\(Int(f.height))\\n"
                }
                try! lines.joined().write(to: folder.appendingPathComponent(name + ".txt"), atomically: true, encoding: .utf8)
                try! image.write(to: folder.appendingPathComponent(name + ".png"))
            }
            print("DESSINES \\(hosts.count)")
            exit(0)
        }
        return true
    }
}
`;

const symbols = existsSync(join(dir, "_symboles.json")) ? JSON.parse(readFileSync(join(dir, "_symboles.json"), "utf8")) : [];
const names = (id) => readdirSync(join(dir, id, "App/Screens")).map((f) => f.replace(/\.swift$/, "")).sort();
let failed = false;

async function build(id) {
  const app = join(work, id, "Essai.app");
  mkdirSync(app, { recursive: true });
  const files = swift(join(dir, id, "App"));
  // Le vrai point d'entrée est vérifié avec le reste, puis remplacé pour dessiner.
  const common = ["--sdk", "iphonesimulator", "swiftc", "-sdk", sdk, "-target", `${arch}-apple-ios17.0-simulator`, "-swift-version", "5", "-module-name", "MobileApp", "-parse-as-library", "-suppress-warnings"];
  try {
    await run("xcrun", [...common, "-typecheck", ...files], big);
    if (draw) {
      const main = join(work, id, "Harness.swift");
      const drawn = files.filter((f) => !f.endsWith("/MainApp.swift")).map((f, i) => {
        const copy = join(work, id, `${i}-${basename(f)}`);
        writeFileSync(copy, readFileSync(f, "utf8").replaceAll(".accessibilityIdentifier(", ".probe("));
        return copy;
      });
      writeFileSync(main, harness(names(id), id === ids[0] ? symbols : []));
      await run("xcrun", [...common, "-Onone", ...drawn, main, "-o", join(app, "Essai")], big);
      const plist = { CFBundleExecutable: "Essai", CFBundleIdentifier: `com.example.essai.${id}`, CFBundleName: "Essai", CFBundlePackageType: "APPL", CFBundleVersion: "1", CFBundleShortVersionString: "1", MinimumOSVersion: "17.0" };
      writeFileSync(join(app, "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>${Object.entries(plist).map(([k, v]) => `<key>${k}</key><string>${v}</string>`).join("")}<key>UILaunchScreen</key><dict/></dict></plist>\n`);
    }
    console.log(`${id} : compilé`);
    return true;
  } catch (e) {
    failed = true;
    console.log(`${id} : ERREUR\n${String(e.stderr || e).split("\n").filter((l) => /error|note:/.test(l)).slice(0, 40).join("\n")}`);
    return false;
  }
}

const queue = [...ids];
const ready = [];
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let id = queue.shift(); id; id = queue.shift()) if (await build(id)) ready.push(id);
}));

if (draw && ready.length) {
  const list = JSON.parse(execFileSync("xcrun", ["simctl", "list", "devices", "available", "-j"], { encoding: "utf8", ...big })).devices;
  const phone = Object.entries(list).filter(([os]) => os.includes("iOS")).flatMap(([, d]) => d).findLast((d) => d.name.startsWith("iPhone"));
  if (phone.state !== "Booted") execFileSync("xcrun", ["simctl", "bootstatus", phone.udid, "-b"], { stdio: "ignore" });
  console.log(`simulateur : ${phone.name}`);
  for (const id of ready.sort()) {
    const bundle = `com.example.essai.${id}`;
    try {
      execFileSync("xcrun", ["simctl", "install", phone.udid, join(work, id, "Essai.app")]);
      const { stdout, stderr } = await run("xcrun", ["simctl", "launch", "--console-pty", phone.udid, bundle], { ...big, timeout: 180_000 });
      const wanted = names(id).length * 4;
      const data = execFileSync("xcrun", ["simctl", "get_app_container", phone.udid, bundle, "data"], { encoding: "utf8" }).trim();
      // On compte les images écrites : simctl perd parfois la dernière ligne que l'application imprime.
      const drawn = existsSync(join(data, "Documents")) ? readdirSync(join(data, "Documents")).filter((f) => f.endsWith(".png")).length : 0;
      if (/SYMBOLE INCONNU/.test(stdout) || drawn !== wanted) throw new Error(`${drawn} images sur ${wanted}\n${(stdout + stderr).split("\n").slice(-20).join("\n")}`);
      cpSync(join(data, "Documents"), join(dir, "_ecrans", id), { recursive: true });
      console.log(`${id} : ${wanted} images`);
    } catch (e) {
      failed = true;
      console.log(`${id} : ERREUR au dessin\n${e.message}`);
    }
  }
}
process.exit(failed ? 1 : 0);
