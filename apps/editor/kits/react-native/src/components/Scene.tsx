import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import type { Entering } from './motion';

type Vec3 = [number, number, number];
export type SceneObject = {
  shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus';
  /** Largeur, hauteur, profondeur. */
  size: Vec3;
  /** Centre du volume, y vers le haut. */
  position?: Vec3;
  /** Degrés autour de x, puis y, puis z. */
  rotation?: Vec3;
  color: string;
};
type Props = {
  objects: SceneObject[];
  alt: string;
  /** Angle de vue, en degrés. */
  camera?: { yaw: number; pitch: number };
  /** Tourne lentement sur elle-même. */
  spin?: boolean;
  testID?: string;
  entering?: Entering;
  style?: StyleProp<ViewStyle>;
};

const SEGMENTS = 40;
const RAD = Math.PI / 180;
const FOV = 32 * RAD;
const TURN_MS = 14000;

/** Une scène 3D en WebGL : quelques volumes simples et une lumière. */
export function Scene({ objects, alt, camera = { yaw: 30, pitch: 22 }, spin = false, testID, entering, style }: Props) {
  const still = useReducedMotion();
  const gl = useRef<ExpoWebGLRenderingContext | null>(null);
  const stop = useRef<() => void>(() => undefined);
  const { yaw, pitch } = camera;
  const turning = spin && !still;
  const start = useCallback(() => {
    stop.current();
    if (gl.current) stop.current = play(gl.current, objects, yaw, pitch, turning);
  }, [objects, yaw, pitch, turning]);
  useEffect(() => {
    start();
    return () => stop.current();
  }, [start]);
  return (
    <Animated.View testID={testID} entering={entering} accessible accessibilityRole="image" accessibilityLabel={alt} style={[styles.box, style]}>
      <GLView
        style={styles.view}
        onContextCreate={(context) => {
          gl.current = context;
          start();
        }}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({ box: { height: 220 }, view: { flex: 1 } });

/* ---------- Volumes ---------- */

type Mesh = { points: Vec3[]; normals: Vec3[] };

function add(m: Mesh, ...vertices: [Vec3, Vec3][]) {
  for (const [p, n] of vertices) {
    m.points.push(p);
    m.normals.push(n);
  }
}

function grid(m: Mesh, nu: number, nv: number, at: (u: number, v: number) => [Vec3, Vec3]) {
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const [a, b, c, d] = [at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)];
      add(m, a, b, c, a, c, d);
    }
}

function disc(m: Mesh, rx: number, rz: number, y: number, up: 1 | -1) {
  const n: Vec3 = [0, up, 0];
  const at = (i: number): Vec3 => [rx * Math.cos((i / SEGMENTS) * 2 * Math.PI), y, rz * Math.sin((i / SEGMENTS) * 2 * Math.PI)];
  for (let i = 0; i < SEGMENTS; i++) add(m, [[0, y, 0], n], [at(i), n], [at(i + 1), n]);
}

function build({ shape, size: [w, h, d] }: SceneObject): Mesh {
  const m: Mesh = { points: [], normals: [] };
  const [a, b, c] = [w / 2, h / 2, d / 2];
  const circle = (u: number) => [Math.cos(u * 2 * Math.PI), Math.sin(u * 2 * Math.PI)];
  if (shape === 'box') {
    const half = [a, b, c];
    for (const axis of [0, 1, 2])
      for (const sign of [1, -1]) {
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
        add(m, corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, -1), corner(1, 1), corner(-1, 1));
      }
  } else if (shape === 'sphere') {
    grid(m, SEGMENTS, SEGMENTS / 2, (u, v) => {
      const [x, z] = circle(u);
      const t = (v - 0.5) * Math.PI;
      const s: Vec3 = [Math.cos(t) * x, Math.sin(t), Math.cos(t) * z];
      return [[s[0] * a, s[1] * b, s[2] * c], [s[0] / a, s[1] / b, s[2] / c]];
    });
  } else if (shape === 'torus') {
    const tube = Math.min(b, a / 2);
    const ring = a - tube;
    grid(m, SEGMENTS, SEGMENTS / 2, (u, v) => {
      const [x, z] = circle(u);
      const [p, q] = circle(v);
      const r = ring + tube * p;
      return [[r * x, b * q, (r * z * d) / w], [p * x, q, p * z]];
    });
  } else {
    const cone = shape === 'cone';
    grid(m, SEGMENTS, cone ? 8 : 1, (u, v) => {
      const [x, z] = circle(u);
      const r = cone ? 1 - v : 1;
      return [[x * a * r, (v * 2 - 1) * b, z * c * r], [x / a, cone ? 1 / h : 0, z / c]];
    });
    disc(m, a, c, -b, -1);
    if (!cone) disc(m, a, c, b, 1);
  }
  return m;
}

function rotate([x, y, z]: Vec3, [rx, ry, rz]: Vec3): Vec3 {
  const [cx, sx, cy, sy, cz, sz] = [rx, ry, rz].flatMap((deg) => [Math.cos(deg * RAD), Math.sin(deg * RAD)]);
  [y, z] = [y * cx - z * sx, y * sx + z * cx];
  [x, z] = [x * cy + z * sy, -x * sy + z * cy];
  [x, y] = [x * cz - y * sz, x * sz + y * cz];
  return [x, y, z];
}

function rgb(hex: string): Vec3 {
  const h = hex.slice(1);
  const full = h.length === 3 ? [...h].map((d) => d + d).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Vec3;
}

/** Sommets de toute la scène, centrés : position, normale et couleur à la suite. */
function buildWorld(objects: SceneObject[]) {
  const points: Vec3[] = [];
  const rest: [Vec3, Vec3][] = [];
  for (const o of objects) {
    const mesh = build(o);
    const [turn, at, color] = [o.rotation ?? ([0, 0, 0] as Vec3), o.position ?? [0, 0, 0], rgb(o.color)];
    mesh.points.forEach((p, i) => {
      const [x, y, z] = rotate(p, turn);
      points.push([x + at[0], y + at[1], z + at[2]]);
      rest.push([rotate(mesh.normals[i], turn), color]);
    });
  }
  const min = [0, 1, 2].map((k) => points.reduce((m, p) => Math.min(m, p[k]), Infinity));
  const max = [0, 1, 2].map((k) => points.reduce((m, p) => Math.max(m, p[k]), -Infinity));
  const centered = points.map((p) => p.map((v, k) => v - (min[k] + max[k]) / 2) as Vec3);
  const radius = centered.reduce((r, p) => Math.max(r, Math.hypot(...p)), 0) || 1;
  return { centered, radius, vertices: new Float32Array(centered.flatMap((p, i) => [...p, ...rest[i][0], ...rest[i][1]])) };
}

/** Ce que la caméra voit : gauche, droite, bas, haut. Pour un tour complet, un seul cadre. */
function frame(points: Vec3[], distance: number, yaw: number, pitch: number, turning: boolean) {
  const out = [Infinity, -Infinity, Infinity, -Infinity];
  const [cp, sp] = [Math.cos(pitch * RAD), Math.sin(pitch * RAD)];
  for (let turn = 0; turn < (turning ? 360 : 1); turn += 15) {
    const [cy, sy] = [Math.cos((yaw + turn) * RAD), Math.sin((yaw + turn) * RAD)];
    for (const [x, y, z] of points) {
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

/* ---------- Dessin ---------- */

const VERTEX = `
attribute vec3 position; attribute vec3 normal; attribute vec3 color;
uniform vec2 yaw; uniform vec2 pitch; uniform float distance; uniform vec4 lens; uniform vec2 range;
varying vec3 vNormal; varying vec3 vColor;
vec3 turn(vec3 p) {
  float z = p.x * yaw.y + p.z * yaw.x;
  return vec3(p.x * yaw.x - p.z * yaw.y, p.y * pitch.x - z * pitch.y, p.y * pitch.y + z * pitch.x);
}
void main() {
  vec3 p = turn(position);
  float far = distance - p.z;
  vNormal = turn(normal);
  vColor = color;
  gl_Position = vec4(p.xy * lens.xy + lens.zw * far, ((range.y + range.x) * far - 2.0 * range.y * range.x) / (range.y - range.x), far);
}`;
const FRAGMENT = `
precision mediump float;
varying vec3 vNormal; varying vec3 vColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 light = normalize(vec3(-0.45, 0.8, 0.6));
  float shine = pow(max(0.0, dot(n, normalize(light + vec3(0.0, 0.0, 1.0)))), 40.0) * 0.24;
  gl_FragColor = vec4(vColor * (0.46 + 0.1 * n.y + 0.58 * max(0.0, dot(n, light))) + shine, 1.0);
}`;

function play(gl: ExpoWebGLRenderingContext, objects: SceneObject[], yaw: number, pitch: number, turning: boolean): () => void {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  const { centered, radius, vertices } = buildWorld(objects);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  ['position', 'normal', 'color'].forEach((name, i) => {
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 36, i * 12);
  });
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);

  const distance = (radius * 1.04) / Math.sin(FOV / 2);
  const [left, right, bottom, top] = frame(centered, distance, yaw, pitch, turning);
  const set = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1f(set('distance'), distance);
  gl.uniform2f(set('range'), distance - radius * 1.05, distance + radius * 1.05);
  gl.uniform2f(set('pitch'), Math.cos(pitch * RAD), Math.sin(pitch * RAD));
  const yawAt = set('yaw');
  const lensAt = set('lens');
  const draw = (angle: number) => {
    const [width, height] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const focal = 0.92 * Math.min(width / Math.max(1e-6, right - left), height / Math.max(1e-6, top - bottom));
    const [fx, fy] = [(2 * focal) / width, (2 * focal) / height];
    gl.viewport(0, 0, width, height);
    gl.uniform4f(lensAt, fx, fy, (-fx * (left + right)) / 2, (-fy * (bottom + top)) / 2);
    gl.uniform2f(yawAt, Math.cos(angle * RAD), Math.sin(angle * RAD));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 9);
    gl.endFrameEXP();
  };
  let next = 0;
  const step = (now: number) => {
    draw(yaw + (now / TURN_MS) * 360);
    next = requestAnimationFrame(step);
  };
  if (turning) next = requestAnimationFrame(step);
  else draw(yaw);
  return () => {
    cancelAnimationFrame(next);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  };
}
