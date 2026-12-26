/** Une archive zip sans compression : assez pour un projet de quelques dizaines de fichiers. */
import { fileBytes, type CodeFile } from "./common";

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function block(size: number, fields: [at: number, bytes: 2 | 4, value: number][]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  for (const [at, bytes, value] of fields) {
    if (bytes === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
  }
  return out;
}

export function zip(files: Pick<CodeFile, "path" | "content" | "bytes">[], now = new Date()): Uint8Array<ArrayBuffer> {
  const text = new TextEncoder();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const body: Uint8Array<ArrayBuffer>[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let indexSize = 0;
  for (const f of files) {
    const name = text.encode(f.path);
    const data = fileBytes(f);
    // Champs communs aux deux en-têtes ; le bit 11 dit que les noms sont en UTF-8.
    const common = (at: number): [number, 2 | 4, number][] => [[at, 2, 20], [at + 2, 2, 0x800], [at + 6, 2, time], [at + 8, 2, date], [at + 10, 4, crc32(data)], [at + 14, 4, data.length], [at + 18, 4, data.length], [at + 22, 2, name.length]];
    body.push(block(30, [[0, 4, 0x04034b50], ...common(4)]), name, data);
    index.push(block(46, [[0, 4, 0x02014b50], [4, 2, 20], ...common(6), [42, 4, offset]]), name);
    offset += 30 + name.length + data.length;
    indexSize += 46 + name.length;
  }
  const end = block(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, indexSize], [16, 4, offset]]);
  const out = new Uint8Array(offset + indexSize + end.length);
  let at = 0;
  for (const part of [...body, ...index, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
