import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Le design de référence, lu tel quel : la démo est comparée à lui.
export const DESIGN_PATH = join(__dirname, '..', '..', '..', 'examples', 'shopyline.wordmobile.json');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Node = { id: string; type: string; children?: Node[]; [key: string]: any };

export const design = JSON.parse(readFileSync(DESIGN_PATH, 'utf8'));

export function screen(id: string): Node {
  const found = design.screens.find((s: { id: string }) => s.id === id);
  if (!found) throw new Error(`écran ${id} absent du design`);
  return found.root;
}

export function walk(node: Node, visit: (n: Node) => void) {
  visit(node);
  node.children?.forEach((child) => walk(child, visit));
}
