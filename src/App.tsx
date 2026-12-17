import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { useBoot, useEvent } from "./lib/api";
import { useApplyTheme } from "./lib/theme";
import { Ghost, Icon, type IconName } from "./lib/icons";
import { Menu, Toasts, toast } from "./components/ui";
import { Home } from "./pages/Home";
import { Dictionary } from "./pages/Dictionary";
import { Snippets } from "./pages/Snippets";
import { StylePage } from "./pages/Style";
import { Profiles } from "./pages/Profiles";
import { Settings, settingsSections, type SettingsSection } from "./pages/Settings";
import { Help } from "./pages/Help";
import { Onboarding } from "./components/Onboarding";
import { Tour } from "./components/Tour";
import { api } from "./lib/api";
import { Developer } from "./pages/Developer";
import { EggHost, fireEgg } from "./eggs/Eggs";
import { sfx } from "./eggs/sfx";

export type Page = "home" | "dictionary" | "snippets" | "style" | "profiles" | "settings" | "help" | "developer";

const nav: { id: Page; label: string; icon: IconName; group?: string }[] = [
  { id: "home", label: "Home", icon: "home" },
  { id: "dictionary", label: "Dictionary", icon: "book", group: "Personalize" },
  { id: "snippets", label: "Snippets", icon: "bolt" },
  { id: "style", label: "Style", icon: "pen" },
  { id: "profiles", label: "Voice profiles", icon: "users" }
];

function TitleBar({ paused }: { paused: boolean }) {
  const { platform } = useBoot();
  const win = getCurrentWindow();
  const [max, setMax] = useState(false);
  useEffect(() => {
    win.isMaximized().then(setMax);
    const un = win.onResized(() => win.isMaximized().then(setMax));
    return () => {
      un.then((f) => f());
    };
  }, [win]);
  return (
    <div className={`titlebar ${platform}`} data-tauri-drag-region>
      <div className="title" data-tauri-drag-region />
      {paused && (
        <button className="paused-flag" onClick={() => api.setPaused(false)} title="Resume dictation">
          <Icon name="pause" /> Dictation paused
        </button>
      )}
      {platform === "windows" && (
        <>
          <button className="winbtn" onClick={() => win.minimize()} title="Minimize">
            <Icon name="minimize" />
          </button>
          <button className="winbtn" onClick={() => win.toggleMaximize()} title={max ? "Restore" : "Maximize"}>
            <Icon name={max ? "restore" : "maximize"} />
          </button>
          <button className="winbtn close" onClick={() => win.close()} title="Close">
            <Icon name="close" />
          </button>
        </>
      )}
    </div>
  );
}

function ProfileSwitch({ go }: { go: (p: Page) => void }) {
  const data = useBoot().data;
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const active = data.profiles.find((p) => p.id === data.settings.activeProfile);
  const name = active?.name ?? (data.settings.name || "You");
  const sub = data.settings.voiceCheck && active?.samples ? "Voice check on" : active ? `${active.samples} voice samples` : "No voice profile";
  return (
    <>
      <button ref={btn} className="profile-switch" onClick={() => setOpen((o) => !o)} title={name} data-tour="profile">
        <span className="avatar" style={{ ["--c" as string]: active?.color }}>
          <Icon name={(active?.icon as IconName) ?? "user"} />
        </span>
        <span className="who">
          <b>{name}</b>
          <small>{sub}</small>
        </span>
        <Icon name="down" />
      </button>
      {open && (
        <Menu anchor={btn.current} onClose={() => setOpen(false)} width={220}>
          {data.profiles.map((p) => (
            <button
              key={p.id}
              className="dd-item"
              onClick={() => {
                api.updateSettings({ activeProfile: p.id });
                setOpen(false);
              }}
            >
              <span className="avatar" style={{ ["--c" as string]: p.color, width: 22, height: 22, fontSize: 12 }}>
                <Icon name={p.icon as IconName} />
              </span>
              {p.name}
              {p.id === data.settings.activeProfile ? <Icon name="check" className="check" /> : null}
            </button>
          ))}
          {data.profiles.length ? <div className="dd-sep" /> : null}
          <button
            className="dd-item"
            onClick={() => {
              setOpen(false);
              go("profiles");
            }}
          >
            <Icon name="users" />
            Manage voice profiles
          </button>
        </Menu>
      )}
    </>
  );
}

function RailTip({ label, children }: { label: string; children: React.ReactElement }) {
  // Hover label for the icon rail. Other layouts show labels already.
  const theme = useBoot().data.settings.theme;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  if (theme !== "studio") return children;
  return (
    <div
      onMouseEnter={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        setPos({ x: r.right + 10, y: r.top + r.height / 2 - 14 });
      }}
      onMouseLeave={() => setPos(null)}
    >
      {children}
      {pos && (
        <div className="rail-tip" style={{ left: pos.x, top: pos.y }}>
          {label}
        </div>
      )}
    </div>
  );
}

function SettingsNav({ page, section, go, setSection }: { page: Page; section: SettingsSection; go: (p: Page) => void; setSection: (s: SettingsSection) => void }) {
  const theme = useBoot().data.settings.theme;
  const [fly, setFly] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<number>(0);
  const on = page === "settings";
  const button = (
    <button className={`nav ${on ? "on" : ""}`} onClick={() => go("settings")} data-tour="settings">
      <Icon name="gear" />
      <span>Settings</span>
    </button>
  );
  if (theme === "studio") {
    // Icon rail: sub-pages pop out on hover.
    return (
      <div
        onMouseEnter={(e) => {
          clearTimeout(timer.current);
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          setFly({ x: r.right + 8, y: Math.min(r.top - 8, window.innerHeight - 290) });
        }}
        onMouseLeave={() => {
          timer.current = window.setTimeout(() => setFly(null), 160);
        }}
      >
        {button}
        {fly && (
          <div className="rail-flyout" style={{ left: fly.x, top: fly.y }} onMouseEnter={() => clearTimeout(timer.current)}>
            <div className="fly-title">Settings</div>
            {settingsSections.map((s) => (
              <button
                key={s.id}
                className={on && section === s.id ? "on" : ""}
                onClick={() => {
                  setSection(s.id);
                  go("settings");
                  setFly(null);
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <>
      {button}
      {on && (
        <div className="subnav">
          {settingsSections.map((s) => (
            <button key={s.id} className={section === s.id ? "on" : ""} onClick={() => setSection(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export default function App() {
  const boot = useBoot();
  const data = boot.data;
  useApplyTheme(data);
  const [page, setPage] = useState<Page>("home");
  const [section, setSection] = useState<SettingsSection>("general");
  const [paused, setPaused] = useState(false);
  const [update, setUpdate] = useState<Update | null>(null);
  const [installing, setInstalling] = useState(false);
  const [tour, setTour] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const [poke, setPoke] = useState(0);
  const pokes = useRef(0);
  const pokeTimer = useRef(0);

  // Click the ghost 10 times to unlock the developer tools.
  const onMark = () => {
    setPoke((p) => p + 1);
    if (data.settings.devUnlocked) return;
    clearTimeout(pokeTimer.current);
    pokeTimer.current = window.setTimeout(() => (pokes.current = 0), 2500);
    pokes.current += 1;
    sfx.tick(pokes.current);
    if (pokes.current >= 10) {
      pokes.current = 0;
      api.updateSettings({ devUnlocked: true });
      fireEgg("unlock");
    }
  };

  useEvent<boolean>("paused", setPaused);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [page, section]);

  // Quiet update check 8 s after start, then every hour. Dev builds never check (installing would replace the real app).
  useEffect(() => {
    if (!data.settings.autoUpdate || import.meta.env.DEV) return;
    const run = () =>
      check({ headers: { "Cache-Control": "no-cache" }, timeout: 15000 })
        .then((u) => u && setUpdate(u))
        .catch(() => {});
    const first = setTimeout(run, 8000);
    const every = setInterval(run, 3600 * 1000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [data.settings.autoUpdate]);

  const installUpdate = async () => {
    if (!update) return;
    setInstalling(true);
    try {
      await update.downloadAndInstall();
      await relaunch();
    } catch (e) {
      toast(`Update failed: ${e}`, true);
      setInstalling(false);
    }
  };

  const go = (p: Page) => setPage(p);
  const counts: Partial<Record<Page, number>> = { dictionary: data.dictionary.length, snippets: data.snippets.length };

  if (!data.settings.onboardingDone) {
    return (
      <div className="app">
        <TitleBar paused={false} />
        <Onboarding
          onDone={() => {
            setPage("home");
            setTour(true);
          }}
        />
        <EggHost />
        <Toasts />
      </div>
    );
  }

  return (
    <div className="app">
      <TitleBar paused={paused} />
      <div className="body">
        <aside className="side">
          <div className="brand">
            <button className={`mark ${poke % 2 ? "poke" : poke ? "poke" : ""}`} key={poke} onClick={onMark} aria-label="WhispARR">
              <Ghost />
            </button>
            <span className="name">WhispARR</span>
          </div>
          <div className="nav-scroll">
            {nav.map((n) => (
              <div key={n.id} style={{ display: "contents" }}>
                {n.group && data.settings.theme === "graphite" ? <div className="nav-group">{n.group}</div> : null}
                <RailTip label={n.label}>
                  <button className={`nav ${page === n.id ? "on" : ""}`} onClick={() => go(n.id)} data-tour={n.id}>
                    <Icon name={n.icon} />
                    <span>{n.label}</span>
                    {counts[n.id] ? <span className="count">{counts[n.id]}</span> : null}
                  </button>
                </RailTip>
              </div>
            ))}
          </div>
          {data.settings.devUnlocked && (
            <RailTip label="Captain's quarters">
              <button className={`nav ${page === "developer" ? "on" : ""}`} onClick={() => go("developer")}>
                <Icon name="code" />
                <span>Developer</span>
              </button>
            </RailTip>
          )}
          <div className="spacer" />
          <div className="side-foot">
            {update && (
              <RailTip label={`Update to ${update.version}`}>
                <button className="update-banner" onClick={installUpdate} disabled={installing}>
                  <Icon name="update" />
                  <span>{installing ? "Installing update..." : `Update to ${update.version}`}</span>
                </button>
              </RailTip>
            )}
            <ProfileSwitch go={go} />
            <SettingsNav page={page} section={section} go={go} setSection={setSection} />
            <RailTip label="Help">
              <button className={`nav ${page === "help" ? "on" : ""}`} onClick={() => go("help")} data-tour="help">
                <Icon name="help" />
                <span>Help</span>
              </button>
            </RailTip>
          </div>
        </aside>
        <main className="main" ref={mainRef}>
          {page === "home" && <Home go={go} />}
          {page === "dictionary" && <Dictionary />}
          {page === "snippets" && <Snippets />}
          {page === "style" && <StylePage />}
          {page === "profiles" && <Profiles />}
          {page === "settings" && <Settings section={section} update={update} onCheckedUpdate={setUpdate} onInstall={installUpdate} installing={installing} />}
          {page === "help" && <Help go={go} startTour={() => setTour(true)} />}
          {page === "developer" && data.settings.devUnlocked && <Developer />}
        </main>
      </div>
      {tour && <Tour onDone={() => setTour(false)} />}
      <EggHost />
      <Toasts />
    </div>
  );
}
