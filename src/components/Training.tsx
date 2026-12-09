import { useState } from "react";
import { api, useMicLevel, type VoiceProfile } from "../lib/api";
import { Icon } from "../lib/icons";
import { Meter, toast } from "./ui";

export const passages = [
  "The quick brown fox jumps over the lazy dog while a gentle breeze carries the smell of fresh coffee through the open window.",
  "On Tuesday I need to call the bank, pick up groceries, and finish the report before the meeting at three thirty.",
  "Every morning the harbour wakes slowly: gulls circle the boats, the bakery lights flicker on, and the first ferry sounds its horn."
];

export const TARGET_SAMPLES = 3;

/** Reads passages aloud to build a profile's voice print. Used in onboarding and on the Profiles page. */
export function Training({ profile, onDone, compact }: { profile: VoiceProfile; onDone?: () => void; compact?: boolean }) {
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const level = useMicLevel(rec);
  const samples = profile.samples;
  const passage = passages[samples % passages.length];
  const done = samples >= TARGET_SAMPLES;

  const start = async () => {
    setNote(null);
    await api.listenStart();
    setRec(true);
  };
  const stop = async () => {
    setRec(false);
    setBusy(true);
    try {
      const r = await api.listenStop(profile.id);
      if (!r.ok) setNote(r.message);
      else if (r.samples >= TARGET_SAMPLES) toast("Voice profile ready");
    } catch (e) {
      setNote(String(e));
    }
    setBusy(false);
  };

  return (
    <div>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="label-sm grow">
          {done ? `${samples} samples recorded. More samples make it more reliable.` : `Sample ${samples + 1} of ${TARGET_SAMPLES}`}
        </span>
        <div className="progress" style={{ width: 140 }}>
          <i style={{ width: `${Math.min(100, (samples / TARGET_SAMPLES) * 100)}%` }} />
        </div>
      </div>
      <p className="passage selectable">{passage}</p>
      <div className="row">
        {rec ? (
          <button className="btn primary" onClick={stop}>
            <Icon name="stop" />
            Done reading
          </button>
        ) : (
          <button className="btn primary" onClick={start} disabled={busy}>
            <Icon name="mic" />
            {busy ? "Saving..." : samples ? "Record another" : "Start reading"}
          </button>
        )}
        {rec ? <Meter level={level} bars={compact ? 10 : 16} /> : null}
        <span className="grow" />
        {onDone && done && !rec ? (
          <button className="btn ghost" onClick={onDone}>
            Done
          </button>
        ) : null}
      </div>
      {note ? (
        <p className="muted" style={{ color: "var(--bad)", margin: "12px 0 0", fontSize: 13 }}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
