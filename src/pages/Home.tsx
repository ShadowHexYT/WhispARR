import { useMemo, useState } from "react";
import { api, useBoot, useEvent, useModelState, type Data, type HistoryEntry } from "../lib/api";
import { categoryFor, fmtClock, fmtDuration, fmtNum, fmtTime, greeting, groupByDay, summarize, type Range, type Summary } from "../lib/format";
import { Icon, type IconName } from "../lib/icons";
import { Dropdown, Empty, Keys, Modal, MoreMenu, toast } from "../components/ui";
import type { Page } from "../App";
import { fireEgg, isFourthOfJuly } from "../eggs/Eggs";

/** The word "days" in the streak. On July 4 it sets off fireworks. */
function Days({ n, short }: { n: number; short?: boolean }) {
  const word = short ? "d" : n === 1 ? "day" : "days";
  if (!isFourthOfJuly()) return <>{word}</>;
  return (
    <button className="egg-days" onClick={() => fireEgg("fireworks")} title="Happy Fourth">
      {word}
    </button>
  );
}

const PAGE = 60;

const categoryIcon: Record<string, IconName> = { personal: "chat", work: "briefcase", email: "mail", code: "code", other: "globe" };
const categoryHue: Record<string, string> = { personal: "var(--hue-4)", work: "var(--hue-5)", email: "var(--hue-2)", code: "var(--hue-1)", other: "var(--hue-3)" };

const tips: { id: string; icon: IconName; text: string }[] = [
  { id: "handsfree", icon: "lock", text: "Tap your shortcut twice quickly to go hands-free. Press it once more to finish." },
  { id: "lists", icon: "text", text: "Say “new line”, “new paragraph” or “bullet” while you talk to shape lists." },
  { id: "snippets", icon: "bolt", text: "Snippets turn a short phrase like “my email” into the full text." },
  { id: "pastelast", icon: "redo", text: "Missed the box? Paste your last dictation again with the paste-last shortcut." }
];

function useLive() {
  const [phase, setPhase] = useState("idle");
  useEvent<{ phase: string }>("pill-state", (s) => setPhase(s.phase));
  return phase === "listening" || phase === "handsfree" ? "live" : phase === "transcribing" ? "writing" : "idle";
}

function ModelWarning() {
  const { modelLoaded, models, data } = useBoot();
  useModelState();
  const installed = models.find((m) => m.id === data.settings.model)?.installed;
  if (modelLoaded) return null;
  return (
    <div className="tip">
      <Icon name={installed ? "refresh" : "alert"} />
      <span className="grow">{installed ? "Loading the speech model..." : "The speech model isn't downloaded yet. Get it in Settings, under Speech model."}</span>
    </div>
  );
}

function TipCard() {
  const data = useBoot().data;
  const tip = tips.find((t) => !data.settings.tipsDismissed.includes(t.id));
  if (!tip) return null;
  return (
    <div className="tip">
      <Icon name={tip.icon} />
      <span className="grow">{tip.text}</span>
      <button className="btn quiet sm" onClick={() => api.updateSettings({ tipsDismissed: [...data.settings.tipsDismissed, tip.id] })}>
        Got it
      </button>
    </div>
  );
}

function TryBox() {
  return (
    <div className="try-box">
      <textarea className="input" autoFocus placeholder="Hold your shortcut and talk. Your words land here." />
    </div>
  );
}

// ------------------------------------------------------------ history

function HistoryRow({ e, index, data }: { e: HistoryEntry; index: number; data: Data }) {
  const theme = data.settings.theme;
  const [raw, setRaw] = useState(false);
  const [busy, setBusy] = useState(false);
  const cat = categoryFor(data, e.app);
  const catId = cat?.id ?? "other";
  const copy = () => api.copy(e.text).then(() => toast("Copied"));
  const retry = async () => {
    setBusy(true);
    try {
      await api.retryHistory(e.id);
      toast("Transcribed again");
    } catch (err) {
      toast(String(err), true);
    }
    setBusy(false);
  };
  const statusNote =
    e.status === "rejected" ? (
      <span className="badge" style={{ ["--c" as string]: "var(--bad)" }}>
        Not your voice, not typed
      </span>
    ) : e.status === "copied" ? (
      <span className="badge" style={{ ["--c" as string]: "var(--muted)" }}>
        Copied, app changed
      </span>
    ) : null;
  const acts = (
    <div className="acts">
      <button className="iconbtn" title="Copy" onClick={copy}>
        <Icon name="copy" />
      </button>
      {e.hasAudio && (
        <button className="iconbtn" title="Transcribe again" onClick={retry} disabled={busy}>
          <Icon name="redo" />
        </button>
      )}
      <MoreMenu
        items={[
          { label: "Show what was heard", icon: "eye", onClick: () => setRaw(true) },
          { label: "Copy", icon: "copy", onClick: copy },
          "sep",
          { label: "Delete", icon: "trash", danger: true, onClick: () => api.deleteHistory(e.id) }
        ]}
      />
    </div>
  );
  const rawModal = raw && (
    <Modal onClose={() => setRaw(false)}>
      <h2>What WhispARR heard</h2>
      <p className="lede">The raw transcript, before your dictionary, snippets and style were applied.</p>
      <div className="inset selectable" style={{ padding: 14, whiteSpace: "pre-wrap" }}>
        {e.raw || "Nothing saved"}
      </div>
      <div className="foot">
        <button className="btn ghost" onClick={() => api.copy(e.raw).then(() => toast("Copied"))}>
          Copy
        </button>
        <button className="btn primary" onClick={() => setRaw(false)}>
          Done
        </button>
      </div>
    </Modal>
  );

  if (theme === "graphite") {
    return (
      <div className={`hist-row ${e.status}`}>
        <span className="app-ico" style={{ ["--h" as string]: categoryHue[catId] }} title={e.app ?? undefined}>
          <Icon name={categoryIcon[catId] ?? "globe"} />
        </span>
        <div>
          <div className="body-text selectable">{e.text}</div>
          {statusNote ? <div className="meta">{statusNote}</div> : null}
        </div>
        <time>{fmtTime(e.at)}</time>
        {acts}
        {rawModal}
      </div>
    );
  }
  if (theme === "studio") {
    return (
      <div className={`hist-row ${e.status}`}>
        <span className="take-no">#{String(index).padStart(3, "0")}</span>
        <div>
          <div className="body-text selectable">{e.text}</div>
          <div className="meta">
            <span>{fmtTime(e.at)}</span>
            {e.app ? <span>{e.app}</span> : null}
            {e.durationMs ? <span>{fmtClock(e.durationMs)}</span> : null}
            <span>{e.words} words</span>
            {statusNote}
          </div>
        </div>
        {acts}
        {rawModal}
      </div>
    );
  }
  return (
    <div className={`hist-row ${e.status}`}>
      <time>{fmtTime(e.at)}</time>
      <div>
        <div className="body-text selectable">{e.text}</div>
        {e.app || statusNote ? (
          <div className="meta">
            {e.app ? <span>{e.app}</span> : null}
            {statusNote}
          </div>
        ) : null}
      </div>
      {acts}
      {rawModal}
    </div>
  );
}

function History({ data, query }: { data: Data; query: string }) {
  const [limit, setLimit] = useState(PAGE);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? data.history.filter((h) => h.text.toLowerCase().includes(q) || (h.app ?? "").toLowerCase().includes(q)) : data.history;
  }, [data.history, query]);
  const groups = useMemo(() => groupByDay(filtered.slice(0, limit)), [filtered, limit]);
  const total = data.history.length;

  if (!data.history.length) {
    return (
      <Empty icon="mic" title="Nothing dictated yet">
        Hold <Keys shortcut={data.settings.dictateShortcut} /> in any app and say something. It shows up here.
      </Empty>
    );
  }
  if (!filtered.length) return <Empty icon="search" title="No matches" />;
  return (
    <>
      {groups.map((g) => (
        <div key={g.label}>
          <div className="day-label">{g.label}</div>
          <div className="hist-list">
            {g.items.map((e) => (
              <HistoryRow key={e.id} e={e} data={data} index={total - data.history.indexOf(e)} />
            ))}
          </div>
        </div>
      ))}
      {filtered.length > limit && (
        <div className="hist-more">
          <button className="btn ghost sm" onClick={() => setLimit((l) => l + PAGE)}>
            Show more
          </button>
        </div>
      )}
    </>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="search">
      <Icon name="search" />
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values);
  if (max === 0) return <div className="spark flat">No words in the last two weeks yet</div>;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${48 - (v / max) * 44}`).join(" ");
  return (
    <div className="spark">
      <svg viewBox="0 0 100 50" preserveAspectRatio="none">
        <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

const rangeOptions: { value: Range; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "all", label: "All time" }
];

// ------------------------------------------------------------ layouts

export function Home({ go }: { go: (p: Page) => void }) {
  const data = useBoot().data;
  const [range, setRange] = useState<Range>("week");
  const [query, setQuery] = useState("");
  const [trying, setTrying] = useState(false);
  const live = useLive();
  const s = useMemo(() => summarize(data, range), [data, range]);
  const g = greeting(data.settings.name);
  const sc = data.settings.dictateShortcut;
  const theme = data.settings.theme;
  void go;

  if (theme === "studio") return <StudioHome data={data} s={s} live={live} range={range} setRange={setRange} query={query} setQuery={setQuery} />;

  if (theme === "graphite") {
    const tiles: { label: string; value: string; icon: IconName; hue: string; change?: number | null; days?: boolean }[] = [
      { label: "Words dictated", value: fmtNum(s.words), icon: "text", hue: "var(--hue-1)", change: s.change },
      { label: "Average speed", value: s.wpm ? `${s.wpm} wpm` : "None yet", icon: "speed", hue: "var(--hue-2)" },
      { label: "Streak", value: String(s.streak), days: true, icon: "flame", hue: "var(--hue-3)" },
      { label: "Time saved", value: fmtDuration(s.savedMin), icon: "clock", hue: "var(--hue-4)" }
    ];
    return (
      <div className="page">
        <div className="home-top">
          <div>
            <h1>
              {g.part}
              {g.name ? <>, <em>{g.name}</em></> : null}
            </h1>
            <p>
              Hold <Keys shortcut={sc} /> anywhere to dictate.
            </p>
          </div>
          <Dropdown className="seg-dd" value={range} options={rangeOptions} onChange={setRange} />
        </div>
        <div className="stat-tiles">
          {tiles.map((t) => (
            <div className="stat-tile" key={t.label} style={{ ["--h" as string]: t.hue }}>
              <div className="ic">
                <Icon name={t.icon} />
              </div>
              <small>{t.label}</small>
              <b>
                {t.value}
                {t.days ? (
                  <>
                    {" "}
                    <Days n={s.streak} />
                  </>
                ) : null}
              </b>
              {t.change != null && t.change !== 0 ? <span className={`change ${t.change < 0 ? "down" : ""}`}>{t.change > 0 ? "+" : ""}{t.change}%</span> : null}
            </div>
          ))}
        </div>
        <ModelWarning />
        <TipCard />
        <div className="hist-head">
          <h2 className="section">History</h2>
          <SearchBox value={query} onChange={setQuery} placeholder="Search what you said" />
        </div>
        <History data={data} query={query} />
      </div>
    );
  }

  // Night Ink (default)
  return (
    <div className="page">
      <div className="home-top">
        <h1>
          {g.part}
          {g.name ? <>, <em>{g.name}</em></> : null}
        </h1>
        <div className="stat-chips">
          <span className="stat-chip" title="Days in a row">
            <Icon name="flame" />
            <b>{s.streak}</b> <Days n={1} /> streak
          </span>
          <span className="stat-chip" title="Words this week">
            <Icon name="text" />
            <b>{fmtNum(s.words)}</b> words
          </span>
          <span className="stat-chip" title="Average speaking speed">
            <Icon name="speed" />
            <b>{s.wpm || "0"}</b> wpm
          </span>
        </div>
      </div>
      <div className="hero">
        <div>
          <h3>
            Hold <Keys shortcut={sc} /> and speak in any app
          </h3>
          <p>
            Double tap to go hands-free. Press <kbd>Esc</kbd> to cancel.
          </p>
        </div>
        <button className="btn primary" onClick={() => setTrying((t) => !t)}>
          <Icon name={trying ? "x" : "mic"} />
          {trying ? "Close" : "Try it here"}
        </button>
      </div>
      {trying && <TryBox />}
      <ModelWarning />
      <TipCard />
      <div className="hist-head">
        <h2 className="section">History</h2>
        <SearchBox value={query} onChange={setQuery} placeholder="Search what you said" />
      </div>
      <History data={data} query={query} />
    </div>
  );
}

function StudioHome(p: { data: Data; s: Summary; live: string; range: Range; setRange: (r: Range) => void; query: string; setQuery: (q: string) => void }) {
  const { data, s, live } = p;
  const active = data.profiles.find((x) => x.id === data.settings.activeProfile);
  const bars = 12;
  return (
    <div className="studio-home">
      <div className="col">
        <div className="onair">
          <div>
            <div className={`lamp ${live === "live" ? "live" : ""}`}>
              <i />
              {live === "live" ? "ON AIR" : live === "writing" ? "WRITING" : "STANDBY"}
            </div>
            <h3>
              Hold <Keys shortcut={data.settings.dictateShortcut} /> to record
            </h3>
            <p>
              Double tap to lock. <kbd>Esc</kbd> drops the take.
            </p>
          </div>
          <div className="meter" aria-hidden>
            {Array.from({ length: bars }, (_, i) => (
              <i key={i} className={i < 4 ? "lit" : ""} style={{ height: [8, 13, 20, 15, 10, 7, 11, 8, 6, 7, 5, 4][i] * 1.6 }} />
            ))}
          </div>
        </div>
        <ModelWarning />
        <TipCard />
        <div className="hist-head">
          <h2 className="section">Takes</h2>
          <SearchBox value={p.query} onChange={p.setQuery} placeholder="Search takes" />
        </div>
        <History data={data} query={p.query} />
      </div>
      <aside className="side-stats">
        <Dropdown value={p.range} options={rangeOptions} onChange={p.setRange} />
        <div>
          <div className="label-sm">Words dictated</div>
          <div className="counter">{String(s.words).padStart(6, "0")}</div>
        </div>
        <div className="kv">
          <div>
            <div className="label-sm">Avg speed</div>
            <b>{s.wpm} wpm</b>
          </div>
          <div>
            <div className="label-sm">Streak</div>
            <b>
              {s.streak} <Days n={s.streak} short />
            </b>
          </div>
          <div>
            <div className="label-sm">Time saved</div>
            <b>{fmtDuration(s.savedMin)}</b>
          </div>
          <div>
            <div className="label-sm">Takes</div>
            <b>{fmtNum(s.dictations)}</b>
          </div>
        </div>
        <div>
          <div className="label-sm" style={{ marginBottom: 6 }}>
            Last 14 days
          </div>
          <Sparkline values={s.trend} />
        </div>
        <div>
          <div className="label-sm" style={{ marginBottom: 6 }}>
            On the mic
          </div>
          <div className="mic-card">
            <span className="avatar" style={{ ["--c" as string]: active?.color }}>
              <Icon name={(active?.icon as IconName) ?? "mic"} />
            </span>
            <span className="who">
              <b>{active?.name ?? (data.settings.name || "You")}</b>
              <small>{data.settings.voiceCheck ? "Voice check on" : "Voice check off"}</small>
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
}
