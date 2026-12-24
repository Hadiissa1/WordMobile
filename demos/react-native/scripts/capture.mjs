// Captures des écrans validés, pour le contrat de design (docs/40).
//
//   npm run export:web && npm run capture
//
// Ouvre la version web de l'application à la taille du design (iPhone 15,
// 2 pixels par point) et range une image par thème dans wordmobile/captures/.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const out = fileURLToPath(new URL('../wordmobile/captures/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon' };

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const path = pathname === '/' ? '/index.html' : normalize(decodeURIComponent(pathname));
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));

// Sans ces deux options, le texte est lissé selon les réglages de la machine :
// le même écran donne alors d'autres pixels ici et en intégration continue.
const browser = await chromium.launch({
  args: ['--font-render-hinting=none', '--disable-lcd-text'],
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
try {
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({
      viewport: { width: 393, height: 852 },
      deviceScaleFactor: 2,
      colorScheme: theme,
      reducedMotion: 'reduce',
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.getByTestId('tabs').waitFor();
    await page.evaluate(() => document.fonts.ready);
    // Les apparitions sont coupées par « réduire les animations » ; ce délai
    // couvre un moteur qui les jouerait quand même.
    await page.waitForTimeout(1000);
    await page.screenshot({ path: join(out, `home.${theme}.png`) });
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
