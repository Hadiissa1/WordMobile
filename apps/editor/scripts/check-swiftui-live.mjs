// Touche et tape dans les applications iPhone générées, dans le simulateur :
// recherche, filtres, favori, navigation, message. Il faut un Mac avec Xcode.
//   node scripts/generate.mjs swiftui <dossier> ecommerce messaging health
//   node scripts/check-swiftui-live.mjs <dossier>
// Avec un serveur (SERVICES), un achat entier, lancé par shop-server.mjs :
//   node scripts/shop-server.mjs <dossier>/ecommerce node scripts/check-swiftui-live.mjs <dossier> ecommerce:Achat
// Les projets sont copiés, puis reçoivent une cible de test (check-swiftui/Vivant.swift).
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = resolve(process.argv[2] ?? "");
const work = join(dir, "_vivant");
rmSync(work, { recursive: true, force: true });

/** Ajoute la cible « Essais » au projet livré. */
function withTests(project) {
  const id = (n) => `B0000000000000000000000${n}`;
  const add = (text, before, more) => {
    if (text.split(before).length !== 2) throw new Error(`repère introuvable dans le projet : ${before}`);
    return text.replace(before, () => more + before);
  };
  const phase = (n, isa) => `\t\t${id(n)} = {isa = ${isa}; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; };\n`;
  let p = project;
  p = add(p, "/* End PBXFileReference section */", `\t\t${id(1)} = {isa = PBXFileReference; explicitFileType = wrapper.cfbundle; includeInIndex = 0; path = Essais.xctest; sourceTree = BUILT_PRODUCTS_DIR; };\n`);
  p = add(p, "/* End PBXFileSystemSynchronizedRootGroup section */", `\t\t${id(2)} = {isa = PBXFileSystemSynchronizedRootGroup; path = Essais; sourceTree = "<group>"; };\n`);
  p = add(p, "/* End PBXFrameworksBuildPhase section */", phase(3, "PBXFrameworksBuildPhase"));
  p = add(p, "/* End PBXSourcesBuildPhase section */", phase(4, "PBXSourcesBuildPhase"));
  p = add(p, "/* End PBXResourcesBuildPhase section */", phase(5, "PBXResourcesBuildPhase"));
  p = add(
    p,
    "/* End PBXNativeTarget section */",
    `\t\t${id(6)} = {isa = PBXNativeTarget; buildConfigurationList = ${id(7)}; buildPhases = (${id(4)}, ${id(3)}, ${id(5)}, ); buildRules = (); dependencies = (${id(8)}, ); fileSystemSynchronizedGroups = (${id(2)}, ); name = Essais; productName = Essais; productReference = ${id(1)}; productType = "com.apple.product-type.bundle.ui-testing"; };\n`,
  );
  p = add(
    p,
    "/* Begin XCBuildConfiguration section */",
    `\t\t${id(9)} = {isa = PBXContainerItemProxy; containerPortal = A00000000000000000000009; proxyType = 1; remoteGlobalIDString = A00000000000000000000006; remoteInfo = MobileApp; };\n\t\t${id(8)} = {isa = PBXTargetDependency; target = A00000000000000000000006; targetProxy = ${id(9)}; };\n`,
  );
  p = add(
    p,
    "/* End XCBuildConfiguration section */",
    `\t\t${id("A")} = {isa = XCBuildConfiguration; buildSettings = {CODE_SIGN_STYLE = Automatic; GENERATE_INFOPLIST_FILE = YES; PRODUCT_BUNDLE_IDENTIFIER = "com.example.essais"; PRODUCT_NAME = "$(TARGET_NAME)"; SWIFT_VERSION = 5.0; TARGETED_DEVICE_FAMILY = 1; TEST_TARGET_NAME = MobileApp; }; name = Debug; };\n`,
  );
  p = add(p, "/* End XCConfigurationList section */", `\t\t${id(7)} = {isa = XCConfigurationList; buildConfigurations = (${id("A")}, ); defaultConfigurationIsVisible = 0; defaultConfigurationName = Debug; };\n`);
  p = p.replace("\t\t\t\tA00000000000000000000005 /* Products */,", (l) => `\t\t\t\t${id(2)},\n${l}`);
  return p.replace(/(targets = \(\n\s*A00000000000000000000006 \/\* MobileApp \*\/,)/, (l) => `${l}\n\t\t\t\t${id(6)},`);
}

const ref = (id, name, product) => `<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="${id}" BuildableName="${product}" BlueprintName="${name}" ReferencedContainer="container:MobileApp.xcodeproj"/>`;
const scheme = `<?xml version="1.0" encoding="UTF-8"?>
<Scheme LastUpgradeVersion="1600" version="1.7">
  <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES"><BuildActionEntries><BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">${ref("A00000000000000000000006", "MobileApp", "MobileApp.app")}</BuildActionEntry></BuildActionEntries></BuildAction>
  <TestAction buildConfiguration="Debug" selectedDebuggerIdentifier="" selectedLauncherIdentifier="Xcode.IDEFoundation.Launcher.PosixSpawn" shouldUseLaunchSchemeArgsEnv="YES"><Testables><TestableReference skipped="NO">${ref("B00000000000000000000006", "Essais", "Essais.xctest")}</TestableReference></Testables></TestAction>
  <LaunchAction buildConfiguration="Debug"><BuildableProductRunnable runnableDebuggingMode="0">${ref("A00000000000000000000006", "MobileApp", "MobileApp.app")}</BuildableProductRunnable></LaunchAction>
</Scheme>
`;

const devices = JSON.parse(execFileSync("xcrun", ["simctl", "list", "devices", "available", "-j"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })).devices;
const phone = Object.entries(devices).filter(([os]) => os.includes("iOS")).flatMap(([, d]) => d).findLast((d) => d.name.startsWith("iPhone"));

if (phone.state !== "Booted") execFileSync("xcrun", ["simctl", "bootstatus", phone.udid, "-b"], { stdio: "ignore" });

let failed = false;
const asked = process.argv.slice(3).map((a) => a.split(":"));
for (const [id, only] of asked.length ? asked : [["ecommerce", "Boutique"], ["messaging", "Messagerie"], ["health", "Sante"]]) {
  const project = join(work, id);
  cpSync(join(dir, id), project, { recursive: true, filter: (from) => from !== join(dir, id, "server") });
  const file = join(project, "MobileApp.xcodeproj/project.pbxproj");
  const delivered = readFileSync(file, "utf8");
  writeFileSync(file, withTests(delivered));
  // Chaque essai part d'une application neuve : sinon, le panier de l'essai d'avant resterait.
  const bundle = delivered.match(/PRODUCT_BUNDLE_IDENTIFIER = "?([\w.-]+)"?;/)[1];
  spawnSync("xcrun", ["simctl", "uninstall", phone.udid, bundle], { stdio: "inherit" });
  mkdirSync(join(project, "MobileApp.xcodeproj/xcshareddata/xcschemes"), { recursive: true });
  writeFileSync(join(project, "MobileApp.xcodeproj/xcshareddata/xcschemes/Essais.xcscheme"), scheme);
  mkdirSync(join(project, "Essais"));
  for (const f of ["Vivant.swift", "Achat.swift"]) cpSync(fileURLToPath(new URL(`check-swiftui/${f}`, import.meta.url)), join(project, "Essais", f));
  const { status } = spawnSync(
    "xcodebuild",
    ["test", "-quiet", "-project", "MobileApp.xcodeproj", "-scheme", "Essais", "-destination", `id=${phone.udid}`, `-only-testing:Essais/${only}`, "-resultBundlePath", join(work, `${id}.xcresult`), "-derivedDataPath", join(work, "_construit", id), // Le trousseau du simulateur ne s'ouvre qu'à une application signée.
      only === "Achat" ? "CODE_SIGN_IDENTITY=-" : "CODE_SIGNING_ALLOWED=NO"],
    { cwd: project, stdio: "inherit" },
  );
  console.log(`${id} : ${status === 0 ? "tout répond" : "ERREUR"}`);
  // Avec -quiet, xcodebuild tait la raison de l'échec.
  if (status !== 0) spawnSync("xcrun", ["xcresulttool", "get", "test-results", "tests", "--path", join(work, `${id}.xcresult`)], { stdio: "inherit" });
  // Les derniers gestes avant l'échec.
  if (status !== 0) {
    const { stdout } = spawnSync("xcrun", ["xcresulttool", "get", "test-results", "activities", "--test-id", `${only}/test${only}()`, "--path", join(work, `${id}.xcresult`)], { encoding: "utf8", maxBuffer: 1 << 28 });
    console.log([...(stdout ?? "").matchAll(/"title" : "(.*)"/g)].map((m) => m[1]).filter((t) => !/^(Checking|Capturing|Debug description)/.test(t)).slice(-60).join("\n"));
  }
  failed ||= status !== 0;
}
process.exit(failed ? 1 : 0);
