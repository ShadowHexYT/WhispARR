import type { CSSProperties } from "react";

// One drawn icon set for the whole app: 24-unit grid, 1.8 stroke, round caps, sized 1em.
const paths: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5M5 9.5V20h14V9.5M10 20v-5h4v5",
  book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M9 8h6",
  bolt: "M13 3 5 14h6l-1 7 8-11h-6z",
  pen: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  users: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.4 3.5 5.2",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21c.9-4 3.9-6 7.5-6s6.6 2 7.5 6",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01",
  copy: "M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2",
  redo: "M20 12a8 8 0 1 1-2.3-5.7L20 8.5M20 3v5.5h-5.5",
  dots: "M5 12h.01M12 12h.01M19 12h.01",
  mic: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  lock: "M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3",
  x: "M6 6l12 12M18 6 6 18",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5",
  flame: "M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8C9.5 10 10 11 11 11.5 10.5 8 12 5 12 3z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  speed: "M4 16a8 8 0 1 1 16 0M12 16l4-5",
  text: "M4 6h16M4 12h10M4 18h13",
  chat: "M4 5h16v11H9l-5 4z",
  briefcase: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  mail: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 7l9 6 9-6",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z",
  plus: "M12 5v14M5 12h14",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  check: "M5 12.5l4.5 4.5L19 7",
  down: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  left: "M15 6l-6 6 6 6",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  pause: "M8 5v14M16 5v14",
  play: "M7 5l12 7-12 7z",
  keyboard: "M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM7 10h.01M11 10h.01M15 10h.01M7 14h10",
  volume: "M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6M19.5 6.5a7.5 7.5 0 0 1 0 11",
  palette: "M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-.5-1.5-.5-2.5S14.5 15 16 15h2a3 3 0 0 0 3-3c0-5-4-9-9-9zM7.5 11h.01M10 7.5h.01M15 7.5h.01",
  shield: "M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01",
  refresh: "M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4",
  arrow: "M5 12h14M13 6l6 6-6 6",
  wave: "M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2",
  headphones: "M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H5a1 1 0 0 1-1-1zM20 15h-3v5h2a1 1 0 0 0 1-1z",
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z",
  leaf: "M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19l7-7",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  coffee: "M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2M12 3v2",
  rocket: "M5 15c-1 1-1.5 3.5-1.5 4.5 1 0 3.5-.5 4.5-1.5M9 15l-3-3c1.5-5 5-9 12-9 0 7-4 10.5-9 12zM15 9h.01",
  power: "M12 3v8M6.4 6.4a8 8 0 1 0 11.2 0",
  alert: "M12 4 2.5 20h19zM12 10v4M12 17h.01",
  folder: "M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  sparkline: "M3 17l5-5 4 3 8-8",
  minimize: "M6 12h12",
  maximize: "M6 6h12v12H6z",
  restore: "M8 8h10v10H8zM6 16V6h10",
  close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  update: "M12 3v10M8 9l4 4 4-4M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3",
  pill: "M8 8h8a4 4 0 0 1 0 8H8a4 4 0 0 1 0-8z"
};

export type IconName = keyof typeof paths | "ghost" | "stop";

export function Icon({ name, className, style, title }: { name: IconName; className?: string; style?: CSSProperties; title?: string }) {
  if (name === "ghost") return <Ghost className={className} style={style} />;
  if (name === "stop") {
    return (
      <svg className={`i ${className ?? ""}`} style={style} viewBox="0 0 24 24" aria-hidden={!title}>
        <rect x="7" y="7" width="10" height="10" rx="2.2" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg className={`i ${className ?? ""}`} style={style} viewBox="0 0 24 24" aria-hidden={!title} role={title ? "img" : undefined}>
      {title ? <title>{title}</title> : null}
      <path d={paths[name]} />
    </svg>
  );
}

/** The brand ghost (eye patch and voice-meter mouth), for the app mark. */
export function Ghost({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg className={`ghost ${className ?? ""}`} style={style} viewBox="70 54 116 150" aria-hidden>
      <path
        fill="currentColor"
        d="M78 110a50 50 0 0 1 100 0v74q-6.25 14 -12.5 0t-12.5 0q-6.25 14 -12.5 0t-12.5 0q-6.25 14 -12.5 0t-12.5 0q-6.25 14 -12.5 0t-12.5 0z"
      />
      <path d="M84 92 L172 120" stroke="var(--ghost-cut)" strokeWidth="6" strokeLinecap="round" />
      <ellipse cx="108" cy="112" rx="15" ry="13" fill="var(--ghost-cut)" transform="rotate(16 108 112)" />
      <circle cx="150" cy="118" r="7" fill="var(--ghost-cut)" />
      <rect x="111" y="140" width="6" height="16" rx="3" fill="var(--ghost-cut)" />
      <rect x="125" y="134" width="6" height="28" rx="3" fill="var(--ghost-cut)" />
      <rect x="139" y="140" width="6" height="16" rx="3" fill="var(--ghost-cut)" />
    </svg>
  );
}

export const profileIcons: IconName[] = ["mic", "headphones", "user", "star", "bolt", "leaf", "moon", "coffee", "rocket", "flame"];
export const profileColors = ["#a3e3c4", "#7cc9ff", "#ffb86b", "#c9a7ff", "#ff8fa3", "#c9b98f", "#8be0e8", "#f2d16b"];
