import { useEffect, useRef, useState } from "react";
import { api, useBoot, useEvent } from "../lib/api";
import { toast } from "../components/ui";
import { Bat, BigGhost, PixelGhost, Reindeer, Ship, Skeleton, Sleigh } from "./art";
import { setSfx, sfx } from "./sfx";
import "./eggs.css";

export type EggName = "skeletons" | "santa" | "fireworks" | "jumpscare" | "retro" | "unlock" | "ship";

const LENGTH: Record<EggName, number> = {
  skeletons: 9000,
  santa: 9500,
  fireworks: 6500,
  jumpscare: 1500,
  retro: 3800,
  unlock: 4200,
  ship: 9000
};

export function fireEgg(name: EggName) {
  window.dispatchEvent(new CustomEvent("whisparr-egg", { detail: name }));
}

// ------------------------------------------------------------ calendar

const md = (d: Date) => [d.getMonth() + 1, d.getDate()] as const;
export const isHalloweenWeek = (d = new Date()) => {
  const [m, day] = md(d);
  return m === 10 && day >= 25;
};
export const isChristmas = (d = new Date()) => {
  const [m, day] = md(d);
  return m === 12 && day >= 20 && day <= 26;
};
export const isFourthOfJuly = (d = new Date()) => {
  const [m, day] = md(d);
  return m === 7 && day === 4;
};
export const isPirateDay = (d = new Date()) => {
  const [m, day] = md(d);
  return m === 9 && day === 19;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Phrases you can say while dictating. */
export function eggForDictation(text: string, d = new Date()): EggName | null {
  const t = ` ${norm(text)} `;
  if (/ yo ho ho /.test(t)) return "ship";
  if (/ ho ho ho /.test(t) && isChristmas(d)) return "santa";
  if (/ spooky scary skeletons? /.test(t) && isHalloweenWeek(d)) return "skeletons";
  return null;
}

/** Words typed into the Dictionary that are eggs instead of entries. */
export function eggForDictionaryWord(term: string, d = new Date()): EggName | null {
  const t = norm(term);
  if (t === "jumpscare" || t === "boo") return "jumpscare";
  if (t === "spooky scary skeletons" && isHalloweenWeek(d)) return "skeletons";
  if (t === "ho ho ho" && isChristmas(d)) return "santa";
  if (t === "yo ho ho") return "ship";
  return null;
}

// ------------------------------------------------------------ fireworks

function Fireworks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    c.width = innerWidth * dpr;
    c.height = innerHeight * dpr;
    g.scale(dpr, dpr);
    type P = { x: number; y: number; vx: number; vy: number; life: number; color: string; trail: boolean };
    const parts: P[] = [];
    const rockets: { x: number; y: number; vy: number; ty: number; color: string }[] = [];
    const colors = ["#ff4d4d", "#ffffff", "#4d8dff", "#f2d16b", "#ff7ad9", "#7dffb2"];
    const start = performance.now();
    const launches = Array.from({ length: 9 }, (_, i) => 150 + i * 560 + Math.random() * 200);
    let raf = 0;
    const burst = (x: number, y: number, color: string) => {
      const n = 70 + Math.floor(Math.random() * 40);
      const ring = Math.random() < 0.4;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const sp = ring ? 4.2 : 1 + Math.random() * 4.5;
        parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color: Math.random() < 0.25 ? "#fff" : color, trail: Math.random() < 0.3 });
      }
    };
    const frame = (now: number) => {
      const t = now - start;
      while (launches.length && launches[0] <= t) {
        launches.shift();
        rockets.push({ x: innerWidth * (0.15 + Math.random() * 0.7), y: innerHeight, vy: -(9 + Math.random() * 3), ty: innerHeight * (0.15 + Math.random() * 0.3), color: colors[Math.floor(Math.random() * colors.length)] });
        sfx.firework();
      }
      g.globalCompositeOperation = "destination-out";
      g.fillStyle = "rgba(0,0,0,0.22)";
      g.fillRect(0, 0, innerWidth, innerHeight);
      g.globalCompositeOperation = "lighter";
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.y += r.vy;
        r.vy *= 0.985;
        g.fillStyle = "#ffd9a0";
        g.fillRect(r.x - 1.5, r.y, 3, 8);
        if (r.y <= r.ty || r.vy > -2) {
          burst(r.x, r.y, r.color);
          rockets.splice(i, 1);
        }
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.vx *= 0.97;
        p.vy = p.vy * 0.97 + 0.06;
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.trail ? 0.008 : 0.012;
        if (p.life <= 0) {
          parts.splice(i, 1);
          continue;
        }
        g.globalAlpha = Math.max(0, p.life);
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(p.x, p.y, p.trail ? 1.4 : 2, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      if (t < 6300 || parts.length || rockets.length) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="egg-canvas" />;
}

// ------------------------------------------------------------ confetti (dev unlock)

function Confetti() {
  const pieces = Array.from({ length: 70 }, (_, i) => i);
  const colors = ["#a3e3c4", "#7cc9ff", "#ffb86b", "#c9a7ff", "#ff8fa3", "#f2d16b"];
  return (
    <div className="egg-confetti">
      {pieces.map((i) => (
        <i
          key={i}
          style={{
            left: `${50 + (Math.random() - 0.5) * 30}%`,
            background: colors[i % colors.length],
            ["--dx" as string]: `${(Math.random() - 0.5) * 900}px`,
            ["--dy" as string]: `${-200 - Math.random() * 380}px`,
            ["--rot" as string]: `${Math.random() * 900 - 450}deg`,
            animationDelay: `${Math.random() * 120}ms`
          }}
        />
      ))}
    </div>
  );
}

// ------------------------------------------------------------ host

const konami = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

export function EggHost() {
  const s = useBoot().data.settings;
  const [egg, setEgg] = useState<{ name: EggName; id: number } | null>(null);
  const timer = useRef<number>(0);
  const progress = useRef(0);
  const retroRef = useRef(s.retro);
  retroRef.current = s.retro;

  useEffect(() => setSfx(s.soundVolume, s.sounds), [s.soundVolume, s.sounds]);

  useEffect(() => {
    document.documentElement.dataset.retro = s.retro ? "on" : "";
  }, [s.retro]);

  useEffect(() => {
    const play = (e: Event) => {
      const name = (e as CustomEvent<EggName>).detail;
      clearTimeout(timer.current);
      setEgg({ name, id: Date.now() });
      ({ skeletons: sfx.spooky, santa: sfx.bells, fireworks: () => {}, jumpscare: sfx.boo, retro: sfx.chiptune, unlock: sfx.unlock, ship: sfx.ahoy })[name]();
      timer.current = window.setTimeout(() => setEgg(null), LENGTH[name]);
    };
    window.addEventListener("whisparr-egg", play);
    return () => window.removeEventListener("whisparr-egg", play);
  }, []);

  // Konami code toggles retro mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === konami[progress.current]) {
        progress.current++;
        if (progress.current === konami.length) {
          progress.current = 0;
          const on = !retroRef.current;
          api.updateSettings({ retro: on });
          if (on) fireEgg("retro");
          else {
            sfx.powerDown();
            toast("Retro mode off");
          }
        }
      } else {
        progress.current = k === konami[0] ? 1 : 0;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Phrases said during dictation.
  useEvent<{ text: string }>("dictated", (entry) => {
    const name = eggForDictation(entry.text);
    if (name) fireEgg(name);
  });

  if (!egg) return null;
  const skip = () => {
    clearTimeout(timer.current);
    setEgg(null);
  };
  return (
    <div className={`egg-layer egg-${egg.name}`} key={egg.id} onClick={egg.name === "unlock" || egg.name === "retro" ? skip : undefined}>
      {egg.name === "skeletons" && (
        <>
          <div className="egg-moon" />
          {[0, 1, 2].map((i) => (
            <div key={i} className={`bat-fly bat-${i}`}>
              <Bat />
            </div>
          ))}
          <div className="conga">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="conga-slot" style={{ animationDelay: `${i * -0.18}s` }}>
                <Skeleton />
              </div>
            ))}
          </div>
        </>
      )}
      {egg.name === "santa" && (
        <>
          <div className="snow">
            {Array.from({ length: 70 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: `${Math.random() * 100}%`,
                  animationDelay: `${Math.random() * 3}s`,
                  animationDuration: `${5 + Math.random() * 3.5}s`,
                  width: `${3 + Math.random() * 5}px`,
                  height: `${3 + Math.random() * 5}px`,
                  opacity: 0.5 + Math.random() * 0.5
                }}
              />
            ))}
          </div>
          <div className="sleigh-flight">
            <div className="sparkles">
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} style={{ animationDelay: `${i * 0.08}s`, left: `${i * 14}px` }} />
              ))}
            </div>
            <Sleigh />
            <div className="team">
              <Reindeer />
              <Reindeer />
              <Reindeer rudolph />
            </div>
          </div>
        </>
      )}
      {egg.name === "fireworks" && (
        <>
          <Fireworks />
          <div className="egg-banner">Happy Fourth of July</div>
        </>
      )}
      {egg.name === "jumpscare" && (
        <div className="boo">
          <BigGhost mood="angry" />
        </div>
      )}
      {egg.name === "retro" && (
        <div className="retro-intro">
          <div className="retro-title">RETRO MODE</div>
          <div className="retro-sub">PRESS THE CODE AGAIN TO GO BACK</div>
          <div className="retro-run">
            <PixelGhost size={7} />
            <div className="coins">
              {Array.from({ length: 8 }, (_, i) => (
                <i key={i} style={{ animationDelay: `${0.35 + i * 0.22}s` }} />
              ))}
            </div>
          </div>
        </div>
      )}
      {egg.name === "unlock" && (
        <div className="unlock-card">
          <Confetti />
          <div className="unlock-ghost">
            <BigGhost hat />
          </div>
          <h2>Captain&rsquo;s quarters unlocked</h2>
          <p>Developer tools are now in the sidebar. Arr.</p>
        </div>
      )}
      {egg.name === "ship" && (
        <div className="sea">
          <div className="ship-sail-across">
            <Ship />
          </div>
          <svg className="waves" viewBox="0 0 1200 80" preserveAspectRatio="none">
            <path d="M0 40 Q 50 20 100 40 T 200 40 T 300 40 T 400 40 T 500 40 T 600 40 T 700 40 T 800 40 T 900 40 T 1000 40 T 1100 40 T 1200 40 V80 H0z" fill="rgba(58,120,190,.85)" />
            <path d="M0 52 Q 60 34 120 52 T 240 52 T 360 52 T 480 52 T 600 52 T 720 52 T 840 52 T 960 52 T 1080 52 T 1200 52 V80 H0z" fill="rgba(30,80,150,.95)" />
          </svg>
          <div className="egg-banner small">Yo ho ho</div>
        </div>
      )}
    </div>
  );
}
