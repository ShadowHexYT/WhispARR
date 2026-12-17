import { useEffect, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api, refreshModels, useBoot, useEvent, useMicLevel, useModelState, type MicInfo, type Settings as S, type ThemeId } from "../lib/api";
import { Icon } from "../lib/icons";
import { Confirm, Dropdown, Meter, SetRow, ShortcutField, Switch, Range, toast } from "../components/ui";

export type SettingsSection = "general" | "speech" | "sound" | "appearance" | "system" | "privacy" | "about";

export const settingsSections: { id: SettingsSection; label: string }[] = [
  { id: "general", label: "Shortcuts and mic" },
  { id: "speech", label: "Speech model" },
  { id: "sound", label: "Sound and pill" },
  { id: "appearance", label: "Appearance" },
  { id: "system", label: "System" },
  { id: "privacy", label: "Data and privacy" },
  { id: "about", label: "About" }
];

const set = (patch: Partial<S>) => api.updateSettings(patch);

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="settings-group">
      {title ? <h3>{title}</h3> : null}
      <div className="card set-list">{children}</div>
    </div>
  );
}

// ------------------------------------------------------------ mic

export function MicPicker() {
  const s = useBoot().data.settings;
  const [mics, setMics] = useState<MicInfo[]>([]);
  const load = () => api.mics().then(setMics);
  useEffect(() => {
    load();
  }, []);
  const def = mics.find((m) => m.isDefault)?.name;
  return (
    <div className="row" style={{ width: 300 }}>
      <Dropdown
        className="grow"
        value={s.micDevice ?? ""}
        onChange={(v) => set({ micDevice: v || null })}
        options={[{ value: "", label: "System default", sub: def }, ...mics.map((m) => ({ value: m.name, label: m.name }))]}
      />
      <button className="iconbtn" title="Look for microphones again" onClick={load}>
        <Icon name="refresh" />
      </button>
    </div>
  );
}

export function MicTest() {
  const [on, setOn] = useState(false);
  const level = useMicLevel(on);
  useEffect(
    () => () => {
      if (on) api.listenStop().catch(() => {});
    },
    [on]
  );
  return (
    <div className="row">
      {on ? <Meter level={level} bars={12} /> : null}
      <button
        className="btn ghost sm"
        onClick={async () => {
          if (on) {
            setOn(false);
            await api.listenStop().catch(() => {});
          } else {
            await api.listenStart();
            setOn(true);
          }
        }}
      >
        {on ? "Stop" : "Test mic"}
      </button>
    </div>
  );
}

// ------------------------------------------------------------ models

export function ModelList({ compact }: { compact?: boolean }) {
  const { models, data, modelLoaded } = useBoot();
  useModelState();
  const [progress, setProgress] = useState<Record<string, number>>({});
  useEvent<{ id: string; received: number; total: number; done: boolean; error: string | null }>("model-download", (p) => {
    if (p.done) {
      setProgress((x) => {
        const n = { ...x };
        delete n[p.id];
        return n;
      });
      refreshModels();
      if (p.error) toast(p.error, true);
    } else {
      setProgress((x) => ({ ...x, [p.id]: p.total ? p.received / p.total : 0 }));
    }
  });
  const shown = compact ? models.filter((m) => ["base.en", "small.en", "large-v3-turbo"].includes(m.id)) : models;
  return (
    <div className="card">
      {shown.map((m) => {
        const active = data.settings.model === m.id;
        const dl = progress[m.id];
        return (
          <div className="model-row" key={m.id}>
            <div className="txt">
              <div className="row" style={{ gap: 8 }}>
                <b>{m.name}</b>
                {m.id === "base.en" ? <span className="badge">Recommended</span> : null}
                {active && m.installed ? (
                  <span className="badge" style={{ ["--c" as string]: "var(--good)" }}>
                    {modelLoaded === m.id ? "In use" : "Loading"}
                  </span>
                ) : null}
              </div>
              <small>
                {m.blurb}, {m.sizeMb} MB{m.englishOnly ? ", English only" : ""}
              </small>
            </div>
            {dl !== undefined ? (
              <div className="progress">
                <i style={{ width: `${Math.round(dl * 100)}%` }} />
              </div>
            ) : m.installed ? (
              active ? null : (
                <>
                  <button className="btn ghost sm" onClick={() => set({ model: m.id })}>
                    Use
                  </button>
                  {!compact && (
                    <button className="iconbtn danger" title="Delete download" onClick={() => api.deleteModel(m.id)}>
                      <Icon name="trash" />
                    </button>
                  )}
                </>
              )
            ) : (
              <button
                className={`btn ${active ? "primary" : "ghost"} sm`}
                onClick={() => {
                  setProgress((x) => ({ ...x, [m.id]: 0 }));
                  api.downloadModel(m.id).catch(() => {});
                  if (!active && compact) set({ model: m.id });
                }}
              >
                <Icon name="download" />
                Download
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

const languages = [
  ["en", "English"], ["auto", "Detect automatically"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["it", "Italian"],
  ["pt", "Portuguese"], ["nl", "Dutch"], ["ja", "Japanese"], ["ko", "Korean"], ["zh", "Chinese"], ["ru", "Russian"], ["hi", "Hindi"],
  ["ar", "Arabic"], ["pl", "Polish"], ["sv", "Swedish"], ["tr", "Turkish"], ["uk", "Ukrainian"]
] as const;

// ------------------------------------------------------------ theme swatches

const themeLook: Record<ThemeId, { bg: string; side: string; text: string; acc: string }> = {
  ink: { bg: "#151412", side: "#1c1a17", text: "#efe9dd", acc: "#c9b98f" },
  studio: { bg: "#0b0b0c", side: "#121214", text: "#ececec", acc: "#ffb547" },
  graphite: { bg: "#16171a", side: "#0f1012", text: "#f0f1f3", acc: "#a3e3c4" }
};

function ThemeSwatch({ id }: { id: ThemeId }) {
  const t = themeLook[id];
  return (
    <span className="theme-swatch" style={{ background: t.bg }}>
      <i className="tb" style={{ background: t.side }}>
        <b style={{ background: t.acc }} />
        <b style={{ background: t.text, opacity: 0.5 }} />
        <b style={{ background: t.text, opacity: 0.5 }} />
      </i>
      <i style={{ padding: "5px 4px", display: "flex", flexDirection: "column", gap: 3 }}>
        <b style={{ display: "block", height: 3, width: "70%", background: t.text, borderRadius: 2 }} />
        <b style={{ display: "block", height: 2, width: "90%", background: t.text, opacity: 0.35, borderRadius: 2 }} />
        <b style={{ display: "block", height: 2, width: "60%", background: t.text, opacity: 0.35, borderRadius: 2 }} />
      </i>
    </span>
  );
}

export const themeOptions = [
  { value: "ink" as ThemeId, label: "Night Ink", sub: "Warm and quiet, serif headings", icon: <ThemeSwatch id="ink" /> },
  { value: "studio" as ThemeId, label: "Studio", sub: "Recording booth, amber meters", icon: <ThemeSwatch id="studio" /> },
  { value: "graphite" as ThemeId, label: "Graphite", sub: "Crisp, mint, stat tiles", icon: <ThemeSwatch id="graphite" /> }
];

// ------------------------------------------------------------ page

export function Settings(props: { section: SettingsSection; update: Update | null; onCheckedUpdate: (u: Update | null) => void; onInstall: () => void; installing: boolean }) {
  const { data, platform, version } = useBoot();
  const s = data.settings;
  const [confirm, setConfirm] = useState<null | "history" | "reset">(null);
  const [checking, setChecking] = useState(false);
  const section = settingsSections.find((x) => x.id === props.section)!;
  const mac = platform === "mac";

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{section.label}</h1>
        </div>
      </div>

      {props.section === "general" && (
        <>
          <Group title="Shortcuts">
            <SetRow title="Dictate" sub="Hold to talk, let go to type. Tap twice quickly to go hands-free.">
              <ShortcutField value={s.dictateShortcut} onChange={(v) => v && set({ dictateShortcut: v })} />
            </SetRow>
            <SetRow title="Hands-free" sub="Starts listening without holding anything. Press again to finish.">
              <ShortcutField value={s.handsFreeShortcut} allowClear onChange={(v) => set({ handsFreeShortcut: v })} />
            </SetRow>
            <SetRow title="Paste last dictation" sub="Types your most recent dictation again.">
              <ShortcutField value={s.pasteLastShortcut} allowClear onChange={(v) => set({ pasteLastShortcut: v })} />
            </SetRow>
            <SetRow title="Cancel" sub="While WhispARR is listening.">
              <kbd>Esc</kbd>
            </SetRow>
          </Group>
          <Group title="Microphone">
            <SetRow title="Input" sub="Pick the mic you talk into.">
              <MicPicker />
            </SetRow>
            <SetRow title="Check your level" sub="Talk normally; the bars should reach about halfway.">
              <MicTest />
            </SetRow>
          </Group>
          <Group title="Writing">
            <SetRow title="Smart formatting" sub={"Capitals, “new line”, “new paragraph”, bullets and numbered lists."}>
              <Switch on={s.smartFormatting} onChange={(v) => set({ smartFormatting: v })} />
            </SetRow>
            <SetRow title="Spoken punctuation" sub={"Say “comma” or “question mark” to type it."}>
              <Switch on={s.spokenPunctuation} onChange={(v) => set({ spokenPunctuation: v })} />
            </SetRow>
            <SetRow title="Mask swear words" sub="Keeps the first letter, stars the rest.">
              <Switch on={s.filterProfanity} onChange={(v) => set({ filterProfanity: v })} />
            </SetRow>
          </Group>
        </>
      )}

      {props.section === "speech" && (
        <>
          <Group title="Language">
            <SetRow title="You speak" sub="English-only models always use English. Pick a multilingual model for other languages.">
              <Dropdown value={s.language} onChange={(v) => set({ language: v })} options={languages.map(([value, label]) => ({ value, label }))} />
            </SetRow>
          </Group>
          <Group title="Speed">
            <SetRow
              title="Use the graphics card"
              sub={`About ten times faster when this ${mac ? "Mac" : "PC"} has one. Turn it off if dictation fails or games stutter while you talk; WhispARR then uses the processor.`}
            >
              <Switch on={s.useGpu} onChange={(v) => set({ useGpu: v })} />
            </SetRow>
          </Group>
          <div className="settings-group">
            <h3>Models</h3>
            <p className="muted" style={{ margin: "0 0 10px 4px", fontSize: 13 }}>
              Everything runs on this {mac ? "Mac" : "PC"}. Bigger models are more accurate and a little slower.
            </p>
            <ModelList />
          </div>
        </>
      )}

      {props.section === "sound" && (
        <>
          <Group title="Sounds">
            <SetRow title="Start and stop sounds" sub="A soft click when WhispARR starts and stops listening.">
              <Switch on={s.sounds} onChange={(v) => set({ sounds: v })} />
            </SetRow>
            {s.sounds && (
              <SetRow title="Volume">
                <Range value={s.soundVolume} onChange={(v) => set({ soundVolume: v })} />
              </SetRow>
            )}
            <SetRow title="Lower other audio while I talk" sub="Turns music and videos down during dictation, then back up.">
              <Switch on={s.duckAudio} onChange={(v) => set({ duckAudio: v })} />
            </SetRow>
            {s.duckAudio && (
              <SetRow title="Lower to" sub={`${Math.round(s.duckLevel * 100)}% of full volume`}>
                <Range value={s.duckLevel} min={0} max={0.6} onChange={(v) => set({ duckLevel: v })} />
              </SetRow>
            )}
          </Group>
          <Group title="Pill">
            <SetRow title="Always show the pill" sub="Off: the pill only appears while you hold the shortcut. On: a small bar stays on screen that you can click to start hands-free.">
              <Switch on={s.pillAlways} onChange={(v) => set({ pillAlways: v })} />
            </SetRow>
            <SetRow title="Position">
              <Dropdown
                value={s.pillPosition}
                onChange={(v) => set({ pillPosition: v })}
                options={[
                  { value: "bottom", label: "Bottom of the screen" },
                  { value: "top", label: "Top of the screen" }
                ]}
              />
            </SetRow>
          </Group>
        </>
      )}

      {props.section === "appearance" && (
        <Group>
          <SetRow title="Theme" sub="Each theme changes the whole layout, not just the colours.">
            <Dropdown value={s.theme} onChange={(v) => set({ theme: v })} options={themeOptions} width={280} />
          </SetRow>
          <SetRow title="Mode">
            <Dropdown
              value={s.appearance}
              onChange={(v) => set({ appearance: v })}
              options={[
                { value: "dark", label: "Dark", icon: <Icon name="moon" /> },
                { value: "light", label: "Light", icon: <Icon name="sun" /> },
                { value: "system", label: "Match system", icon: <Icon name="refresh" /> }
              ]}
            />
          </SetRow>
          <SetRow title="Your name" sub="Used in the greeting on Home.">
            <input className="input" style={{ width: 240 }} defaultValue={s.name} onBlur={(e) => e.target.value !== s.name && set({ name: e.target.value.trim() })} placeholder="Your name" />
          </SetRow>
        </Group>
      )}

      {props.section === "system" && (
        <>
          <Group>
            <SetRow title="Start with your computer" sub="WhispARR starts in the tray, ready to listen.">
              <Switch on={s.launchAtLogin} onChange={(v) => set({ launchAtLogin: v })} />
            </SetRow>
            <SetRow title="Closing the window keeps WhispARR running" sub="Your shortcut keeps working. Quit from the tray icon.">
              <Switch on={s.closeToTray} onChange={(v) => set({ closeToTray: v })} />
            </SetRow>
          </Group>
          <Group title="Clipboard">
            <SetRow title="Leave dictations on the clipboard" sub="Off puts back whatever you had copied before.">
              <Switch on={s.keepInClipboard} onChange={(v) => set({ keepInClipboard: v })} />
            </SetRow>
            {!mac && (
              <SetRow title="Show dictations in clipboard history" sub="Lets Windows + V list them.">
                <Switch on={s.clipboardHistory} onChange={(v) => set({ clipboardHistory: v })} />
              </SetRow>
            )}
          </Group>
          {mac && (
            <Group title="Permissions">
              <SetRow title="Accessibility" sub="Needed for the shortcut and for typing into other apps.">
                <button className="btn ghost sm" onClick={() => api.openPermission("accessibility")}>
                  Open settings
                </button>
              </SetRow>
              <SetRow title="Microphone">
                <button className="btn ghost sm" onClick={() => api.openPermission("microphone")}>
                  Open settings
                </button>
              </SetRow>
            </Group>
          )}
        </>
      )}

      {props.section === "privacy" && (
        <>
          <Group title="History">
            <SetRow title="Keep history" sub="Stored only on this computer.">
              <Dropdown
                value={s.historyRetention}
                onChange={(v) => set({ historyRetention: v })}
                options={[
                  { value: "forever", label: "Forever" },
                  { value: "30d", label: "30 days" },
                  { value: "7d", label: "7 days" },
                  { value: "never", label: "Don't keep history" }
                ]}
              />
            </SetRow>
            <SetRow title="Keep recordings for retry" sub="Saves the audio of your last 20 dictations so you can transcribe them again.">
              <Switch on={s.keepAudio} onChange={(v) => set({ keepAudio: v })} />
            </SetRow>
            <SetRow title="Clear history" sub={`${data.history.length.toLocaleString()} dictations saved.`}>
              <button className="btn danger sm" onClick={() => setConfirm("history")} disabled={!data.history.length}>
                Clear
              </button>
            </SetRow>
          </Group>
          <Group title="Your data">
            <SetRow title="Nothing leaves this computer" sub="No account, no cloud, no analytics. The only network use is downloading models and checking for updates.">
              <Icon name="shield" style={{ color: "var(--good)", fontSize: 20 }} />
            </SetRow>
            <SetRow title="Export" sub="Saves history, dictionary, snippets and settings as a JSON file in Downloads.">
              <button
                className="btn ghost sm"
                onClick={() =>
                  api
                    .exportData()
                    .then((p) => toast(`Saved to ${p}`))
                    .catch((e) => toast(String(e), true))
                }
              >
                Export
              </button>
            </SetRow>
            <SetRow title="Start over" sub="Deletes everything and runs setup again. Downloaded models stay.">
              <button className="btn danger sm" onClick={() => setConfirm("reset")}>
                Reset WhispARR
              </button>
            </SetRow>
          </Group>
        </>
      )}

      {props.section === "about" && (
        <Group>
          <SetRow title={`WhispARR ${version}`} sub="Local push-to-talk dictation for Windows and macOS.">
            {props.update ? (
              <button className="btn primary sm" onClick={props.onInstall} disabled={props.installing}>
                {props.installing ? "Installing..." : `Install ${props.update.version}`}
              </button>
            ) : (
              <button
                className="btn ghost sm"
                disabled={checking}
                onClick={async () => {
                  setChecking(true);
                  try {
                    const u = await check({ headers: { "Cache-Control": "no-cache" }, timeout: 15000 });
                    props.onCheckedUpdate(u);
                    toast(u ? `Version ${u.version} is ready` : "You're on the latest version");
                  } catch (e) {
                    toast(`Couldn't check: ${e}`, true);
                  }
                  setChecking(false);
                }}
              >
                {checking ? "Checking..." : "Check for updates"}
              </button>
            )}
          </SetRow>
          <SetRow title="Install updates automatically" sub="Checks quietly and offers new versions in the sidebar.">
            <Switch on={s.autoUpdate} onChange={(v) => set({ autoUpdate: v })} />
          </SetRow>
          <SetRow title="Release notes and source">
            <button className="btn ghost sm" onClick={() => openUrl("https://github.com/ShadowHexYT/WhispARR/releases")}>
              Open on GitHub
            </button>
          </SetRow>
          <SetRow title="Quit WhispARR" sub="Stops listening for your shortcut until you open it again.">
            <button className="btn danger sm" onClick={() => api.quit()}>
              <Icon name="power" />
              Quit
            </button>
          </SetRow>
        </Group>
      )}

      {confirm === "history" && (
        <Confirm title="Clear all history?" body="Every saved dictation and recording is deleted. Stats stay." confirm="Clear history" onConfirm={() => api.clearHistory().then(() => toast("History cleared"))} onClose={() => setConfirm(null)} />
      )}
      {confirm === "reset" && (
        <Confirm title="Reset WhispARR?" body="Deletes history, dictionary, snippets, profiles and settings, then opens setup." confirm="Reset everything" onConfirm={() => api.resetAll()} onClose={() => setConfirm(null)} />
      )}
    </div>
  );
}
