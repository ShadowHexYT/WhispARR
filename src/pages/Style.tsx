import { useEffect, useRef, useState } from "react";
import { api, useBoot, type StyleCategory, type StyleId } from "../lib/api";
import { Icon, type IconName } from "../lib/icons";
import { Dropdown, Menu } from "../components/ui";

const meta: Record<string, { icon: IconName; hue: string; blurb: string; sample: string }> = {
  personal: { icon: "chat", hue: "var(--hue-4)", blurb: "Discord, WhatsApp, Messages", sample: "Hey, are we still on for tonight? I can grab food on the way. Let me know." },
  work: { icon: "briefcase", hue: "var(--hue-5)", blurb: "Slack, Teams", sample: "Quick update. The build is green and I pushed the fix. Can someone review it today?" },
  email: { icon: "mail", hue: "var(--hue-2)", blurb: "Outlook, Mail", sample: "Hi Sam, thanks for sending this over. I'll take a look and get back to you by Friday" },
  code: { icon: "code", hue: "var(--hue-1)", blurb: "VS Code, Cursor, terminals", sample: "open src forward slash main dot ts and rename the function" },
  other: { icon: "globe", hue: "var(--hue-3)", blurb: "Any app not listed above", sample: "Remember to send the invoice and check the shipping date" }
};

const styleOptions: { value: StyleId; label: string; sub: string }[] = [
  { value: "formal", label: "Formal", sub: "Capitals and full punctuation" },
  { value: "casual", label: "Casual", sub: "Capitals, no full stop at the end" },
  { value: "very-casual", label: "Very casual", sub: "Lowercase, light punctuation" },
  { value: "code", label: "Code", sub: "Says symbols, keeps file names" }
];

function Preview({ text, style }: { text: string; style: StyleId }) {
  const [out, setOut] = useState("");
  useEffect(() => {
    let live = true;
    if (style === "code") {
      setOut("open src/main.ts and rename the function");
    } else {
      api.stylePreview(text, style).then((t) => live && setOut(t));
    }
    return () => {
      live = false;
    };
  }, [text, style]);
  return <div className="inset preview-box">{out}</div>;
}

function AddApp({ cat, all, onAdd }: { cat: StyleCategory; all: StyleCategory[]; onAdd: (app: string) => void }) {
  const seen = useBoot().data.seenApps;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const btn = useRef<HTMLButtonElement>(null);
  const taken = new Set(all.flatMap((c) => c.apps.map((a) => a.toLowerCase())));
  const choices = seen.filter((a) => !taken.has(a.toLowerCase()));
  return (
    <>
      <button ref={btn} className="chip" onClick={() => setOpen((o) => !o)} style={{ color: "var(--muted)" }}>
        <Icon name="plus" /> Add app
      </button>
      {open && (
        <Menu anchor={btn.current} onClose={() => setOpen(false)} width={240}>
          <div style={{ padding: 4 }}>
            <input
              className="input"
              autoFocus
              placeholder="App name"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && typed.trim()) {
                  onAdd(typed.trim());
                  setOpen(false);
                }
              }}
            />
          </div>
          {choices.length ? <div className="dd-sep" /> : null}
          {choices.slice(0, 12).map((a) => (
            <button
              key={a}
              className="dd-item"
              onClick={() => {
                onAdd(a);
                setOpen(false);
              }}
            >
              {a}
              <span className="sub" style={{ marginLeft: "auto" }}>
                used recently
              </span>
            </button>
          ))}
        </Menu>
      )}
    </>
  );
  void cat;
}

export function StylePage() {
  const data = useBoot().data;
  const styles = data.styles;
  const save = (next: StyleCategory[]) => api.saveStyles(next);
  const update = (id: string, patch: Partial<StyleCategory>) => save(styles.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const addApp = (id: string, app: string) =>
    save(styles.map((c) => (c.id === id ? { ...c, apps: [...c.apps.filter((a) => a.toLowerCase() !== app.toLowerCase()), app] } : { ...c, apps: c.apps.filter((a) => a.toLowerCase() !== app.toLowerCase()) })));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Style</h1>
          <p>How your words are written depends on where you are. Chats stay relaxed, email stays tidy. These are plain rules, no AI rewriting.</p>
        </div>
      </div>
      <div className="stack" style={{ gap: 14 }}>
        {styles.map((c) => {
          const m = meta[c.id] ?? meta.other;
          return (
            <div className="card style-card" key={c.id}>
              <div className="head">
                <span className="ic" style={{ ["--h" as string]: m.hue }}>
                  <Icon name={m.icon} />
                </span>
                <div>
                  <h3>{c.name}</h3>
                  <small>{m.blurb}</small>
                </div>
                <Dropdown value={c.style} options={styleOptions} onChange={(v) => update(c.id, { style: v })} />
              </div>
              <div>
                <div className="label-sm" style={{ marginBottom: 8 }}>
                  Preview
                </div>
                <Preview text={m.sample} style={c.style} />
              </div>
              <div>
                <div className="label-sm" style={{ marginBottom: 8 }}>
                  {c.id === "other" ? "Applies to" : "Apps"}
                </div>
                {c.id === "other" ? (
                  <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                    Every app that isn&rsquo;t in another group.
                  </p>
                ) : (
                  <div className="app-chips">
                    {c.apps.map((a) => (
                      <span className="chip" key={a}>
                        {a}
                        <button className="x" title="Remove" onClick={() => update(c.id, { apps: c.apps.filter((x) => x !== a) })}>
                          <Icon name="x" />
                        </button>
                      </span>
                    ))}
                    <AddApp cat={c} all={styles} onAdd={(a) => addApp(c.id, a)} />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
