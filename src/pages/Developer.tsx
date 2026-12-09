import { useEffect, useState } from "react";
import { api, useBoot } from "../lib/api";
import { SetRow, Switch, toast } from "../components/ui";
import { fireEgg, type EggName } from "../eggs/Eggs";

const eggs: { id: EggName; label: string; how: string }[] = [
  { id: "retro", label: "Retro mode intro", how: "Konami code anywhere in the app. Again to turn it off." },
  { id: "jumpscare", label: "Jumpscare", how: "Add “jumpscare” or “boo” to the Dictionary." },
  { id: "skeletons", label: "Skeleton conga", how: "Halloween week: say or add “spooky scary skeletons”." },
  { id: "santa", label: "Santa's sleigh", how: "December 20 to 26: say “ho ho ho” while dictating." },
  { id: "fireworks", label: "Fireworks", how: "July 4: click “days” on your streak." },
  { id: "ship", label: "Ghost ship", how: "Any day: say “yo ho ho”. On September 19 Home says Ahoy." },
  { id: "unlock", label: "Captain's quarters", how: "Click the ghost logo 10 times." }
];

const pillStates: { phase: string; label: string; message?: string }[] = [
  { phase: "listening", label: "Listening" },
  { phase: "handsfree", label: "Hands-free" },
  { phase: "transcribing", label: "Transcribing" },
  { phase: "error", label: "Error", message: "Didn't hear anything" },
  { phase: "done", label: "Copied note", message: "Copied. Press Ctrl + V to paste" },
  { phase: "idle", label: "Back to idle" }
];

export function Developer() {
  const s = useBoot().data.settings;
  const [diag, setDiag] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    api.diagnostics().then(setDiag);
  }, []);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Captain&rsquo;s quarters</h1>
          <p>Developer tools. Preview anything without waiting for it to happen for real. Nothing here changes your data.</p>
        </div>
      </div>

      <div className="settings-group">
        <h3>Easter eggs</h3>
        <div className="card set-list">
          {eggs.map((e) => (
            <SetRow key={e.id} title={e.label} sub={e.how}>
              <button className="btn ghost sm" onClick={() => fireEgg(e.id)}>
                Play
              </button>
            </SetRow>
          ))}
          <SetRow title="Retro mode" sub="Pixel headings, square corners and scanlines.">
            <Switch on={s.retro} onChange={(v) => api.updateSettings({ retro: v })} />
          </SetRow>
        </div>
      </div>

      <div className="settings-group">
        <h3>Pill states</h3>
        <div className="card pad row" style={{ flexWrap: "wrap", gap: 8 }}>
          {pillStates.map((p) => (
            <button key={p.label} className="btn ghost sm" onClick={() => api.pillPreview(p.phase, p.message)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="settings-group">
        <h3>Diagnostics</h3>
        <div className="card pad">
          <pre className="mono selectable" style={{ margin: 0, fontSize: 12.5, whiteSpace: "pre-wrap", color: "var(--muted)" }}>
            {diag ? JSON.stringify(diag, null, 2) : "Loading..."}
          </pre>
          <div className="row" style={{ marginTop: 14 }}>
            <button
              className="btn ghost sm"
              onClick={() =>
                api
                  .copy(JSON.stringify(diag, null, 2))
                  .then(() => toast("Copied"))
              }
            >
              Copy
            </button>
            <button className="btn ghost sm" onClick={() => api.diagnostics().then(setDiag)}>
              Refresh
            </button>
            <span className="grow" />
            <button className="btn danger sm" onClick={() => api.updateSettings({ devUnlocked: false })}>
              Lock the quarters again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
