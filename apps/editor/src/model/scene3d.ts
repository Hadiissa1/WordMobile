/**
 * Petit moteur 3D de l'aperçu : quelques volumes simples, une lumière, un
 * tampon de profondeur. Tout se calcule en JavaScript, sans WebGL : l'aperçu
 * marche partout, autant de fois que l'on veut (historique, téléphone), et
 * deux volumes qui se croisent se cachent bien l'un l'autre.
 */
import type { SceneObject } from "@wordmobile/schema";

export type Vec3 = [number, number, number];

export interface Camera {
  yaw: number;
  pitch: number;
}
export const DEFAULT_CAMERA: Camera = { yaw: 30, pitch: 22 };

interface Mesh {
  /** Triangles : 3 sommets à la suite, 3 nombres par sommet. */
  positions: number[];
  normals: number[];
}

const SEGMENTS = 40;
const RAD = Math.PI / 180;

function push(m: Mesh, ...vertices: [Vec3, Vec3][]) {
  for (const [p, n] of vertices) {
    m.positions.push(...p);
    m.normals.push(...n);
  }
}

/** Surface décrite par une grille (u, v) de points avec leur normale. */
function grid(m: Mesh, nu: number, nv: number, at: (u: number, v: number) => [Vec3, Vec3]) {
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const [a, b, c, d] = [at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)];
      push(m, a, b, c, a, c, d);
    }
}

function disc(m: Mesh, rx: number, rz: number, y: number, up: 1 | -1) {
  const n: Vec3 = [0, up, 0];
  const at = (i: number): Vec3 => [rx * Math.cos((i / SEGMENTS) * 2 * Math.PI), y, rz * Math.sin((i / SEGMENTS) * 2 * Math.PI)];
  for (let i = 0; i < SEGMENTS; i++) push(m, [[0, y, 0], n], [at(i), n], [at(i + 1), n]);
}

function build(shape: SceneObject["shape"], [w, h, d]: readonly number[]): Mesh {
  const m: Mesh = { positions: [], normals: [] };
  const [a, b, c] = [w / 2, h / 2, d / 2];
  switch (shape) {
    case "box":
      for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]] as const) {
        const half = [a, b, c];
        const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
        const n: Vec3 = [0, 0, 0];
        n[axis] = sign;
        const corner = (su: number, sv: number): [Vec3, Vec3] => {
          const p: Vec3 = [0, 0, 0];
          p[axis] = sign * half[axis];
          p[u] = su * half[u];
          p[v] = sv * half[v];
          return [p, n];
        };
        push(m, corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, -1), corner(1, 1), corner(-1, 1));
      }
      break;
    case "sphere":
      grid(m, SEGMENTS, SEGMENTS / 2, (u, v) => {
        const [t, p] = [u * 2 * Math.PI, (v - 0.5) * Math.PI];
        const s: Vec3 = [Math.cos(p) * Math.cos(t), Math.sin(p), Math.cos(p) * Math.sin(t)];
        return [[s[0] * a, s[1] * b, s[2] * c], [s[0] / a, s[1] / b, s[2] / c]];
      });
      break;
    case "cylinder":
      grid(m, SEGMENTS, 1, (u, v) => {
        const [x, z] = [Math.cos(u * 2 * Math.PI), Math.sin(u * 2 * Math.PI)];
        return [[x * a, (v * 2 - 1) * b, z * c], [x / a, 0, z / c]];
      });
      disc(m, a, c, b, 1);
      disc(m, a, c, -b, -1);
      break;
    case "cone":
      grid(m, SEGMENTS, 8, (u, v) => {
        const [x, z] = [Math.cos(u * 2 * Math.PI), Math.sin(u * 2 * Math.PI)];
        return [[x * a * (1 - v), (v * 2 - 1) * b, z * c * (1 - v)], [x / a, 1 / h, z / c]];
      });
      disc(m, a, c, -b, -1);
      break;
    case "torus": {
      // Couché : l'anneau est dans le plan du sol, la hauteur est l'épaisseur.
      const tube = Math.min(b, a / 2);
      const ring = a - tube;
      grid(m, SEGMENTS, SEGMENTS / 2, (u, v) => {
        const [t, p] = [u * 2 * Math.PI, v * 2 * Math.PI];
        const r = ring + tube * Math.cos(p);
        return [[r * Math.cos(t), b * Math.sin(p), (r * Math.sin(t) * d) / w], [Math.cos(p) * Math.cos(t), Math.sin(p), Math.cos(p) * Math.sin(t)]];
      });
    }
  }
  return m;
}

/** Rotation en degrés, autour de x, puis de y, puis de z. */
function rotate([x, y, z]: Vec3, r: readonly number[]): Vec3 {
  const [cx, sx, cy, sy, cz, sz] = r.flatMap((deg) => [Math.cos(deg * RAD), Math.sin(deg * RAD)]);
  [y, z] = [y * cx - z * sx, y * sx + z * cx];
  [x, z] = [x * cy + z * sy, -x * sy + z * cy];
  [x, y] = [x * cz - y * sz, x * sz + y * cz];
  return [x, y, z];
}

function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export interface World {
  meshes: { positions: Float64Array; normals: Float64Array; color: Vec3 }[];
  center: Vec3;
  radius: number;
}

function rgb(hex: string): Vec3 {
  const h = hex.slice(1);
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Vec3;
}

/** Prépare les volumes (couleurs déjà résolues) ; à refaire seulement quand la scène change. */
export function buildWorld(objects: readonly { object: SceneObject; color: string }[]): World {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const meshes = objects.map(({ object: o, color }) => {
    const m = build(o.shape, o.size);
    const r = o.rotation ?? [0, 0, 0];
    const at = o.position ?? [0, 0, 0];
    const positions = new Float64Array(m.positions.length);
    const normals = new Float64Array(m.normals.length);
    for (let i = 0; i < positions.length; i += 3) {
      const p = rotate([m.positions[i], m.positions[i + 1], m.positions[i + 2]], r);
      const n = normalize(rotate([m.normals[i], m.normals[i + 1], m.normals[i + 2]], r));
      for (let k = 0; k < 3; k++) {
        const v = p[k] + at[k];
        positions[i + k] = v;
        normals[i + k] = n[k];
        min[k] = Math.min(min[k], v);
        max[k] = Math.max(max[k], v);
      }
    }
    return { positions, normals, color: rgb(color) };
  });
  const center = [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as Vec3;
  let radius = 0;
  for (const { positions: p } of meshes) for (let i = 0; i < p.length; i += 3) radius = Math.max(radius, Math.hypot(p[i] - center[0], p[i + 1] - center[1], p[i + 2] - center[2]));
  return { meshes, center, radius: radius || 1 };
}

const FOV = 32 * RAD;
/** Lumière principale, fixe par rapport à la caméra : la scène reste lisible sous tous les angles. */
const LIGHT = normalize([-0.45, 0.8, 0.6]);
const HALF = normalize([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);

const distanceOf = (world: World) => (world.radius * 1.04) / Math.sin(FOV / 2);

/** Ce que la caméra voit des volumes, avant mise à l'échelle : gauche, droite, bas, haut. */
export type Framing = [number, number, number, number];

/**
 * Cadre au plus près des volumes. Pour une scène qui tourne, un seul cadre
 * vaut pour tout le tour : l'image ne grossit et ne rétrécit pas.
 */
export function frameWorld(world: World, camera: Camera, spin = false): Framing {
  const out: Framing = [Infinity, -Infinity, Infinity, -Infinity];
  const distance = distanceOf(world);
  const [cp, sp] = [Math.cos(camera.pitch * RAD), Math.sin(camera.pitch * RAD)];
  for (let turn = 0; turn < (spin ? 360 : 1); turn += 15) {
    const [cy, sy] = [Math.cos((camera.yaw + turn) * RAD), Math.sin((camera.yaw + turn) * RAD)];
    for (const { positions: p } of world.meshes)
      for (let i = 0; i < p.length; i += 3) {
        const [x, y, z] = [p[i] - world.center[0], p[i + 1] - world.center[1], p[i + 2] - world.center[2]];
        const z1 = x * sy + z * cy;
        const far = distance - (y * sp + z1 * cp);
        const [u, v] = [(x * cy - z * sy) / far, (y * cp - z1 * sp) / far];
        out[0] = Math.min(out[0], u);
        out[1] = Math.max(out[1], u);
        out[2] = Math.min(out[2], v);
        out[3] = Math.max(out[3], v);
      }
  }
  return out;
}

/** Part de l'image laissée aux volumes ; le reste est une petite marge. */
const FILL = 0.92;

/** Dessine la scène : pixels RGBA, fond transparent. */
export function renderWorld(world: World, camera: Camera, width: number, height: number, [left, right, bottom, top] = frameWorld(world, camera)): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(width * height * 4);
  const depth = new Float32Array(width * height).fill(Infinity);
  const distance = distanceOf(world);
  const focal = FILL * Math.min(width / Math.max(1e-6, right - left), height / Math.max(1e-6, top - bottom));
  const [midX, midY] = [width / 2 - (focal * (left + right)) / 2, height / 2 + (focal * (bottom + top)) / 2];
  const [cy, sy, cp, sp] = [Math.cos(camera.yaw * RAD), Math.sin(camera.yaw * RAD), Math.cos(camera.pitch * RAD), Math.sin(camera.pitch * RAD)];
  // Repère de la caméra : x à droite, y en haut, z vers l'œil.
  const turn = (x: number, y: number, z: number, to: Float64Array, i: number) => {
    const z1 = x * sy + z * cy;
    to[i] = x * cy - z * sy;
    to[i + 1] = y * cp - z1 * sp;
    to[i + 2] = y * sp + z1 * cp;
  };
  const p = new Float64Array(9);
  const n = new Float64Array(9);
  const s = new Float64Array(9);
  for (const mesh of world.meshes) {
    const [r, g, b] = mesh.color;
    for (let t = 0; t < mesh.positions.length; t += 9) {
      for (let i = 0; i < 9; i += 3) {
        turn(mesh.positions[t + i] - world.center[0], mesh.positions[t + i + 1] - world.center[1], mesh.positions[t + i + 2] - world.center[2], p, i);
        turn(mesh.normals[t + i], mesh.normals[t + i + 1], mesh.normals[t + i + 2], n, i);
        const z = distance - p[i + 2];
        s[i] = midX + (p[i] * focal) / z;
        s[i + 1] = midY - (p[i + 1] * focal) / z;
        s[i + 2] = z;
      }
      const area = (s[3] - s[0]) * (s[7] - s[1]) - (s[6] - s[0]) * (s[4] - s[1]);
      if (Math.abs(area) < 1e-9) continue;
      const x0 = Math.max(0, Math.floor(Math.min(s[0], s[3], s[6])));
      const x1 = Math.min(width - 1, Math.ceil(Math.max(s[0], s[3], s[6])));
      const y0 = Math.max(0, Math.floor(Math.min(s[1], s[4], s[7])));
      const y1 = Math.min(height - 1, Math.ceil(Math.max(s[1], s[4], s[7])));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          const w1 = ((px - s[0]) * (s[7] - s[1]) - (s[6] - s[0]) * (py - s[1])) / area;
          const w2 = ((s[3] - s[0]) * (py - s[1]) - (px - s[0]) * (s[4] - s[1])) / area;
          const w0 = 1 - w1 - w2;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const z = w0 * s[2] + w1 * s[5] + w2 * s[8];
          const at = y * width + x;
          if (z >= depth[at]) continue;
          depth[at] = z;
          let nx = w0 * n[0] + w1 * n[3] + w2 * n[6];
          let ny = w0 * n[1] + w1 * n[4] + w2 * n[7];
          let nz = w0 * n[2] + w1 * n[5] + w2 * n[8];
          const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          nx /= l;
          ny /= l;
          nz /= l;
          const diffuse = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
          const shine = Math.max(0, nx * HALF[0] + ny * HALF[1] + nz * HALF[2]) ** 40 * 60;
          const light = 0.46 + 0.1 * ny + 0.58 * diffuse;
          out[at * 4] = r * light + shine;
          out[at * 4 + 1] = g * light + shine;
          out[at * 4 + 2] = b * light + shine;
          out[at * 4 + 3] = 255;
        }
    }
  }
  return out;
}
