import { createRoot } from "react-dom/client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { loadBoot, useBoot, useEvent } from "../lib/api";
import { useApplyTheme } from "../lib/theme";
import { Icon } from "../lib/icons";
import { fmtClock } from "../lib/format";
import startUrl from "../assets/sounds/start.mp3";
import stopUrl from "../assets/sounds/stop.mp3";
import errorUrl from "../assets/sounds/error.mp3";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/press-start-2p";
import "./pill.css";

type Phase = "idle" | "listening" | "handsfree" | "transcribing" | "error" | "done";
const BARS = 9;

const sounds = { start: new Audio(startUrl), stop: new Audio(stopUrl), error: new Audio(errorUrl) };

function Pill() {
  const { data, platform } = useBoot();
  const s = data.settings;
  useApplyTheme(data);
  useEffect(() => {
    document.documentElement.dataset.retro = s.retro ? "on" : "";
  }, [s.retro]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [hover, setHover] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef<Phase>("idle");
  const clearTimer = useRef<number>(0);

  const play = (k: keyof typeof sounds) => {
    if (!s.sounds) return;
    const a = sounds[k];
    a.volume = Math.min(1, Math.max(0, s.soundVolume));
    a.currentTime = 0;
    a.play().catch(() => {});
  };

  useEvent<{ phase: Phase | "monitor"; message: string | null; elapsedMs: number }>(
    "pill-state",
    (st) => {
      const p = st.phase === "monitor" ? "idle" : st.phase;
      const was = prev.current;
      clearTimeout(clearTimer.current);
      if ((p === "listening" || p === "handsfree") && was !== "listening" && was !== "handsfree") {
        play("start");
        setStartedAt(Date.now() - st.elapsedMs);
        setLevels(Array(BARS).fill(0));
      }
      if (p === "transcribing") play("stop");
      if (p === "error" && st.message !== "Cancelled") play("error");
      if (p === "done") {
        if (st.message) {
          setMessage(st.message);
          setPhase("error");
          prev.current = "error";
          clearTimer.current = window.setTimeout(() => {
            setPhase("idle");
            prev.current = "idle";
          }, 2800);
          return;
        }
        setPhase("idle");
        prev.current = "idle";
        return;
      }
      setMessage(st.message);
      setPhase(p);
      prev.current = p;
      if (p === "error") {
        clearTimer.current = window.setTimeout(() => {
          setPhase("idle");
          prev.current = "idle";
        }, 2200);
      }
    },
    [s.sounds, s.soundVolume]
  );

  // Rolling meter: newest level enters in the middle and spreads out, mirrored.
  useEffect(() => {
    const un = listen<number>("mic-level", (e) => {
      if (prev.current !== "listening" && prev.current !== "handsfree") return;
      const v = Math.min(1, Math.sqrt(Math.max(0, e.payload) * 7));
      setLevels((old) => {
        const half = Math.ceil(BARS / 2);
        const side = old.slice(half);
        const nextSide = [v, ...side].slice(0, half);
        return [...nextSide.slice(1).reverse(), ...nextSide];
      });
      setNow(Date.now());
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  // Tell Rust where the pill is so clicks only land on it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const report = () => {
      const r = el.getBoundingClientRect();
      invoke("pill_bounds", { x: r.left, y: r.top, w: r.width, h: r.height });
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    const t = setTimeout(report, 260);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, [phase, hover]);

  const recording = phase === "listening" || phase === "handsfree";
  const theme = s.theme;
  const elapsed = recording ? Math.max(0, now - startedAt) : 0;
  const keys = (() => {
    const sc = s.dictateShortcut;
    const p: string[] = [];
    if (sc.fnKey) p.push("Fn");
    if (sc.ctrl) p.push(platform === "mac" ? "Control" : "Ctrl");
    if (sc.alt) p.push(platform === "mac" ? "Option" : "Alt");
    if (sc.shift) p.push("Shift");
    if (sc.meta) p.push(platform === "mac" ? "Cmd" : "Win");
    if (sc.keyLabel) p.push(sc.keyLabel);
    return p.join(" + ");
  })();

  const bars = (
    <span className={`bars ${phase === "transcribing" ? "thinking" : ""}`}>
      {levels.map((l, i) => (
        <i key={i} style={{ height: phase === "transcribing" ? undefined : 3 + l * 15, animationDelay: `${i * 70}ms` }} />
      ))}
    </span>
  );

  let content: React.ReactNode = null;
  let cls = phase as string;
  if (phase === "idle") {
    content = hover ? <span className="hint">Click to dictate, or hold {keys}</span> : null;
    cls = hover ? "idle hover" : "idle";
  } else if (phase === "listening") {
    content = (
      <>
        <span className="rec" />
        {bars}
        {theme === "studio" ? <span className="tc">{fmtClock(elapsed)}</span> : null}
      </>
    );
  } else if (phase === "handsfree") {
    content = (
      <>
        {theme === "studio" ? <span className="rec" /> : null}
        <Icon name="lock" className="lock" />
        {bars}
        {theme === "studio" ? <span className="tc">{fmtClock(elapsed)}</span> : null}
        <button className="pbtn" title="Cancel" onClick={() => invoke("pill_cancel")}>
          <Icon name="x" />
        </button>
        <button className="pbtn stop" title="Finish" onClick={() => invoke("pill_toggle")}>
          <Icon name="stop" />
        </button>
      </>
    );
  } else if (phase === "transcribing") {
    content = theme === "studio" ? (
      <>
        <span className="label">WRITING</span>
        {bars}
      </>
    ) : (
      bars
    );
  } else if (phase === "error") {
    content = <span className="msg">{theme === "studio" ? message?.toUpperCase() : message}</span>;
  }

  return (
    <div className={`stage ${s.pillPosition === "top" ? "top" : ""}`}>
      <div
        ref={ref}
        className={`pill ${cls}`}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={() => phase === "idle" && invoke("pill_toggle")}
      >
        {content}
      </div>
    </div>
  );
}

loadBoot().then(() => createRoot(document.getElementById("pill-root")!).render(<Pill />));
