import { useState } from "react";
import { api, uid, useBoot, type Snippet } from "../lib/api";
import { Icon } from "../lib/icons";
import { Empty, Modal, MoreMenu, toast } from "../components/ui";

function SnippetModal({ snippet, onClose }: { snippet: Snippet | null; onClose: () => void }) {
  const [cue, setCue] = useState(snippet?.cue ?? "");
  const [text, setText] = useState(snippet?.text ?? "");
  const valid = cue.trim().length > 1 && text.trim().length > 0;
  const save = async () => {
    if (!valid) return;
    await api.saveSnippet({
      id: snippet?.id ?? uid(),
      cue: cue.trim(),
      text,
      createdAt: snippet?.createdAt ?? new Date().toISOString(),
      uses: snippet?.uses ?? 0
    });
    toast(snippet ? "Saved" : "Snippet added");
    onClose();
  };
  return (
    <Modal onClose={onClose} width={560}>
      <h2>{snippet ? "Edit snippet" : "New snippet"}</h2>
      <p className="lede">Say the cue anywhere in a dictation and WhispARR types the full text instead.</p>
      <div className="stack" style={{ gap: 16 }}>
        <label className="field">
          <span>When I say</span>
          <input className="input" autoFocus value={cue} onChange={(e) => setCue(e.target.value)} placeholder="my calendar link" />
        </label>
        <label className="field">
          <span>Type this</span>
          <textarea className="input" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="https://cal.com/you/30min" />
        </label>
      </div>
      <div className="foot">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" disabled={!valid} onClick={save}>
          {snippet ? "Save" : "Add snippet"}
        </button>
      </div>
    </Modal>
  );
}

export function Snippets() {
  const data = useBoot().data;
  const [editing, setEditing] = useState<Snippet | null | "new">(null);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Snippets</h1>
          <p>Short spoken cues that expand into text you type a lot: links, addresses, sign-offs, canned replies.</p>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setEditing("new")}>
            <Icon name="plus" />
            New snippet
          </button>
        </div>
      </div>
      {data.snippets.length === 0 ? (
        <div className="card">
          <Empty icon="bolt" title="No snippets yet">
            Try one for your email address or a scheduling link.
          </Empty>
        </div>
      ) : (
        <div className="grid-2">
          {data.snippets.map((s) => (
            <div className="card snip-card" key={s.id}>
              <div className="cue">
                <span className="say">Say</span>
                <span className="selectable">&ldquo;{s.cue}&rdquo;</span>
                <span className="grow" />
                <MoreMenu
                  items={[
                    { label: "Edit", icon: "edit", onClick: () => setEditing(s) },
                    { label: "Copy text", icon: "copy", onClick: () => api.copy(s.text).then(() => toast("Copied")) },
                    "sep",
                    { label: "Delete", icon: "trash", danger: true, onClick: () => api.deleteSnippet(s.id) }
                  ]}
                />
              </div>
              <div className="exp selectable">{s.text}</div>
              <div className="foot">{s.uses ? `Used ${s.uses} ${s.uses === 1 ? "time" : "times"}` : "Not used yet"}</div>
            </div>
          ))}
        </div>
      )}
      {editing && <SnippetModal snippet={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
