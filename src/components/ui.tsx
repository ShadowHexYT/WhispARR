import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api, shortcutParts, useBoot, useEvent, type Captured, type Shortcut } from "../lib/api";
import { Icon, type IconName } from "../lib/icons";

// ------------------------------------------------------------ dropdown

export type Option<T extends string> = {
  value: T;
  label: string;
  sub?: string;
  icon?: ReactNode;
  disabled?: boolean;
};

export function Dropdown<T extends string>(props: {
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  ghostly?: boolean;
  prefix?: string;
  className?: string;
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const current = props.options.find((o) => o.value === props.value);
  return (
    <div className={`dd ${props.className ?? ""}`}>
      <button ref={btn} className={`dd-btn ${props.ghostly ? "ghostly" : ""}`} onClick={() => setOpen((o) => !o)}>
        {current?.icon}
        <span className="val">
          {props.prefix ? <span className="muted">{props.prefix} </span> : null}
          {current?.label ?? "Choose"}
        </span>
        <Icon name="down" />
      </button>
      {open && (
        <Menu anchor={btn.current} onClose={() => setOpen(false)} width={props.width}>
          {props.options.map((o) => (
            <button
              key={o.value}
              className="dd-item"
              disabled={o.disabled}
              style={o.disabled ? { opacity: 0.45 } : undefined}
              onClick={() => {
                props.onChange(o.value);
                setOpen(false);
              }}
            >
              {o.icon}
              <span>
                {o.label}
                {o.sub ? <span className="sub">{o.sub}</span> : null}
              </span>
              {o.value === props.value ? <Icon name="check" className="check" /> : null}
            </button>
          ))}
        </Menu>
      )}
    </div>
  );
}

/** A floating menu placed under (or above) an anchor element. */
export function Menu({
  anchor,
  onClose,
  children,
  width,
  align = "left"
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  align?: "left" | "right";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number } | null>(null);
  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const r = anchor.getBoundingClientRect();
    const m = ref.current.getBoundingClientRect();
    const w = Math.max(width ?? r.width, m.width);
    let left = align === "right" ? r.right - w : r.left;
    left = Math.min(Math.max(8, left), window.innerWidth - w - 8);
    let top = r.bottom + 6;
    if (top + m.height > window.innerHeight - 8) top = Math.max(8, r.top - m.height - 6);
    setPos({ top, left, minWidth: width ?? r.width });
  }, [anchor, width, align]);
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", onClose);
    };
  }, [anchor, onClose]);
  return createPortal(
    <div
      ref={ref}
      className="dd-menu"
      style={pos ? { top: pos.top, left: pos.left, minWidth: pos.minWidth } : { top: -9999, left: -9999 }}
    >
      {children}
    </div>,
    document.body
  );
}

/** A ⋯ button that opens a menu of actions. */
export function MoreMenu({ items, icon = "dots", className }: { items: ({ label: string; icon?: IconName; danger?: boolean; onClick: () => void } | "sep")[]; icon?: IconName; className?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={btn} className={`iconbtn ${className ?? ""}`} onClick={() => setOpen((o) => !o)} title="More">
        <Icon name={icon} />
      </button>
      {open && (
        <Menu anchor={btn.current} onClose={() => setOpen(false)} width={190} align="right">
          {items.map((it, i) =>
            it === "sep" ? (
              <div className="dd-sep" key={i} />
            ) : (
              <button
                key={i}
                className={`dd-item ${it.danger ? "danger" : ""}`}
                onClick={() => {
                  setOpen(false);
                  it.onClick();
                }}
              >
                {it.icon ? <Icon name={it.icon} /> : null}
                {it.label}
              </button>
            )
          )}
        </Menu>
      )}
    </>
  );
}

// ------------------------------------------------------------ small controls

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button className={`switch ${on ? "on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Range({ value, onChange, min = 0, max = 1, step = 0.05 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  const fill = `${((value - min) / (max - min)) * 100}%`;
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ ["--fill" as string]: fill }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export function Keys({ shortcut }: { shortcut: Shortcut | null | undefined }) {
  const { platform } = useBoot();
  const parts = shortcutParts(shortcut, platform);
  if (!parts.length) return <span className="muted">Not set</span>;
  return (
    <span className="keys">
      {parts.map((p) => (
        <kbd key={p}>{p}</kbd>
      ))}
    </span>
  );
}

export function SetRow({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="set-row">
      <div className="txt">
        <b>{title}</b>
        {sub ? <small>{sub}</small> : null}
      </div>
      <div className="ctl">{children}</div>
    </div>
  );
}

export function Modal({ children, onClose, width }: { children: ReactNode; onClose: () => void; width?: number }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return createPortal(
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={width ? { width } : undefined}>
        {children}
      </div>
    </div>,
    document.body
  );
}

export function Confirm({ title, body, confirm, onConfirm, onClose }: { title: string; body: string; confirm: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal onClose={onClose} width={420}>
      <h2>{title}</h2>
      <p className="lede">{body}</p>
      <div className="foot">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirm}
        </button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------ meter

export function Meter({ level, bars = 14 }: { level: number; bars?: number }) {
  // RMS of speech sits roughly 0.02-0.25; map to 0..1 on a log-ish curve.
  const v = Math.min(1, Math.sqrt(Math.max(0, level) * 6));
  return (
    <div className="meter" aria-hidden>
      {Array.from({ length: bars }, (_, i) => {
        const center = 1 - Math.abs(i - (bars - 1) / 2) / (bars / 2);
        const h = 6 + Math.round(v * 30 * (0.45 + 0.55 * center));
        const lit = i / bars < v + 0.04;
        return <i key={i} className={lit ? "lit" : ""} style={{ height: h }} />;
      })}
    </div>
  );
}

// ------------------------------------------------------------ shortcut recorder

export function ShortcutField({ value, onChange, allowClear }: { value: Shortcut | null; onChange: (s: Shortcut | null) => void; allowClear?: boolean }) {
  const [rec, setRec] = useState(false);
  const [live, setLive] = useState<Captured | null>(null);
  const { platform } = useBoot();

  const stop = useCallback(() => {
    setRec(false);
    setLive(null);
    api.captureShortcut(false);
  }, []);

  useEvent<Captured>(
    "shortcut-captured",
    (c) => {
      if (!rec) return;
      setLive(c);
      if (c.done) {
        const s: Shortcut = { ...c.mods, key: c.key, keyLabel: c.keyLabel };
        const hasMod = c.mods.ctrl || c.mods.alt || c.mods.shift || c.mods.meta || c.mods.fnKey;
        // A plain letter on its own would fire while typing; require a modifier or an F-key.
        const fKey = c.keyLabel?.startsWith("F") && c.keyLabel.length <= 3;
        if (hasMod || fKey) onChange(s);
        stop();
      }
    },
    [rec]
  );

  useEffect(() => () => void api.captureShortcut(false), []);

  const start = () => {
    setRec(true);
    setLive(null);
    api.captureShortcut(true);
  };

  const shown: Shortcut | null = live ? { ...live.mods, key: live.key, keyLabel: live.keyLabel } : value;
  return (
    <div className={`shortcut-field ${rec ? "recording" : ""}`}>
      {rec && !live ? (
        <span className="hint">Press your shortcut{platform === "mac" ? "" : ", then let go"}</span>
      ) : (
        <span className="keys">
          <Keys shortcut={shown} />
        </span>
      )}
      {rec ? (
        <button className="btn quiet sm" onClick={stop}>
          Cancel
        </button>
      ) : (
        <>
          {allowClear && value ? (
            <button className="iconbtn" title="Turn off" onClick={() => onChange(null)}>
              <Icon name="x" />
            </button>
          ) : null}
          <button className="btn quiet sm" onClick={start}>
            Change
          </button>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------ toasts

type ToastItem = { id: number; text: string; bad?: boolean };
let toastSet: ((f: (t: ToastItem[]) => ToastItem[]) => void) | null = null;
let toastId = 1;

export function toast(text: string, bad = false) {
  const id = toastId++;
  toastSet?.((t) => [...t, { id, text, bad }]);
  setTimeout(() => toastSet?.((t) => t.filter((x) => x.id !== id)), 2600);
}

export function Toasts() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    toastSet = setItems;
    return () => {
      toastSet = null;
    };
  }, []);
  return (
    <div className="toasts">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.bad ? "bad" : ""}`}>
          <Icon name={t.bad ? "alert" : "check"} />
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="art">
        <Icon name={icon} />
      </div>
      <b>{title}</b>
      {children}
    </div>
  );
}
