// Vérifie le code Flutter généré : tous les projets d'un dossier, réunis dans une
// seule application pour ne préparer Flutter qu'une fois.
//   node scripts/generate.mjs flutter <dossier>
//   node scripts/check-flutter.mjs <dossier> && cd <dossier>/_ensemble && flutter pub get && flutter analyze && flutter test
// L'essai dessine chaque écran sur un grand et un petit téléphone, en clair et en
// sombre, et échoue au moindre débordement.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = resolve(process.argv[2] ?? "");
const all = join(dir, "_ensemble");
rmSync(all, { recursive: true, force: true });
mkdirSync(join(all, "test"), { recursive: true });
const ids = readdirSync(dir).filter((d) => d !== "_ensemble").sort();
const imports = [];
const screens = [];
const families = new Set();
for (const id of ids) {
  const as = `m_${id.replace(/\W/g, "_")}`;
  cpSync(join(dir, id, "lib"), join(all, "lib", as), { recursive: true });
  if (existsSync(join(dir, id, "photos"))) cpSync(join(dir, id, "photos"), join(all, "photos"), { recursive: true });
  imports.push(`import 'package:ensemble/${as}/theme.dart' as ${as};`);
  const family = /fontFamily: '([^']+)'/.exec(readFileSync(join(dir, id, "lib/theme.dart"), "utf8"))?.[1];
  if (family) families.add(family);
  for (const f of readdirSync(join(dir, id, "lib/screens")).sort()) {
    const name = /^class (\w+) extends/m.exec(readFileSync(join(dir, id, "lib/screens", f), "utf8"))[1];
    imports.push(`import 'package:ensemble/${as}/screens/${f}' as ${as};`);
    screens.push(`  ('${id} ${name}', () => ${as}.AppText.download = false, ${as}.appTheme, const ${as}.${name}()),`);
  }
}
const base = join(dir, ids.includes("tout") ? "tout" : ids[0]);
// Les paquets de tous les projets : « tout » n'a pas tous ceux d'une boutique avec son serveur.
const packages = new Set(ids.flatMap((id) => /^dependencies:\n([\s\S]*?)\n\n/m.exec(readFileSync(join(dir, id, "pubspec.yaml"), "utf8"))[1].split("\n").slice(2)));
const pubspec = readFileSync(join(base, "pubspec.yaml"), "utf8")
  .replace(/^name: .*$/m, "name: ensemble")
  .replace(/(^dependencies:\n.*\n.*\n)[\s\S]*?\n\n/m, (_, head) => `${head}${[...packages].sort().join("\n")}\n\n`);
writeFileSync(join(all, "pubspec.yaml"), pubspec);
cpSync(join(base, "analysis_options.yaml"), join(all, "analysis_options.yaml"));
// La police des essais de Flutter dessine des carrés : une vraie police donne de vraies largeurs.
cpSync(fileURLToPath(new URL("../../../demos/flutter/assets/fonts", import.meta.url)), join(all, "test/fonts"), { recursive: true });
writeFileSync(
  join(all, "test/ecrans_test.dart"),
  `import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
${imports.sort().join("\n")}

final screens = <(String, void Function(), ThemeData Function(Brightness), Widget)>[
${screens.join("\n")}
];

void main() {
  setUpAll(() async {
    for (final family in [${[...families].map((f) => `'${f}'`).join(", ")}]) {
      final loader = FontLoader(family);
      for (final f in Directory('test/fonts').listSync().whereType<File>()) {
        if (!f.path.endsWith('.ttf')) continue;
        loader.addFont(Future.value(ByteData.sublistView(f.readAsBytesSync())));
      }
      await loader.load();
    }
  });
  for (final (name, prepare, theme, screen) in screens) {
    for (final size in const [Size(393, 852), Size(320, 568)]) {
      for (final brightness in Brightness.values) {
        testWidgets('$name \${size.width.toInt()} \${brightness.name}', (tester) async {
          prepare();
          tester.view.physicalSize = size;
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.reset);
          await tester.pumpWidget(MaterialApp(theme: theme(brightness), home: screen));
          await tester.pump(const Duration(seconds: 5));
          expect(tester.takeException(), isNull);
          expect(find.byType(Scaffold), findsOneWidget);
        });
      }
    }
  }
}
`,
);
// On y touche et on y tape, recherche comprise.
if (["ecommerce", "messaging", "health", "banking"].every((id) => ids.includes(id))) cpSync(fileURLToPath(new URL("check-flutter/vivant_test.dart", import.meta.url)), join(all, "test/vivant_test.dart"));
console.log(`${ids.length} projets, ${screens.length} écrans`);
