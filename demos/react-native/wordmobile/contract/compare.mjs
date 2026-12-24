// Comparaison de deux captures du même écran (contrat de design, étape 20).
//
// Le même fichier sert dans l'éditeur WordMobile et dans le vrai projet, où
// check.mjs l'utilise : les deux donnent donc toujours le même verdict.
// Aucune dépendance, ni navigateur ni Node.
//
// Une image : { width, height, data } avec 4 octets par pixel (RVBA).

/** Côté d'une case, en pixels : l'image est jugée case par case. */
export const TILE = 16;
/** Différence nette (0 à 255, canal le plus écarté) : un trait, une lettre. */
const STRONG = 64;
/** Pixels nettement différents qu'il faut dans une case. */
const STRONG_COUNT = 10;
/** Différence légère : une teinte de fond qui change. */
const WEAK = 5;
/** Part de la case qui doit avoir changé de teinte. */
const WEAK_SHARE = 0.3;

/**
 * Un pixel a-t-il un semblable dans l'autre image, à un pixel près ? Le lissage
 * des bords varie un peu d'une machine à l'autre : ce n'est pas un changement.
 */
function matches(a, i, b, x, y, width, height, limit) {
  for (let yy = Math.max(0, y - 1); yy <= Math.min(height - 1, y + 1); yy++) {
    for (let xx = Math.max(0, x - 1); xx <= Math.min(width - 1, x + 1); xx++) {
      const j = (yy * width + xx) * 4;
      if (Math.abs(a[i] - b[j]) <= limit && Math.abs(a[i + 1] - b[j + 1]) <= limit && Math.abs(a[i + 2] - b[j + 2]) <= limit) return true;
    }
  }
  return false;
}

/** Le pixel fait-il partie d'un aplat ? Une teinte se juge là, pas sur les bords. */
function flat(a, i, x, width) {
  const same = (j) => Math.abs(a[i] - a[j]) <= WEAK && Math.abs(a[i + 1] - a[j + 1]) <= WEAK && Math.abs(a[i + 2] - a[j + 2]) <= WEAK;
  return (x === 0 || same(i - 4)) && (x === width - 1 || same(i + 4));
}

const inside = (x, y, r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/**
 * Compare une capture à sa référence.
 *
 * `ignore` : zones à ne pas regarder, en pixels de la référence.
 * Renvoie `{ same, reason, zones }` : `reason` vaut "size" si les images n'ont
 * pas la même taille ; `zones` entoure ce qui a changé, de haut en bas.
 */
export function compareImages(reference, capture, ignore = []) {
  const { width, height } = reference;
  if (width !== capture.width || height !== capture.height) return { same: false, reason: "size", zones: [] };
  const [a, b] = [reference.data, capture.data];
  const cols = Math.ceil(width / TILE);
  const rows = Math.ceil(height / TILE);
  const changed = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const [x0, y0] = [col * TILE, row * TILE];
      const [x1, y1] = [Math.min(width, x0 + TILE), Math.min(height, y0 + TILE)];
      const near = ignore.filter((r) => r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0);
      let seen = 0;
      let strong = 0;
      let weak = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (near.some((r) => inside(x, y, r))) continue;
          seen++;
          const i = (y * width + x) * 4;
          const gap = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
          if (gap <= WEAK) continue;
          const lost = (limit) => !matches(a, i, b, x, y, width, height, limit) || !matches(b, i, a, x, y, width, height, limit);
          if (flat(a, i, x, width) && flat(b, i, x, width) && lost(WEAK)) weak++;
          if (gap > STRONG && lost(STRONG)) strong++;
        }
      }
      // Une case du bord, ou presque toute ignorée, compte moins de pixels.
      if (strong >= STRONG_COUNT || (weak >= STRONG_COUNT && weak >= seen * WEAK_SHARE)) changed[row * cols + col] = 1;
    }
  }
  const zones = group(changed, cols, rows).map((r) => ({
    x: r.x * TILE,
    y: r.y * TILE,
    w: Math.min(width, (r.x + r.w) * TILE) - r.x * TILE,
    h: Math.min(height, (r.y + r.h) * TILE) - r.y * TILE,
  }));
  return { same: zones.length === 0, reason: null, zones };
}

/** Rectangles autour des cases voisines ; ceux qui se touchent sont réunis. */
function group(changed, cols, rows) {
  const todo = changed.slice();
  const out = [];
  for (let start = 0; start < todo.length; start++) {
    if (!todo[start]) continue;
    todo[start] = 0;
    let [x0, y0, x1, y1] = [cols, rows, 0, 0];
    const stack = [start];
    while (stack.length) {
      const at = stack.pop();
      const [cx, cy] = [at % cols, Math.floor(at / cols)];
      [x0, y0, x1, y1] = [Math.min(x0, cx), Math.min(y0, cy), Math.max(x1, cx + 1), Math.max(y1, cy + 1)];
      // Une case d'écart reste la même zone : les mots d'une même ligne.
      for (let y = Math.max(0, cy - 1); y <= Math.min(rows - 1, cy + 1); y++) {
        for (let x = Math.max(0, cx - 2); x <= Math.min(cols - 1, cx + 2); x++) {
          const next = y * cols + x;
          if (todo[next]) {
            todo[next] = 0;
            stack.push(next);
          }
        }
      }
    }
    out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < out.length && !merged; i++) {
      for (let j = i + 1; j < out.length && !merged; j++) {
        const [p, q] = [out[i], out[j]];
        if (p.x >= q.x + q.w || q.x >= p.x + p.w || p.y >= q.y + q.h || q.y >= p.y + p.h) continue;
        const [x, y] = [Math.min(p.x, q.x), Math.min(p.y, q.y)];
        out[i] = { x, y, w: Math.max(p.x + p.w, q.x + q.w) - x, h: Math.max(p.y + p.h, q.y + q.h) - y };
        out.splice(j, 1);
        merged = true;
      }
    }
  }
  return out.sort((p, q) => p.y - q.y || p.x - q.x);
}
