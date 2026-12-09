import { useBoot } from "../lib/api";
import { Icon } from "../lib/icons";
import { Keys } from "../components/ui";
import type { Page } from "../App";

export function Help({ go, startTour }: { go: (p: Page) => void; startTour: () => void }) {
  const { data, modelLoaded, platform } = useBoot();
  const s = data.settings;
  const active = data.profiles.find((p) => p.id === s.activeProfile);
  const steps: { label: string; done: boolean; action?: () => void; actionLabel?: string }[] = [
    { label: "Download a speech model", done: !!modelLoaded, action: () => go("settings"), actionLabel: "Settings" },
    { label: "Dictate your first sentence", done: data.history.length > 0 },
    { label: "Add a word to your dictionary", done: data.dictionary.length > 0, action: () => go("dictionary"), actionLabel: "Dictionary" },
    { label: "Make a snippet", done: data.snippets.length > 0, action: () => go("snippets"), actionLabel: "Snippets" },
    { label: "Train your voice profile", done: (active?.samples ?? 0) >= 3, action: () => go("profiles"), actionLabel: "Profiles" },
    { label: "Try hands-free mode", done: s.tipsDismissed.includes("handsfree") }
  ];
  const paste = platform === "mac" ? "Cmd + V" : "Ctrl + V";
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Help</h1>
          <p>Everything WhispARR does happens on this computer. Here is how to get the most out of it.</p>
        </div>
        <div className="actions">
          <button className="btn ghost" onClick={startTour}>
            <Icon name="play" />
            Show me around
          </button>
        </div>
      </div>

      <div className="settings-group">
        <h3>Getting started</h3>
        <div className="card checklist">
          {steps.map((st) => (
            <div className={`item ${st.done ? "done" : ""}`} key={st.label}>
              <span className="tick">
                <Icon name="check" />
              </span>
              <span className="lbl">{st.label}</span>
              {!st.done && st.action ? (
                <button className="btn quiet sm" onClick={st.action}>
                  {st.actionLabel}
                  <Icon name="right" />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="help-grid">
        <div className="card help-card" style={{ ["--h" as string]: "var(--hue-1)" }}>
          <h3>
            <Icon name="keyboard" />
            Shortcuts
          </h3>
          <ul>
            <li>
              Hold <Keys shortcut={s.dictateShortcut} /> to talk
            </li>
            <li>Tap it twice to go hands-free, once more to finish</li>
            {s.handsFreeShortcut ? (
              <li>
                <Keys shortcut={s.handsFreeShortcut} /> starts hands-free directly
              </li>
            ) : null}
            {s.pasteLastShortcut ? (
              <li>
                <Keys shortcut={s.pasteLastShortcut} /> pastes your last dictation
              </li>
            ) : null}
            <li>
              <kbd>Esc</kbd> cancels while listening
            </li>
          </ul>
        </div>
        <div className="card help-card" style={{ ["--h" as string]: "var(--hue-2)" }}>
          <h3>
            <Icon name="text" />
            Say it, see it
          </h3>
          <ul>
            <li>&ldquo;new line&rdquo; and &ldquo;new paragraph&rdquo;</li>
            <li>&ldquo;bullet&rdquo; or &ldquo;number one&rdquo; for lists</li>
            <li>&ldquo;comma&rdquo;, &ldquo;period&rdquo;, &ldquo;question mark&rdquo;</li>
            <li>In code apps: &ldquo;dot&rdquo;, &ldquo;slash&rdquo;, &ldquo;underscore&rdquo;</li>
          </ul>
        </div>
        <div className="card help-card" style={{ ["--h" as string]: "var(--hue-3)" }}>
          <h3>
            <Icon name="alert" />
            Text didn&rsquo;t appear?
          </h3>
          <ul>
            <li>If you switched apps while talking, it&rsquo;s on your clipboard: press {paste}</li>
            <li>Every dictation is saved on Home, ready to copy</li>
            <li>Some apps running as administrator block typing from other apps</li>
            {platform === "mac" ? <li>Check Accessibility permission in Settings, under System</li> : null}
          </ul>
        </div>
        <div className="card help-card" style={{ ["--h" as string]: "var(--hue-4)" }}>
          <h3>
            <Icon name="mic" />
            Better accuracy
          </h3>
          <ul>
            <li>Add names and jargon to your Dictionary</li>
            <li>Try the Small model in Settings, under Speech model</li>
            <li>Keep the mic close and speak in full sentences</li>
            <li>Pause briefly before letting go of the shortcut</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
