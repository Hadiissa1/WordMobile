/**
 * Dessins d'exemple à la place d'une photo que le design n'a pas encore.
 * Choisis d'après la description de l'image ; sans mot connu, l'image garde
 * son cadre et sa description.
 */
import type { ReactElement } from "react";

interface Drawing {
  /** Dégradé du fond. */
  sky: [string, string];
  /** `scene` remplit le cadre ; un objet y tient en entier. */
  scene?: true;
  draw: ReactElement;
}

const INK = "#1f2937";
const hills = (far: string, near: string) => (
  <>
    <path d="M-60 66L-20 40 8 58 40 28 74 58 104 38 160 70V100H-60z" fill={far} />
    <path d="M-60 82Q-10 62 40 78T160 74V100H-60z" fill={near} />
  </>
);
const sun = (x: number, y: number) => <circle cx={x} cy={y} r={9} fill="#fff4cf" />;
const windows = (xs: number[], ys: number[], fill = "#ffe7a8") => xs.flatMap((x) => ys.map((y) => <rect key={`${x}-${y}`} x={x} y={y} width={7} height={9} rx={1} fill={fill} />));

const DRAWINGS: [RegExp, Drawing][] = [
  [/\bsac\b/, { sky: ["#f6e7d3", "#e9cfae"], draw: <><path d="M35 42c0-22 30-22 30 0" fill="none" stroke="#8a5a2b" strokeWidth={4} /><path d="M24 40h52l5 42a5 5 0 0 1-5 5H24a5 5 0 0 1-5-5z" fill="#d9a566" /><path d="M24 40h52l1.5 12H22.5z" fill="#c48c4a" /><rect x={42} y={58} width={16} height={13} rx={2} fill="#f3d9b1" /></> }],
  [/basket|sneaker|chaussure/, { sky: ["#e4ecf7", "#c3d4ec"], draw: <><path d="M12 60c6 1 14-3 19-12l8-6c5 7 13 12 24 14 14 2 24 4 25 14v4H12z" fill="#fff" /><path d="M12 60c6 1 14-3 19-12l5-4 6 9c-6 9-16 14-30 14z" fill="#e8edf5" /><path d="M10 73h79v5a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" fill="#f97316" /><path d="M40 52l7-5M46 56l7-5M53 59l6-5" stroke="#94a3b8" strokeWidth={2.5} strokeLinecap="round" /></> }],
  [/montre/, { sky: ["#efe9f7", "#d5c8ea"], draw: <><rect x={39} y={8} width={22} height={84} rx={6} fill="#6b3f2a" /><circle cx={50} cy={50} r={25} fill="#d4a94f" /><circle cx={50} cy={50} r={21} fill="#fffdf7" /><path d="M50 50V36M50 50l9 6" stroke={INK} strokeWidth={2.8} strokeLinecap="round" /></> }],
  [/pull|t-shirt|chemise/, { sky: ["#fbe3e0", "#f3bdb6"], draw: <><path d="M36 22l-20 14-6 40 12 3 6-24v31h44V55l6 24 12-3-6-40-20-14c-3 8-25 8-28 0z" fill="#c2473a" /><path d="M28 78h44v8H28zM36 22c3 8 25 8 28 0l4 3c-4 11-32 11-36 0z" fill="#a13529" /><path d="M30 58h40M30 64h40" stroke="#f6c7c0" strokeWidth={2.5} strokeDasharray="4 3" /></> }],
  [/veste|manteau/, { sky: ["#e3e9f5", "#bccbe6"], draw: <><path d="M36 18l-18 12-7 46 12 3 5-26v35h44V53l5 26 12-3-7-46-18-12-14 14z" fill="#3b5b92" /><path d="M36 18l14 14v56M64 18L50 32" fill="none" stroke="#e8eefa" strokeWidth={2.5} /></> }],
  [/lampe/, { sky: ["#e2f3ee", "#b9dfd3"], draw: <><path d="M50 84L38 48 60 30" fill="none" stroke="#1f3b36" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" /><path d="M52 20l24 18-8 10-26-16z" fill="#f2b632" /><ellipse cx={50} cy={86} rx={20} ry={5} fill="#1f3b36" /></> }],
  [/coussin/, { sky: ["#f3eee6", "#ddd0bd"], draw: <><path d="M20 24q30 8 60 0 6 26 0 52-30-8-60 0-6-26 0-52z" fill="#a9b58f" /><path d="M36 28v43M50 29v42M64 28v43" stroke="#dfe5cf" strokeWidth={3} /></> }],
  [/gourde|bouteille/, { sky: ["#dff1f8", "#b2dcec"], draw: <><rect x={35} y={28} width={30} height={60} rx={9} fill="#1f86ad" /><rect x={40} y={14} width={20} height={13} rx={4} fill="#0f4c63" /><rect x={41} y={38} width={5} height={38} rx={2.5} fill="#8fd0e8" /></> }],
  [/tapis/, { sky: ["#e9f5e1", "#c7e3b4"], draw: <><rect x={16} y={42} width={68} height={24} rx={12} fill="#5b9a3c" /><circle cx={28} cy={54} r={12} fill="#7dbb5c" /><circle cx={28} cy={54} r={6} fill="#5b9a3c" /><path d="M54 42v24M68 42v24" stroke="#2f5d1c" strokeWidth={3.5} /></> }],
  [/pizza|four a bois/, { sky: ["#ffe6cc", "#ffc58f"], draw: <><circle cx={50} cy={50} r={38} fill="#d98a3d" /><circle cx={50} cy={50} r={32} fill="#f7c948" />{[[38, 36], [62, 38], [50, 54], [34, 60], [66, 62]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={6} fill="#c8321f" />)}<path d="M46 40l4-5M58 50l5 2M42 66l5-1" stroke="#3c7a2c" strokeWidth={3} strokeLinecap="round" /></> }],
  [/maki|sushi|ramen/, { sky: ["#e6f0ee", "#bcd8d3"], draw: <><ellipse cx={50} cy={72} rx={40} ry={7} fill="#1f3b36" />{[28, 50, 72].map((x, i) => <g key={x}><rect x={x - 10} y={46} width={20} height={24} rx={4} fill="#22352f" /><ellipse cx={x} cy={46} rx={10} ry={7} fill="#fff" /><circle cx={x} cy={46} r={4} fill={["#f97352", "#7fb546", "#f2b632"][i]} /></g>)}<path d="M20 26l62 6M20 31l62 5" stroke="#8a5a2b" strokeWidth={2.5} strokeLinecap="round" /></> }],
  [/\bpain\b/, { sky: ["#fbeedb", "#efd0a2"], draw: <><path d="M14 58c0-20 18-26 36-26s36 6 36 26c0 14-10 16-36 16S14 72 14 58z" fill="#c67f35" /><path d="M32 42l6 14M47 39l5 15M62 40l5 15" stroke="#f5d9ae" strokeWidth={5} strokeLinecap="round" /></> }],
  [/gateau|dessert/, { sky: ["#fde7ef", "#f7bfd2"], draw: <><path d="M20 52h60v28H20z" fill="#f4d3a4" /><path d="M20 44a6 6 0 0 1 6-6h48a6 6 0 0 1 6 6v14c-5 6-10 6-15 0-5 6-10 6-15 0-5 6-10 6-15 0-5 6-10 6-15 0z" fill="#e6608a" /><path d="M50 38V24" stroke="#fff" strokeWidth={4} /><circle cx={50} cy={19} r={4} fill="#f2b632" /></> }],
  [/restaurant|comptoir|cote jardin|\bplat\b|burger|salade/, { sky: ["#eaf4df", "#c4dfa9"], draw: <><circle cx={50} cy={50} r={38} fill="#fff" /><circle cx={50} cy={50} r={29} fill="#eef1ec" /><path d="M30 52c0-14 12-20 22-18 12 2 20 10 18 20-2 12-14 16-24 14-10-1-16-6-16-16z" fill="#6aa84f" /><circle cx={42} cy={46} r={6} fill="#d8412f" /><circle cx={58} cy={56} r={6} fill="#d8412f" /><path d="M50 40l10 4M40 60l10 2" stroke="#f2b632" strokeWidth={5} strokeLinecap="round" /></> }],
  [/marche/, { sky: ["#fff0d6", "#ffd596"], scene: true, draw: <><path d="M10 34h80v10H10z" fill="#fff" />{[10, 30, 50, 70].map((x) => <path key={x} d={`M${x} 30h10v14a5 5 0 0 1-10 0z`} fill="#d8412f" />)}<path d="M14 46v40M86 46v40" stroke="#8a5a2b" strokeWidth={3} /><rect x={10} y={64} width={80} height={22} fill="#a9713b" />{[20, 32, 44, 56, 68, 80].map((x, i) => <circle key={x} cx={x} cy={61} r={6} fill={["#d8412f", "#f2b632", "#6aa84f"][i % 3]} />)}</> }],
  [/\bcarte\b|\bplan\b/, { sky: ["#eef3ea", "#dfe8d8"], scene: true, draw: <><path d="M-40 70Q20 50 40 74T140 60V100H-40z" fill="#b9dcef" /><path d="M-40 30L140 44M20-10L36 110M78-10L66 110" stroke="#fff" strokeWidth={6} /><path d="M28 40l42 4-4 26" fill="none" stroke="#6245e7" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" /><path d="M66 74c-8-10-10-13-10-18a10 10 0 0 1 20 0c0 5-2 8-10 18z" fill="#d8412f" /><circle cx={66} cy={56} r={3.5} fill="#fff" /></> }],
  [/appartement|loft|residence|quais/, { sky: ["#dbeafb", "#a9c9ee"], scene: true, draw: <><rect x={-60} y={52} width={50} height={60} fill="#93a9c4" /><rect x={104} y={46} width={60} height={60} fill="#93a9c4" /><rect x={16} y={18} width={42} height={84} fill="#f3efe8" /><rect x={58} y={34} width={30} height={70} fill="#c9724a" />{windows([23, 35, 46], [26, 42, 58, 74], "#7ea6cf")}{windows([64, 76], [42, 58, 74])}<path d="M-60 92h220v10H-60z" fill="#5f8f56" /></> }],
  [/chalet/, { sky: ["#dfeaf6", "#a8c4e2"], scene: true, draw: <>{hills("#8fa9c6", "#eef4fa")}<path d="M28 56l24-20 24 20v30H28z" fill="#8a5a2b" /><path d="M22 58l30-26 30 26" fill="none" stroke="#fff" strokeWidth={6} strokeLinejoin="round" />{windows([38, 58], [60])}<path d="M10 86l8-26 8 26zM80 86l8-30 8 30z" fill="#2f6b4f" /></> }],
  [/maison|villa/, { sky: ["#dff0fb", "#b2daf2"], scene: true, draw: <><path d="M-60 78q110-14 220 0v24H-60z" fill="#7dbb5c" /><rect x={28} y={46} width={46} height={38} fill="#fbf4ea" /><path d="M20 48l31-24 31 24z" fill="#c9553a" /><rect x={46} y={62} width={11} height={22} fill="#7a4a26" />{windows([33, 62], [56], "#7ea6cf")}<circle cx={94} cy={60} r={13} fill="#4f9150" /><path d="M94 62v24" stroke="#7a4a26" strokeWidth={4} /></> }],
  [/village/, { sky: ["#ffe9d6", "#ffc9a3"], scene: true, draw: <>{hills("#c99a86", "#8fb56e")}{[[14, 66], [36, 60], [60, 64], [80, 68]].map(([x, y], i) => <g key={x}><rect x={x} y={y} width={16} height={20} fill={i % 2 ? "#fff6ea" : "#f3dcc0"} /><path d={`M${x - 3} ${y}l11-10 11 10z`} fill="#c9553a" /></g>)}</> }],
  [/sejour|salon|logement/, { sky: ["#f5ece1", "#e6d3bd"], scene: true, draw: <><path d="M-60 80h220v30H-60z" fill="#c79a6b" /><rect x={54} y={16} width={32} height={34} fill="#bfe0f3" stroke="#fff" strokeWidth={3} /><path d="M70 16v34M54 33h32" stroke="#fff" strokeWidth={2} /><rect x={12} y={48} width={56} height={22} rx={7} fill="#4f7f86" /><rect x={8} y={60} width={64} height={18} rx={6} fill="#5f969e" /><path d="M86 82V62" stroke="#7a4a26" strokeWidth={3} /><path d="M86 64c-12-4-10-16-8-18 4 4 8 8 8 18zm0 0c10-4 10-14 8-18-4 4-8 8-8 18z" fill="#4f9150" /></> }],
  [/phare/, { sky: ["#ffe3cf", "#f7ad9c"], scene: true, draw: <>{sun(22, 30)}<path d="M-60 72h220v30H-60z" fill="#3f7fa6" /><path d="M46 78l4-46h12l4 46z" fill="#fff" /><path d="M48.7 48h14.6l1 11H47.7z" fill="#d8412f" /><rect x={48} y={23} width={16} height={10} fill="#f2b632" /><path d="M46 24l10-9 10 9z" fill="#d8412f" /><path d="M30 86q26-18 56 0z" fill="#5d5148" /></> }],
  [/plage|\bport\b|maree|large|ete\b/, { sky: ["#cdeefb", "#8fd3ee"], scene: true, draw: <>{sun(76, 22)}<path d="M-60 46h220v30H-60z" fill="#2f9ac4" /><path d="M-60 56q14-5 28 0t28 0 28 0 28 0 28 0 28 0 28 0" fill="none" stroke="#bfe8f7" strokeWidth={2} /><path d="M-60 74q110-14 220 2v30H-60z" fill="#f4dcab" /><path d="M36 50h26l-5 8H41zM49 48V26l14 20z" fill="#fff" /></> }],
  [/\blac\b|riviere|voyage/, { sky: ["#ffe2c7", "#f9b9a3"], scene: true, draw: <>{sun(66, 30)}<path d="M-60 60L-22 30 8 54 38 22 70 54 104 32 160 62z" fill="#6f7fa8" /><path d="M38 22l10 10-6 3-4-3-6 4-4-4z" fill="#fff" /><path d="M-60 58h220v44H-60z" fill="#5a93b8" /><path d="M20 70h34M50 78h40M8 86h30" stroke="#cfe6f2" strokeWidth={2.5} strokeLinecap="round" /></> }],
  [/foret|jardin/, { sky: ["#e3f3dc", "#a9d49a"], scene: true, draw: <><path d="M-60 82q110-12 220 0v20H-60z" fill="#5f9a4c" />{[[-30, 34], [-8, 26], [18, 30], [42, 18], [66, 28], [90, 22], [116, 32]].map(([x, y], i) => <path key={x} d={`M${x} 86L${x + 13} ${y}l13 ${86 - y}z`} fill={i % 2 ? "#2f6b4f" : "#3f8560"} />)}</> }],
  [/colline|randonnee/, { sky: ["#dff0fb", "#b8dcf0"], scene: true, draw: <>{sun(24, 24)}{hills("#8fb0a3", "#6aa84f")}<path d="M44 100q-6-12 8-18t4-12" fill="none" stroke="#f0ddb4" strokeWidth={4} strokeLinecap="round" /></> }],
  [/\bchat\b/, { sky: ["#fdeedd", "#f8cfa2"], draw: <><path d="M26 44L24 18l18 12h16l18-12-2 26q8 40-24 42-32-2-24-42z" fill="#e08a3c" /><circle cx={40} cy={50} r={4} fill={INK} /><circle cx={60} cy={50} r={4} fill={INK} /><path d="M46 60h8l-4 4zM50 64q-4 6-9 3M50 64q4 6 9 3" fill="#b4532a" stroke="#b4532a" strokeWidth={2} strokeLinecap="round" /></> }],
  [/velo/, { sky: ["#e6eefb", "#bfd2f2"], draw: <><circle cx={26} cy={62} r={17} fill="none" stroke={INK} strokeWidth={4} /><circle cx={74} cy={62} r={17} fill="none" stroke={INK} strokeWidth={4} /><path d="M26 62l14-26h24L50 62H26zM40 36l10 26M74 62L62 28h9M34 34h12" fill="none" stroke="#d8412f" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" /></> }],
  [/concert|minuit/, { sky: ["#3b2a78", "#120b2e"], scene: true, draw: <><path d="M20 0L-14 100H26zM80 0L74 100h40zM50 0L30 100h40z" fill="#b18cff" opacity={0.35} /><path d="M-60 88q8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0 8-12 16 0 8-10 16 0v20H-60z" fill="#080414" /><circle cx={50} cy={34} r={11} fill="#ffd9f0" opacity={0.8} /></> }],
  [/pochette/, { sky: ["#f7b7d2", "#7a5cff"], scene: true, draw: <><circle cx={50} cy={50} r={30} fill="#ffe08a" /><path d="M-40 62q22-14 45 0t45 0 45 0 45 0v40H-40z" fill="#4326c9" opacity={0.75} /></> }],
  [/haut du corps|cardio|pompes|squats/, { sky: ["#e4f2d3", "#b5d98b"], draw: <><path d="M26 50h48" stroke={INK} strokeWidth={6} /><rect x={14} y={30} width={12} height={40} rx={4} fill="#20633e" /><rect x={74} y={30} width={12} height={40} rx={4} fill="#20633e" /><rect x={5} y={38} width={8} height={24} rx={3} fill="#3f8f5f" /><rect x={87} y={38} width={8} height={24} rx={3} fill="#3f8f5f" /></> }],
  [/etirement|yoga/, { sky: ["#fbe6ef", "#e6b8d2"], draw: <><circle cx={50} cy={22} r={9} fill="#8a4b2f" /><path d="M50 34v26M50 40L28 54M50 40l22 14" stroke="#6245e7" strokeWidth={8} strokeLinecap="round" /><path d="M50 62L24 74h30M50 62l26 12H46" fill="none" stroke="#2b2450" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" /></> }],
  [/cours|lecon/, { sky: ["#ffeec9", "#ffd07a"], draw: <><path d="M50 30C40 22 26 22 14 26v48c12-4 26-4 36 4 10-8 24-8 36-4V26c-12-4-26-4-36 4z" fill="#fff" /><path d="M50 30v48" stroke="#d9b36a" strokeWidth={3} /><path d="M22 38c8-2 14-1 20 2M22 48c8-2 14-1 20 2M78 38c-8-2-14-1-20 2M78 48c-8-2-14-1-20 2" fill="none" stroke="#6245e7" strokeWidth={3} strokeLinecap="round" /></> }],
];

/** Le dessin qui correspond à la description, sinon rien. */
export function drawingFor(alt: string): Drawing | null {
  const words = alt.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return DRAWINGS.find(([known]) => known.test(words))?.[1] ?? null;
}

export function PhotoDrawing({ drawing, alt }: { drawing: Drawing; alt: string }) {
  return (
    <svg className="wm-photo" role="img" aria-label={alt} style={{ background: `linear-gradient(150deg, ${drawing.sky[0]}, ${drawing.sky[1]})` }} viewBox={drawing.scene ? "0 0 100 100" : "-8 -8 116 116"} preserveAspectRatio={drawing.scene ? "xMidYMid slice" : "xMidYMid meet"}>
      <title>{alt}</title>
      {drawing.draw}
    </svg>
  );
}
