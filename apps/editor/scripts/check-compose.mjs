// Vérifie le code Jetpack Compose généré : tous les projets d'un dossier, réunis
// dans une seule application pour ne préparer Android qu'une fois.
//   node scripts/generate.mjs jetpack-compose <dossier>
//   node scripts/check-compose.mjs <dossier> && cd <dossier>/_ensemble && gradle testDebugUnitTest
// L'essai dessine chaque écran sur un grand et un petit téléphone, en clair et en
// sombre, garde l'image, et échoue si un élément dépasse sur le côté ou si un
// texte est écrasé.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = resolve(process.argv[2] ?? "");
const all = join(dir, "_ensemble");
rmSync(all, { recursive: true, force: true });
const ids = readdirSync(dir).filter((d) => !d.startsWith("_")).sort();
const base = join(dir, ids.includes("tout") ? "tout" : ids[0]);
for (const f of ["settings.gradle.kts", "build.gradle.kts", "gradle.properties"]) cpSync(join(base, f), join(all, f));
const main = join(all, "app/src/main");
mkdirSync(main, { recursive: true });
writeFileSync(join(main, "AndroidManifest.xml"), '<manifest xmlns:android="http://schemas.android.com/apk/res/android" />\n');

const screens = [];
const packages = new Set();
for (const id of ids) {
  const gradle = readFileSync(join(dir, id, "app/build.gradle.kts"), "utf8");
  const pkg = /namespace = "([\w.]+)"/.exec(gradle)[1];
  if (packages.has(pkg)) throw new Error(`deux projets ont le paquet ${pkg}`);
  packages.add(pkg);
  const src = join("app/src/main/kotlin", ...pkg.split("."));
  cpSync(join(dir, id, src), join(all, src), { recursive: true });
  const assets = join(dir, id, "app/src/main/assets");
  if (existsSync(assets)) cpSync(assets, join(main, "assets"), { recursive: true });
  for (const f of readdirSync(join(all, src, "screens")).sort()) {
    const name = f.replace(/\.kt$/, "");
    screens.push(`        Case("${id}-${name}") { ${pkg}.theme.AppTheme { ${pkg}.screens.${name}() } },`);
  }
}
writeFileSync(
  join(all, "app/build.gradle.kts"),
  readFileSync(join(base, "app/build.gradle.kts"), "utf8")
    .replace(/(namespace|applicationId) = ".*"/g, '$1 = "com.example.ensemble"')
    .replace("    buildFeatures {", "    testOptions {\n        unitTests.isIncludeAndroidResources = true\n        unitTests.all {\n            // Les images sont un résultat du test : si Gradle le reprend de son cache, elles reviennent avec.\n            it.outputs.dir(layout.buildDirectory.dir(\"ecrans\"))\n            it.maxHeapSize = \"3g\"\n            it.maxParallelForks = 2\n            it.testLogging { exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }\n            it.systemProperty(\"robolectric.pixelCopyRenderMode\", \"hardware\")\n        }\n    }\n\n    buildFeatures {")
    .replace(/\}\s*$/, '    testImplementation("junit:junit:4.13.2")\n    testImplementation("org.robolectric:robolectric:4.18.1")\n    testImplementation("androidx.compose.ui:ui-test-junit4")\n    debugImplementation("androidx.compose.ui:ui-test-manifest")\n}\n'),
);
const test = join(all, "app/src/test/kotlin");
mkdirSync(test, { recursive: true });
// Quatre classes plutôt qu'une : elles se partagent entre les processus de test.
const looks = { GrandClair: "w393dp-h852dp-notnight", GrandSombre: "w393dp-h852dp-night", PetitClair: "w320dp-h568dp-notnight", PetitSombre: "w320dp-h568dp-night" };
writeFileSync(
  join(test, "EcransTest.kt"),
  `import android.graphics.Bitmap
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

class Case(val name: String, val screen: @Composable () -> Unit) {
    override fun toString() = name
}

@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
abstract class Ecrans(private val case: Case) {
    @get:Rule
    val rule = createComposeRule()

    @Test
    fun dessine() {
        // Certaines animations ne finissent jamais : l'horloge avance à la main.
        rule.mainClock.autoAdvance = false
        rule.setContent { case.screen() }
        rule.mainClock.advanceTimeBy(5_000)
        val root = rule.onRoot(useUnmergedTree = true)
        val node = root.fetchSemanticsNode()
        val out = mutableListOf<String>()
        check(node, node.size.width, out)
        val places = StringBuilder()
        list(node, places)
        val file = File("build/ecrans/\${javaClass.simpleName}/\${case.name}.png")
        file.parentFile!!.mkdirs()
        file.outputStream().use { root.captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it) }
        File(file.path.replace(".png", ".txt")).writeText(places.toString())
        assertEquals("ils dépassent ou sont écrasés", emptyList<String>(), out)
        assertTrue(node.children.isNotEmpty())
    }

    /** Place de chaque élément : identifiant, gauche, haut, largeur, hauteur. */
    private fun list(node: SemanticsNode, out: StringBuilder) {
        val at = node.positionInRoot
        node.config.getOrNull(SemanticsProperties.TestTag)?.let {
            out.append("\$it \${at.x.toInt()} \${at.y.toInt()} \${node.size.width} \${node.size.height}\\n")
        }
        node.children.forEach { list(it, out) }
    }

    private fun check(node: SemanticsNode, width: Int, out: MutableList<String>) {
        val left = node.positionInRoot.x
        if (left < -1 || left + node.size.width > width + 1) {
            out += node.config.getOrNull(SemanticsProperties.TestTag) ?: node.config.toString()
        }
        // Un texte écrasé s'écrit une lettre par ligne.
        if (SemanticsProperties.Text in node.config && node.size.height > 48 && node.size.height > 3 * node.size.width) {
            out += "écrasé : \${node.config[SemanticsProperties.Text]}"
        }
        // Ce qui défile sur le côté a le droit de dépasser.
        if (SemanticsProperties.HorizontalScrollAxisRange !in node.config) {
            node.children.forEach { check(it, width, out) }
        }
    }
}
${Object.entries(looks)
  .map(
    ([name, q]) => `
@Config(sdk = [36], qualifiers = "${q}-mdpi")
class ${name}(case: Case) : Ecrans(case) {
    companion object {
        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "{0}")
        fun cases() = ecrans
    }
}
`,
  )
  .join("")}
val ecrans: List<Case>
    get() = listOf(
${screens.join("\n")}
    )
`,
);
// Les gestes ne se jouent que si les modèles qu'ils utilisent sont là.
if (["ecommerce", "messaging", "health", "banking"].every((id) => ids.includes(id))) cpSync(fileURLToPath(new URL("check-compose/VivantTest.kt", import.meta.url)), join(test, "VivantTest.kt"));
// Avec un serveur : un achat complet, lancé par shop-server.mjs.
if (existsSync(join(dir, "ecommerce/server"))) cpSync(fileURLToPath(new URL("check-compose/ServeurTest.kt", import.meta.url)), join(test, "ServeurTest.kt"));
console.log(`${ids.length} projets, ${screens.length} écrans`);
