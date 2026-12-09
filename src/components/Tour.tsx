import { useLayoutEffect, useState } from "react";

const steps = [
  { target: "home", title: "Home", body: "Everything you dictate lands here, grouped by day. Hover a line to copy it or transcribe it again." },
  { target: "dictionary", title: "Dictionary", body: "Teach names and jargon once. WhispARR spells them right from then on." },
  { target: "snippets", title: "Snippets", body: "Say a short cue like “my email” and get the full text." },
  { target: "style", title: "Style", body: "Chats stay relaxed, email stays tidy, code apps get symbols. You choose per app." },
  { target: "profile", title: "Voice profiles", body: "Switch who's talking here. Each profile has its own voice print and stats." },
  { target: "settings", title: "Settings", body: "Change your shortcut, mic, speech model and theme." }
];

export function Tour({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = steps[i];
  useLayoutEffect(() => {
    const place = () => {
      const el = document.querySelector(`[data-tour="${step.target}"]`);
      setRect(el ? el.getBoundingClientRect() : null);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [step.target]);
  if (!rect) return null;
  const pad = 4;
  const cardTop = Math.min(Math.max(12, rect.top - 10), window.innerHeight - 200);
  const next = () => (i + 1 < steps.length ? setI(i + 1) : onDone());
  return (
    <>
      <div className="tour-ring" style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      <div className="tour-card" style={{ left: rect.right + 18, top: cardTop }}>
        <h4>{step.title}</h4>
        <p>{step.body}</p>
        <div className="foot">
          <span className="steps">
            {i + 1} of {steps.length}
          </span>
          <button className="btn quiet sm" onClick={onDone}>
            Skip
          </button>
          <button className="btn primary sm" onClick={next}>
            {i + 1 < steps.length ? "Next" : "Done"}
          </button>
        </div>
      </div>
    </>
  );
}
