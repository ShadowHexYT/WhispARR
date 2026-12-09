// Hand-drawn SVG art for the easter eggs. Every animation here ends; nothing loops forever.

const GHOST_BODY =
  "M78 110a50 50 0 0 1 100 0v74q-6.25 14 -12.5 0t-12.5 0q-6.25 14 -12.5 0t-12.5 0q-6.25 14 -12.5 0t-12.5 0q-6.25 14 -12.5 0t-12.5 0z";

/** The brand ghost at full size with shading, used by several eggs. */
export function BigGhost({ mood = "happy", hat = false }: { mood?: "happy" | "angry"; hat?: boolean }) {
  return (
    <svg viewBox="60 20 140 190" className="egg-ghost">
      <defs>
        <radialGradient id="gshade" cx="0.38" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.65" stopColor="#e9eef5" />
          <stop offset="1" stopColor="#b9c4d4" />
        </radialGradient>
        <linearGradient id="hatg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a2f3a" />
          <stop offset="1" stopColor="#11141a" />
        </linearGradient>
      </defs>
      <ellipse cx="128" cy="204" rx="40" ry="5" fill="rgba(0,0,0,.25)" />
      <path d={GHOST_BODY} fill="url(#gshade)" stroke="#0f1012" strokeWidth="4" strokeLinejoin="round" />
      <path d="M92 98c4-18 18-30 36-32" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".8" />
      {/* eye patch */}
      <path d="M84 92 L172 120" stroke="#0f1012" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="108" cy="112" rx="15" ry="13" fill="#0f1012" transform="rotate(16 108 112)" />
      <ellipse cx="104" cy="108" rx="4" ry="2.5" fill="#3b4250" transform="rotate(16 108 112)" />
      {mood === "angry" ? (
        <>
          <circle cx="150" cy="120" r="8" fill="#ff4b3a" />
          <circle cx="150" cy="120" r="3" fill="#fff" />
          <path d="M104 146q24-22 48 0q-24 32-48 0z" fill="#0f1012" />
          <path d="M112 146l5 7 5-7 5 7 5-7 5 7 5-7" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <circle cx="150" cy="118" r="7" fill="#0f1012" />
          <circle cx="152" cy="116" r="2" fill="#fff" />
          <rect x="111" y="140" width="6" height="16" rx="3" fill="#0f1012" />
          <rect x="125" y="134" width="6" height="28" rx="3" fill="#0f1012" />
          <rect x="139" y="140" width="6" height="16" rx="3" fill="#0f1012" />
          <ellipse cx="96" cy="134" rx="7" ry="4" fill="#ff9fb0" opacity=".55" />
          <ellipse cx="164" cy="136" rx="7" ry="4" fill="#ff9fb0" opacity=".55" />
        </>
      )}
      {hat && (
        <g transform="rotate(-8 128 62)">
          <path d="M70 66c18-6 98-6 116 0-6 9-18 12-26 10H96c-8 2-20-1-26-10z" fill="url(#hatg)" stroke="#0f1012" strokeWidth="3" />
          <path d="M92 64c0-24 16-38 36-38s36 14 36 38z" fill="url(#hatg)" stroke="#0f1012" strokeWidth="3" />
          <path d="M94 58h68" stroke="#f2d16b" strokeWidth="4" />
          <circle cx="128" cy="44" r="7" fill="#f2d16b" />
          <path d="M124 44h8M128 40v8" stroke="#11141a" strokeWidth="2" />
        </g>
      )}
    </svg>
  );
}

/** A dancing skeleton. Limbs swing via CSS classes. */
export function Skeleton() {
  const bone = { fill: "none", stroke: "#f4efe3", strokeWidth: 7, strokeLinecap: "round" as const };
  const joint = { fill: "#f4efe3" };
  return (
    <svg viewBox="0 0 160 250" className="egg-skeleton">
      <g className="sk-body">
        <g className="sk-head">
          <path d="M54 34c0-18 12-30 26-30s26 12 26 30c0 10-4 16-9 20v8H63v-8c-5-4-9-10-9-20z" fill="#f4efe3" />
          <ellipse cx="70" cy="32" rx="7" ry="8" fill="#1a1622" />
          <ellipse cx="90" cy="32" rx="7" ry="8" fill="#1a1622" />
          <circle cx="71" cy="31" r="2" fill="#ff9a3c" />
          <circle cx="91" cy="31" r="2" fill="#ff9a3c" />
          <path d="M77 44l3-5 3 5z" fill="#1a1622" />
          <path d="M66 56v6M72 56v6M78 56v6M84 56v6M90 56v6" stroke="#1a1622" strokeWidth="2" />
        </g>
        <path d="M80 66v62" {...bone} strokeWidth={6} />
        <path d="M58 82q22-8 44 0M60 94q20-7 40 0M63 106q17-6 34 0M67 118q13-4 26 0" {...bone} strokeWidth={5} />
        <path d="M62 134q18 12 36 0" {...bone} />
        <g className="sk-arm sk-arm-l">
          <path d="M60 78l-24 22" {...bone} />
          <path d="M36 100l-14 26" {...bone} className="sk-fore" />
          <circle cx="60" cy="78" r="5" {...joint} />
          <circle cx="36" cy="100" r="5" {...joint} />
          <circle cx="21" cy="128" r="6" {...joint} />
        </g>
        <g className="sk-arm sk-arm-r">
          <path d="M100 78l24 22" {...bone} />
          <path d="M124 100l14 26" {...bone} />
          <circle cx="100" cy="78" r="5" {...joint} />
          <circle cx="124" cy="100" r="5" {...joint} />
          <circle cx="139" cy="128" r="6" {...joint} />
        </g>
      </g>
      <g className="sk-leg sk-leg-l">
        <path d="M70 138l-10 42" {...bone} />
        <path d="M60 180l-4 46" {...bone} />
        <path d="M44 230h20" {...bone} />
        <circle cx="60" cy="180" r="5" {...joint} />
      </g>
      <g className="sk-leg sk-leg-r">
        <path d="M90 138l10 42" {...bone} />
        <path d="M100 180l4 46" {...bone} />
        <path d="M96 230h20" {...bone} />
        <circle cx="100" cy="180" r="5" {...joint} />
      </g>
    </svg>
  );
}

export function Bat() {
  return (
    <svg viewBox="0 0 80 36" className="egg-bat">
      <path className="bat-wing" d="M40 18c-6-10-16-14-30-10 6 2 8 6 6 10 4-2 9-1 11 3 3-3 8-4 13-3z" fill="#120f18" />
      <path className="bat-wing bat-wing-r" d="M40 18c6-10 16-14 30-10-6 2-8 6-6 10-4-2-9-1-11 3-3-3-8-4-13-3z" fill="#120f18" />
      <ellipse cx="40" cy="20" rx="5" ry="7" fill="#120f18" />
      <circle cx="38" cy="18" r="1.2" fill="#ffb347" />
      <circle cx="42" cy="18" r="1.2" fill="#ffb347" />
    </svg>
  );
}

export function Reindeer({ rudolph = false }: { rudolph?: boolean }) {
  return (
    <svg viewBox="0 0 120 80" className="egg-reindeer">
      <g className="rd-legs-back" stroke="#5b3a22" strokeWidth="5" strokeLinecap="round">
        <path d="M34 52l-10 18" />
        <path d="M74 52l-6 20" />
      </g>
      <path d="M22 44c0-12 14-18 34-18h22c12 0 20 6 20 14s-6 16-18 16H38c-10 0-16-4-16-12z" fill="#8a5a33" />
      <path d="M30 40c6-6 20-8 36-6" stroke="#a87444" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M92 36l8-14c4-6 12-8 17-4 3 3 3 8-1 11l-10 9z" fill="#8a5a33" />
      <path d="M104 18c-2-6-6-10-12-10M106 16c0-6 2-10 6-12M100 12l-6-4" stroke="#d6b48a" strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="110" cy="24" r="1.8" fill="#1a1a1a" />
      <circle cx="118" cy="30" r={rudolph ? 4.5 : 3} fill={rudolph ? "#ff3b30" : "#3a2414"} className={rudolph ? "rd-nose" : ""} />
      <g className="rd-legs-front" stroke="#6e4527" strokeWidth="5" strokeLinecap="round">
        <path d="M44 54l-4 20" />
        <path d="M84 50l10 18" />
      </g>
      <path d="M22 40l-8-6" stroke="#8a5a33" strokeWidth="5" strokeLinecap="round" />
      <path d="M38 34h40" stroke="#c0392b" strokeWidth="3" />
      <circle cx="58" cy="34" r="3" fill="#f2d16b" />
    </svg>
  );
}

export function Sleigh() {
  return (
    <svg viewBox="0 0 220 130" className="egg-sleigh">
      <defs>
        <linearGradient id="sleighg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e2463a" />
          <stop offset="1" stopColor="#9e2018" />
        </linearGradient>
      </defs>
      <path d="M18 118c10 8 30 10 60 10h110c10 0 16-6 16-14" stroke="#f2d16b" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M50 108v12M150 108v12" stroke="#f2d16b" strokeWidth="4" />
      {/* sack */}
      <path d="M40 70c-2-26 14-40 34-40s32 16 30 40z" fill="#8a5a33" />
      <path d="M52 34c6-6 14-8 22-6" stroke="#a87444" strokeWidth="3" fill="none" />
      <rect x="54" y="44" width="16" height="14" rx="2" fill="#3aa7ff" />
      <path d="M62 44v14M54 51h16" stroke="#f2d16b" strokeWidth="2" />
      {/* santa */}
      <path d="M108 72c0-22 12-34 28-34s28 12 28 34z" fill="#d6332a" />
      <path d="M118 40c0-12 8-20 18-20s18 8 18 20c0 14-8 24-18 24s-18-10-18-24z" fill="#fff" />
      <circle cx="136" cy="34" r="10" fill="#f6c9a8" />
      <circle cx="132" cy="33" r="1.6" fill="#222" />
      <circle cx="140" cy="33" r="1.6" fill="#222" />
      <path d="M130 39c4 3 8 3 12 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M124 26c6-18 30-20 38-4-6 0-14 4-18 10z" fill="#d6332a" />
      <path d="M124 26c10 4 22 4 30-2" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <circle cx="164" cy="22" r="5" fill="#fff" />
      <path d="M160 56l26-12" stroke="#d6332a" strokeWidth="7" strokeLinecap="round" />
      <circle cx="188" cy="43" r="5" fill="#1a1a1a" />
      {/* sleigh body */}
      <path d="M24 66h146c20 0 32 12 32 30 0 10-8 16-18 16H70C44 112 26 94 24 66z" fill="url(#sleighg)" />
      <path d="M28 70h140" stroke="#f2d16b" strokeWidth="4" />
      <path d="M60 88c10 8 28 8 38 0M120 88c10 8 28 8 38 0" stroke="#f2d16b" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M190 52c14-4 22-12 30-14" stroke="#c9a86b" strokeWidth="2" fill="none" />
    </svg>
  );
}

export function Ship() {
  return (
    <svg viewBox="0 0 220 200" className="ship-art">
      <defs>
        <linearGradient id="hull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6b4428" />
          <stop offset="1" stopColor="#3b2414" />
        </linearGradient>
        <linearGradient id="sail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#f4efe3" />
          <stop offset="1" stopColor="#d9d0bd" />
        </linearGradient>
      </defs>
      <path d="M104 18v126" stroke="#3b2414" strokeWidth="6" />
      <path d="M104 22l40 8-40 10z" fill="#1a1a1a" />
      <path d="M118 28l6 3-6 3" stroke="#f4efe3" strokeWidth="1.6" fill="none" />
      <path className="ship-sail" d="M108 44c40 6 60 30 60 66H108z" fill="url(#sail)" stroke="#3b2414" strokeWidth="2" />
      <path className="ship-sail" d="M100 52c-30 8-46 30-48 58h48z" fill="url(#sail)" stroke="#3b2414" strokeWidth="2" />
      {/* the ghost captain */}
      <g transform="translate(138 92) scale(.36)">
        <path d={GHOST_BODY} fill="#f4f6fa" stroke="#0f1012" strokeWidth="8" transform="translate(-128 -110)" />
        <path d="M-44 -18 L44 10" stroke="#0f1012" strokeWidth="8" strokeLinecap="round" />
        <ellipse cx="-20" cy="2" rx="15" ry="13" fill="#0f1012" />
        <circle cx="22" cy="8" r="8" fill="#0f1012" />
        <path d="M-58 -44c18-6 98-6 116 0-6 9-18 12-26 10h-64c-8 2-20-1-26-10z" fill="#1a1a1a" />
        <path d="M-36 -46c0-24 16-38 36-38s36 14 36 38z" fill="#1a1a1a" />
        <path d="M-8 -66l16 14M8 -66l-16 14" stroke="#f4efe3" strokeWidth="5" />
      </g>
      <path d="M30 140h160l-18 34c-4 8-12 12-22 12H70c-10 0-18-4-22-12z" fill="url(#hull)" stroke="#2a1a0e" strokeWidth="3" />
      <path d="M38 152h146" stroke="#8a5a33" strokeWidth="3" />
      <circle cx="70" cy="164" r="5" fill="#1a1a1a" stroke="#c9a86b" strokeWidth="2" />
      <circle cx="110" cy="164" r="5" fill="#1a1a1a" stroke="#c9a86b" strokeWidth="2" />
      <circle cx="150" cy="164" r="5" fill="#1a1a1a" stroke="#c9a86b" strokeWidth="2" />
    </svg>
  );
}

/** An 8-bit version of the ghost, drawn from a pixel map. */
export function PixelGhost({ size = 8 }: { size?: number }) {
  const map = [
    "....XXXXXX....",
    "..XXXXXXXXXX..",
    ".XXXXXXXXXXXX.",
    ".XKKKXXXXXXXX.",
    "XXKKKKXXXXXXXX",
    "XXKKKKXXXKKXXX",
    "XXXKKXXXXKKXXX",
    "XXXXXXXXXXXXXX",
    "XXXXXGXGXGXXXX",
    "XXXXXGXGXGXXXX",
    "XXXXXXXXXXXXXX",
    "XXXXXXXXXXXXXX",
    "XX.XXX..XXX.XX",
    "X...XX..XX...X"
  ];
  const fill = { X: "#f4f6fa", K: "#111", G: "#a3e3c4" } as Record<string, string>;
  return (
    <svg viewBox={`0 0 ${map[0].length} ${map.length}`} width={map[0].length * size} height={map.length * size} shapeRendering="crispEdges" className="egg-pixel-ghost">
      {map.flatMap((row, y) =>
        [...row].map((c, x) => (c === "." ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={fill[c]} />))
      )}
    </svg>
  );
}
