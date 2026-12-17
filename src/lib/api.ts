import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState, useSyncExternalStore } from "react";

export type Shortcut = {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  fnKey: boolean;
  key: number | null;
  keyLabel?: string | null;
};

export type ThemeId = "ink" | "studio" | "graphite";
export type StyleId = "formal" | "casual" | "very-casual" | "code";

export type Settings = {
  name: string;
  theme: ThemeId;
  appearance: "dark" | "light" | "system";
  onboardingDone: boolean;
  dictateShortcut: Shortcut;
  handsFreeShortcut: Shortcut | null;
  pasteLastShortcut: Shortcut | null;
  micDevice: string | null;
  model: string;
  language: string;
  useGpu: boolean;
  sounds: boolean;
  soundVolume: number;
  pillAlways: boolean;
  pillPosition: "bottom" | "top";
  duckAudio: boolean;
  duckLevel: number;
  keepInClipboard: boolean;
  clipboardHistory: boolean;
  launchAtLogin: boolean;
  closeToTray: boolean;
  smartFormatting: boolean;
  spokenPunctuation: boolean;
  filterProfanity: boolean;
  voiceCheck: boolean;
  voiceStrictness: "relaxed" | "balanced" | "strict";
  activeProfile: string | null;
  historyRetention: "forever" | "30d" | "7d" | "never";
  keepAudio: boolean;
  autoUpdate: boolean;
  tipsDismissed: string[];
  retro: boolean;
  devUnlocked: boolean;
};

export type HistoryEntry = {
  id: string;
  text: string;
  raw: string;
  app: string | null;
  at: string;
  durationMs: number;
  words: number;
  profileId: string | null;
  status: "pasted" | "copied" | "rejected" | "failed";
  voiceScore: number | null;
  hasAudio: boolean;
};

export type DictionaryEntry = { id: string; term: string; replacement: string | null; createdAt: string };
export type Snippet = { id: string; cue: string; text: string; createdAt: string; uses: number };
export type StyleCategory = { id: string; name: string; style: StyleId; apps: string[] };
export type VoiceProfile = {
  id: string;
  name: string;
  icon: string;
  color: string;
  createdAt: string;
  samples: number;
  print: number[];
};
export type DayStat = { words: number; dictations: number; speakingMs: number };

export type Data = {
  version: number;
  settings: Settings;
  history: HistoryEntry[];
  dictionary: DictionaryEntry[];
  snippets: Snippet[];
  styles: StyleCategory[];
  profiles: VoiceProfile[];
  stats: Record<string, Record<string, DayStat>>;
  seenApps: string[];
  importedV1: boolean;
};

export type ModelInfo = {
  id: string;
  name: string;
  blurb: string;
  sizeMb: number;
  englishOnly: boolean;
  installed: boolean;
};

export type MicInfo = { name: string; isDefault: boolean };

export type Boot = {
  data: Data;
  platform: "windows" | "mac";
  version: string;
  models: ModelInfo[];
  modelLoaded: string | null;
  hotkeyPermission: boolean;
  v1Found: boolean;
};

export type Captured = {
  mods: { ctrl: boolean; alt: boolean; shift: boolean; meta: boolean; fnKey: boolean };
  key: number | null;
  keyLabel: string | null;
  done: boolean;
};

// ------------------------------------------------------------- tiny global store

let current: Boot | null = null;
const subs = new Set<() => void>();
function set(next: Boot) {
  current = next;
  subs.forEach((f) => f());
}
function setData(data: Data) {
  if (current) set({ ...current, data });
}

export async function loadBoot() {
  const b = await invoke<Boot>("boot");
  set(b);
  listen<Data>("data", (e) => setData(e.payload));
  listen<{ loading: boolean; model: string | null; error?: string | null }>("model-state", (e) => {
    if (!current) return;
    set({ ...current, modelLoaded: e.payload.loading ? null : e.payload.model });
    modelState.loading = e.payload.loading;
    modelState.error = e.payload.error ?? null;
    modelSubs.forEach((f) => f());
  });
  return b;
}

export const modelState = { loading: false, error: null as string | null };
const modelSubs = new Set<() => void>();
export function useModelState() {
  return useSyncExternalStore(
    (f) => {
      modelSubs.add(f);
      return () => modelSubs.delete(f);
    },
    () => `${modelState.loading}|${modelState.error ?? ""}`
  );
}

export function useBoot(): Boot {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => current as Boot
  );
}

export function useData() {
  return useBoot().data;
}

export async function refreshModels() {
  if (!current) return;
  const models = await invoke<ModelInfo[]>("models_list");
  set({ ...current, models });
}

async function mutate(cmd: string, args?: Record<string, unknown>) {
  const data = await invoke<Data>(cmd, args);
  setData(data);
  return data;
}

export const api = {
  updateSettings: (patch: Partial<Settings>) => mutate("update_settings", { patch }),
  saveDictionary: (entry: DictionaryEntry) => mutate("dictionary_save", { entry }),
  deleteDictionary: (id: string) => mutate("dictionary_delete", { id }),
  saveSnippet: (snippet: Snippet) => mutate("snippet_save", { snippet }),
  deleteSnippet: (id: string) => mutate("snippet_delete", { id }),
  saveStyles: (styles: StyleCategory[]) => mutate("styles_save", { styles }),
  stylePreview: (text: string, style: string) => invoke<string>("style_preview", { text, style }),
  deleteHistory: (id: string) => mutate("history_delete", { id }),
  clearHistory: () => mutate("history_clear"),
  retryHistory: (id: string) => invoke<string>("history_retry", { id }),
  copy: (text: string) => invoke("copy_text", { text }),
  saveProfile: (profile: VoiceProfile) => mutate("profile_save", { profile }),
  deleteProfile: (id: string) => mutate("profile_delete", { id }),
  resetVoice: (id: string) => mutate("profile_reset_voice", { id }),
  listenStart: () => invoke("listen_start"),
  listenStop: (profileId?: string) =>
    invoke<{ ok: boolean; message: string; samples: number; matchScore: number | null }>("listen_stop", {
      profileId: profileId ?? null
    }),
  downloadModel: (id: string) => invoke("model_download", { id }),
  deleteModel: async (id: string) => {
    await invoke("model_delete", { id });
    await refreshModels();
  },
  loadModel: () => invoke("model_load"),
  mics: () => invoke<MicInfo[]>("mics_list"),
  captureShortcut: (on: boolean) => invoke("shortcut_capture", { on }),
  setPaused: (paused: boolean) => invoke("set_paused", { paused }),
  hotkeyPermission: () => invoke<boolean>("hotkey_permission"),
  openPermission: (kind: "microphone" | "accessibility" | "input") => invoke("open_permission", { kind }),
  importV1: () => invoke<{ dictionary: number; profiles: number; history: number; model: boolean }>("import_v1"),
  exportData: () => invoke<string>("export_data"),
  resetAll: () => mutate("reset_all"),
  diagnostics: () => invoke<Record<string, unknown>>("diagnostics"),
  pillPreview: (phase: string, message?: string) => invoke("pill_preview", { phase, message: message ?? null }),
  quit: () => invoke("quit")
};

export function useEvent<T>(name: string, handler: (payload: T) => void, deps: unknown[] = []) {
  useEffect(() => {
    let off: (() => void) | undefined;
    let dead = false;
    listen<T>(name, (e) => handler(e.payload)).then((u) => {
      if (dead) u();
      else off = u;
    });
    return () => {
      dead = true;
      off?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Live mic level (0..1-ish RMS) while the backend is listening. */
export function useMicLevel(active: boolean) {
  const [level, setLevel] = useState(0);
  useEvent<number>("mic-level", (v) => active && setLevel(v), [active]);
  useEffect(() => {
    if (!active) setLevel(0);
  }, [active]);
  return level;
}

export const uid = () => crypto.randomUUID();

export function shortcutParts(s: Shortcut | null | undefined, platform: "windows" | "mac"): string[] {
  if (!s) return [];
  const mac = platform === "mac";
  const parts: string[] = [];
  if (s.fnKey) parts.push("Fn");
  if (s.ctrl) parts.push(mac ? "Control" : "Ctrl");
  if (s.alt) parts.push(mac ? "Option" : "Alt");
  if (s.shift) parts.push("Shift");
  if (s.meta) parts.push(mac ? "Command" : "Win");
  if (s.keyLabel) parts.push(s.keyLabel);
  return parts;
}
