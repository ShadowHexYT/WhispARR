import type { Data, DayStat, HistoryEntry } from "./api";

export type Range = "week" | "month" | "all";

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function profileDays(data: Data): Record<string, DayStat> {
  const key = data.settings.activeProfile ?? "";
  return data.stats[key] ?? {};
}

export type Summary = {
  words: number;
  dictations: number;
  wpm: number;
  streak: number;
  savedMin: number;
  /** Words per day for the last 14 days, oldest first. */
  trend: number[];
  /** Percent change in words vs the previous period, or null. */
  change: number | null;
};

const TYPING_WPM = 40;

export function summarize(data: Data, range: Range): Summary {
  const days = profileDays(data);
  const now = new Date();
  const span = range === "week" ? 7 : range === "month" ? 30 : Infinity;
  let words = 0;
  let dictations = 0;
  let ms = 0;
  let prevWords = 0;
  for (const [k, v] of Object.entries(days)) {
    const age = Math.floor((+startOfDay(now) - +startOfDay(new Date(k + "T00:00:00"))) / 86400000);
    if (age < span) {
      words += v.words;
      dictations += v.dictations;
      ms += v.speakingMs;
    } else if (span !== Infinity && age < span * 2) {
      prevWords += v.words;
    }
  }
  // Streak: consecutive days with at least one dictation, ending today or yesterday.
  let streak = 0;
  const cursor = new Date(now);
  if (!days[dayKey(cursor)]?.dictations) cursor.setDate(cursor.getDate() - 1);
  while (days[dayKey(cursor)]?.dictations) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  const trend: number[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    trend.push(days[dayKey(d)]?.words ?? 0);
  }
  const minutes = ms / 60000;
  const wpm = minutes > 0.05 ? Math.round(words / minutes) : 0;
  const savedMin = Math.max(0, words / TYPING_WPM - minutes);
  const change = span !== Infinity && prevWords > 0 ? Math.round(((words - prevWords) / prevWords) * 100) : null;
  return { words, dictations, wpm, streak, savedMin, trend, change };
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function fmtNum(n: number) {
  return n.toLocaleString();
}

export function fmtDuration(min: number) {
  if (min < 1) return `${Math.round(min * 60)}s`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function fmtClock(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function groupByDay(entries: HistoryEntry[]) {
  const groups: { label: string; items: HistoryEntry[] }[] = [];
  const today = startOfDay(new Date());
  for (const e of entries) {
    const d = startOfDay(new Date(e.at));
    const diff = Math.round((+today - +d) / 86400000);
    const label =
      diff === 0
        ? "Today"
        : diff === 1
          ? "Yesterday"
          : diff < 7
            ? d.toLocaleDateString([], { weekday: "long" })
            : d.toLocaleDateString([], { month: "long", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(e);
    else groups.push({ label, items: [e] });
  }
  return groups;
}

export function greeting(name: string) {
  const h = new Date().getHours();
  const now = new Date();
  if (now.getMonth() === 8 && now.getDate() === 19) return { part: "Ahoy", name: name.trim() };
  const part = h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return { part, name: name.trim() };
}

/** Which style category an app falls into, for history icons. */
export function categoryFor(data: Data, app: string | null) {
  if (!app) return null;
  const a = app.toLowerCase();
  const matches = (x: string) => {
    const e = x.toLowerCase();
    return !!e && (a === e || a.includes(e) || (e.length > 4 && e.includes(a)));
  };
  return data.styles.find((c) => c.apps.some((x) => x.toLowerCase() === a)) ?? data.styles.find((c) => c.apps.some(matches)) ?? null;
}
