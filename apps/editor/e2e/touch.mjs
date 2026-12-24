// Touche tout ce qui se touche dans chaque modèle de départ, écran par écran :
// liens, puces, cœurs, recherche, message, panier. Les gestes viennent du
// design ; ils se jouent sur l'aperçu (touch.e2e.mjs) et sur l'application
// React Native générée (scripts/check-touch.mjs).
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

/** Les gestes de chaque modèle, et ce qui doit se passer. */
export async function plans() {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const vite = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
  const load = (path) => vite.ssrLoadModule(`/src/${path}`);
  try {
    const [{ TEMPLATES }, { behaviorOf, headerToggle, matches }, { screenLinks }, { walk }, { cartIn }, { articlesIn }] = await Promise.all(["model/templates/index.ts", "model/behavior.ts", "model/links.ts", "model/tree.ts", "model/cart.ts", "model/article.ts"].map(load));
    return TEMPLATES.map((t) => planOf(t, { behaviorOf, headerToggle, matches, screenLinks, walk, cartIn, articlesIn }));
  } finally {
    await vite.close();
  }
}

function planOf(template, m) {
  const design = template.make();
  const articles = m.articlesIn(design);
  const screens = design.screens.map((s) => {
    const b = m.behaviorOf(s);
    const seen = [];
    const all = [];
    const icons = [];
    m.walk(s.root, (e) => {
      all.push(e.id);
      if (e.type === "header") e.actions?.forEach((a, i) => m.headerToggle(e, i) && icons.push({ header: e.id, icon: a }));
      if (["header", "button", "input", "icon", "image"].includes(e.type) || (e.type === "text" && e.content.trim())) seen.push(e.id);
    });
    const open = m.screenLinks(s.root).map((l) => ({
      to: l.to,
      ...(l.tab !== undefined ? { tab: l.el.tabs[l.tab].label, bar: l.el.id } : l.el.type === "header" ? { header: l.el.id, icon: l.icon === undefined ? "Retour" : l.el.actions[l.icon].icon } : { id: l.el.id }),
      title: articles.all.get(articles.links.get(s.id)?.get(l.el.id))?.title,
    }));
    const finder = b.finder && { inputs: b.finder.inputs, items: b.finder.items.map((i) => ({ id: i.id, text: i.text, title: i.title })) };
    const choices = b.choices.map((c) => ({ ...c, shows: c.words?.map((w) => finder.items.filter((i) => m.matches(i.text, w)).map((i) => i.id)) }));
    const cart = m.cartIn(design)?.screens.get(s.id);
    return { id: s.id, seen, all, open, icons, toggles: [...b.toggles.keys()], choices, finder, composer: b.composer, edits: cart ? [...cart.edits].map(([id, e]) => ({ id, ...e })) : [] };
  });
  // Un chemin de touchers depuis le premier écran, pour l'application, où l'on ne peut pas sauter à une page.
  const paths = new Map([[screens[0].id, []]]);
  for (const [id, path] of paths) for (const o of screens.find((s) => s.id === id).open) if (o.to && !paths.has(o.to)) paths.set(o.to, [...path, o]);
  return { id: template.id, name: template.name, screens: screens.map((s) => ({ ...s, path: paths.get(s.id) })) };
}

/**
 * Joue un plan. `goTo(écran)` y mène, tout remis à neuf ; `el` et `text` comme
 * dans live.mjs ; `ids()` : les éléments visibles de l'écran affiché.
 * Rend le nombre de touchers.
 */
export async function touchAll(plan, { page, el, text, ids, goTo }) {
  let count = 0;
  const until = async (what, test) => {
    const end = Date.now() + 6_000;
    for (;;) {
      if (await test()) return;
      if (Date.now() > end) assert.fail(`${plan.id} : ${what}`);
      await page.waitForTimeout(30);
    }
  };
  const screen = (id) => plan.screens.find((s) => s.id === id);
  const spot = (o) => (o.tab ? el(o.bar).getByText(o.tab, { exact: true }) : o.header ? el(o.header).getByLabel(o.icon, { exact: true }).first() : el(o.id).first());
  const touch = async (locator) => {
    count++;
    await locator.click();
  };
  const colour = (id) => el(id).evaluate((e) => {
    // La couleur est posée sur l'élément ou sur ce qu'il contient, selon la techno.
    const own = [e, ...e.querySelectorAll("*")].map((x) => getComputedStyle(x).backgroundColor);
    return own.find((c) => c !== "rgba(0, 0, 0, 0)") ?? "";
  });
  const look = (l) => l.evaluate((e) => {
    const x = e.closest("[aria-pressed],[aria-selected]") ?? e;
    return x.getAttribute("aria-pressed") ?? x.getAttribute("aria-selected");
  });
  const shown = async (id, from) => {
    const s = screen(id);
    const others = from && from !== id ? screen(from).seen.filter((x) => !s.all.includes(x)) : [];
    await until(`l'écran « ${id} » devait s'ouvrir${from ? ` depuis « ${from} »` : ""}`, async () => {
      const now = new Set(await ids());
      return s.seen.every((x) => now.has(x)) && !others.some((x) => now.has(x));
    });
  };
  const follow = async (path) => {
    for (const [i, o] of path.entries()) {
      await shown(i ? path[i - 1].to : plan.screens[0].id, i > 1 ? path[i - 2].to : undefined);
      await spot(o).click();
    }
  };

  for (const s of plan.screens) {
    const start = async () => {
      await goTo(s, follow);
      await shown(s.id, s.path.length > 1 ? s.path.at(-2).to : undefined);
    };
    const at = `« ${s.id} »`;
    await start();
    // Ce qui change l'écran sans le quitter.
    for (const c of s.choices) {
      const order = c.buttons.map((_, i) => i).filter((i) => i !== c.initial);
      for (const i of [...order, ...(c.initial >= 0 ? [c.initial] : [])]) {
        if (c.marks) {
          await touch(el(c.buttons[i]));
          await until(`${at} : « ${c.labels[i]} » devait être choisi`, async () => {
            const now = new Set(await ids());
            return c.marks.every((id, j) => now.has(id) === (j === i));
          });
          continue;
        }
        const before = await colour(c.buttons[i]);
        await touch(el(c.buttons[i]));
        await until(`${at} : la puce « ${c.labels[i]} » devait s'allumer`, async () => (await colour(c.buttons[i])) !== before);
        if (c.shows) {
          await until(`${at} : « ${c.labels[i]} » devait filtrer`, async () => {
            const there = await Promise.all(s.finder.items.map((x) => el(x.id).count()));
            return s.finder.items.every((x, j) => there[j] > 0 === c.shows[i].includes(x.id));
          });
        }
      }
    }
    for (const id of s.finder?.inputs ?? []) {
      const field = el(id).locator("input");
      const last = s.finder.items.at(-1);
      count++;
      if (last) {
        await field.fill(last.title.toUpperCase());
        await until(`${at} : la recherche devait garder « ${last.title} »`, async () => (await el(last.id).count()) > 0 && (await el(s.finder.items[0].id).count()) === (s.finder.items.length === 1 || s.finder.items[0].text.includes(last.title) ? 1 : 0));
      }
      await field.fill("zzzz");
      await text("Aucun résultat ici pour « zzzz ».").waitFor();
      await field.fill("");
    }
    for (const l of [...s.toggles.map((id) => el(id).first()), ...s.icons.map(spot)]) {
      const before = await look(l);
      await touch(l);
      await until(`${at} : une icône devait s'allumer`, async () => (await look(l)) !== before);
    }
    if (s.composer) {
      await el(s.composer.input).locator("input").fill("Un essai");
      await touch(el(s.composer.send));
      await text("Un essai").waitFor();
    }
    // Les liens : chacun ouvre la page dessinée, au nom de la carte touchée.
    for (const o of s.open) {
      if (o.to === null && !s.path.length) continue;
      if (o.to === s.id) {
        await start();
        await touch(spot(o));
        await shown(s.id);
        continue;
      }
      await start();
      await touch(spot(o));
      await shown(o.to ?? (s.path.length > 1 ? s.path.at(-2).to : plan.screens[0].id), s.id);
      if (o.title) await text(o.title).first().waitFor();
    }
    for (const e of s.edits.filter((x) => x.by === 0)) {
      await start();
      await touch(el(e.id));
      await el(e.line).waitFor({ state: "detached" });
    }
  }
  return count;
}

/** Joue les plans, quelques-uns à la fois ; rend le total, ou toutes les pannes. */
export async function touchEach(list, run, at = 4) {
  const failures = [];
  let total = 0;
  const queue = [...list];
  await Promise.all(
    Array.from({ length: at }, async () => {
      for (let plan = queue.shift(); plan; plan = queue.shift()) {
        try {
          const n = await run(plan);
          total += n;
          console.log(`${plan.id} : ${plan.screens.length} écrans, ${n} touchers, tout répond`);
        } catch (e) {
          failures.push(e.message.split("\n").slice(0, 6).join("\n"));
        }
      }
    }),
  );
  assert.deepEqual(failures, []);
  return total;
}
