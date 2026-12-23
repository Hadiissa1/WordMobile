/**
 * Les illustrations des modèles de départ, reprises de la maquette
 * « WordMobile Studio » (design/). Purement décoratives.
 */
import type { ReactElement } from "react";

const INK = "#191B2A";
const WHITE = "#FFFFFF";

function Bars({ c }: { c: string }) {
  return [36, 64, 48, 88, 111].map((h, i) => <rect key={i} x={74 + 35 * i} y={143 - h} width={24} height={h} rx={6} fill={i === 4 ? INK : c} />);
}

function Sheet({ c, label }: { c: string; label: string }) {
  return (
    <>
      <rect x={81} y={27} width={150} height={119} rx={15} fill={c} />
      <rect x={94} y={57} width={124} height={75} rx={8} fill={WHITE} />
      <text x={156} y={106} textAnchor="middle" fontSize={30} fontWeight={700} fill={c}>
        {label}
      </text>
    </>
  );
}

/** Fond clair, couleur forte et dessin de chaque modèle. */
const ART: Record<string, { bg: string; c: string; draw: (c: string) => ReactElement }> = {
  ecommerce: {
    bg: "#FFDEBA", c: "#974229",
    draw: (c) => (
      <>
        <path d="M96 60H212L228 144H80Z" fill={c} stroke={c} strokeWidth={3} strokeLinejoin="round" />
        <path d="M119 80Q118 7 156 27Q190 36 189 80" fill="none" stroke={INK} strokeWidth={8} strokeLinecap="round" />
        <rect x={136} y={95} width={38} height={23} rx={4} fill="#FFE5B2" />
      </>
    ),
  },
  "ai-agent": {
    bg: "#E8DEFF", c: "#6245DE",
    draw: (c) => (
      <>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <rect key={i} x={139} y={19} width={34} height={72} rx={17} fill={i % 2 ? c : "#A38BFF"} transform={`rotate(${i * 60} 156 86)`} />
        ))}
        <circle cx={156} cy={86} r={20} fill={INK} />
        <circle cx={156} cy={86} r={7} fill={WHITE} />
      </>
    ),
  },
  saas: { bg: "#D7E8FF", c: "#2558AB", draw: (c) => <Bars c={c} /> },
  fitness: { bg: "#DFF0BE", c: "#20633E", draw: (c) => <Bars c={c} /> },
  banking: {
    bg: "#C5F1DE", c: "#087361",
    draw: (c) => (
      <>
        <rect x={55} y={29} width={203} height={119} rx={14} fill={c} />
        <rect x={74} y={53} width={31} height={22} rx={5} fill="#C5F1DE" />
        <text x={74} y={123} fontSize={19} fontWeight={500} fill={WHITE}>
          •••• 4821
        </text>
      </>
    ),
  },
  food: {
    bg: "#FFDAE4", c: "#B53753",
    draw: (c) => (
      <>
        {Array.from({ length: 9 }, (_, i) => (
          <circle key={i} cx={156 + Math.round(Math.sin(i * 2) * 38)} cy={86 + Math.round(Math.cos(i * 2) * 34)} r={22} fill={[c, "#08735D", "#ECAA34"][i % 3]} />
        ))}
        <circle cx={156} cy={86} r={23} fill="#FFDD72" />
      </>
    ),
  },
  travel: {
    bg: "#C6EEF6", c: "#166886",
    draw: (c) => (
      <>
        <circle cx={200} cy={54} r={26} fill="#FFAB55" />
        <path d="M36 143L132 39L189 114L222 78L279 143Z" fill={c} />
        <path d="M107 66L132 39L153 67L132 60L120 74Z" fill={WHITE} />
      </>
    ),
  },
  learning: { bg: "#E3DEFE", c: "#5945AD", draw: (c) => <Sheet c={c} label="Aa" /> },
  tasks: {
    bg: "#FFDEBA", c: "#974229",
    draw: (c) => (
      <>
        <rect x={81} y={22} width={150} height={128} rx={15} fill={c} />
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <rect x={98} y={40 + i * 34} width={22} height={22} rx={6} fill={i < 2 ? "#FFE5B2" : WHITE} />
            {i < 2 ? <path d={`M103 ${51 + i * 34}l4 5 8-9`} fill="none" stroke={c} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" /> : null}
            <rect x={132} y={47 + i * 34} width={[78, 60, 70][i]} height={8} rx={4} fill={WHITE} />
          </g>
        ))}
      </>
    ),
  },
  music: {
    bg: "#C6EEF6", c: "#166886",
    draw: (c) => (
      <>
        {Array.from({ length: 21 }, (_, i) => {
          const h = Math.round(12 + Math.abs(Math.sin(i * 1.14)) * 100);
          return <rect key={i} x={54 + 10 * i} y={86 - h / 2} width={6} height={h} rx={3} fill={c} />;
        })}
      </>
    ),
  },
  social: {
    bg: "#FFDAE4", c: "#B53753",
    draw: (c) => (
      <>
        {[0, 1, 2].map((i) => (
          <g key={i} fill={i === 1 ? INK : c}>
            <circle cx={98 + 58 * i} cy={58} r={24} />
            <rect x={70 + 58 * i} y={88} width={56} height={52} rx={18} />
          </g>
        ))}
      </>
    ),
  },
  messaging: {
    bg: "#D7E8FF", c: "#2558AB",
    draw: (c) => (
      <>
        <path d="M76 34h110a14 14 0 0 1 14 14v28a14 14 0 0 1-14 14H104l-20 16V90h-8a14 14 0 0 1-14-14V48a14 14 0 0 1 14-14z" fill={c} />
        <path d="M146 98h92a13 13 0 0 1 13 13v18a13 13 0 0 1-13 13h-4v13l-17-13h-71a13 13 0 0 1-13-13v-18a13 13 0 0 1 13-13z" fill={INK} />
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={109 + 22 * i} cy={62} r={6} fill={WHITE} />
        ))}
      </>
    ),
  },
  health: {
    bg: "#C5F1DE", c: "#087361",
    draw: (c) => (
      <>
        <path d="M156 146s-66-36-66-80a34 34 0 0 1 66-13 34 34 0 0 1 66 13c0 44-66 80-66 80z" fill={c} />
        <path d="M94 88h38l10-20 16 40 12-20h48" fill="none" stroke={WHITE} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  "real-estate": {
    bg: "#FFDEBA", c: "#974229",
    draw: (c) => (
      <>
        <path d="M156 26l78 60h-20v58H98V86H78z" fill={c} stroke={c} strokeWidth={4} strokeLinejoin="round" />
        <rect x={140} y={98} width={32} height={46} rx={4} fill="#FFE5B2" />
        <rect x={114} y={92} width={18} height={18} rx={3} fill={WHITE} />
        <rect x={180} y={92} width={18} height={18} rx={3} fill={WHITE} />
      </>
    ),
  },
};

export const ART_IDS = Object.keys(ART);

export function ModelArt({ id }: { id: string }) {
  const art = ART[id];
  if (!art) {
    return (
      <span className="model-art blank" aria-hidden="true">
        ＋
      </span>
    );
  }
  return (
    <svg className="model-art" viewBox="0 0 312 172" aria-hidden="true">
      <rect width={312} height={172} fill={art.bg} />
      <circle cx={160} cy={83} r={67} fill={WHITE} />
      {art.draw(art.c)}
    </svg>
  );
}
