import { useMemo, useState } from "react";
import { api, uid, useBoot, type DictionaryEntry } from "../lib/api";
import { Icon } from "../lib/icons";
import { Dropdown, Empty, Modal, toast } from "../components/ui";
import { eggForDictionaryWord, fireEgg } from "../eggs/Eggs";

type Kind = "spelling" | "replace";

function EntryModal({ entry, onClose }: { entry: DictionaryEntry | null; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>(entry?.replacement ? "replace" : "spelling");
  const [term, setTerm] = useState(entry?.term ?? "");
  const [replacement, setReplacement] = useState(entry?.replacement ?? "");
  const valid = term.trim() && (kind === "spelling" || replacement.trim());
  const save = async () => {
    if (!valid) return;
    const egg = !entry && kind === "spelling" ? eggForDictionaryWord(term) : null;
    if (egg) {
      onClose();
      fireEgg(egg);
      return;
    }
    await api.saveDictionary({
      id: entry?.id ?? uid(),
      term: term.trim(),
      replacement: kind === "replace" ? replacement.trim() : null,
      createdAt: entry?.createdAt ?? new Date().toISOString()
    });
    toast(entry ? "Saved" : "Added to your dictionary");
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <h2>{entry ? "Edit word" : "Add to dictionary"}</h2>
      <p className="lede">Names, brands and jargon WhispARR should always get right.</p>
      <div className="stack" style={{ gap: 16 }}>
        <label className="field">
          <span>Type</span>
          <Dropdown
            value={kind}
            onChange={setKind}
            options={[
              { value: "spelling", label: "Teach a spelling", sub: "Always write it exactly like this" },
              { value: "replace", label: "Replace what I say", sub: "Say one thing, get another" }
            ]}
          />
        </label>
        <label className="field">
          <span>{kind === "spelling" ? "Word or name" : "When I say"}</span>
          <input className="input" autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder={kind === "spelling" ? "WhispARR" : "brb"} onKeyDown={(e) => e.key === "Enter" && save()} />
        </label>
        {kind === "replace" && (
          <label className="field">
            <span>Write</span>
            <input className="input" value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder="be right back" onKeyDown={(e) => e.key === "Enter" && save()} />
          </label>
        )}
      </div>
      <div className="foot">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" disabled={!valid} onClick={save}>
          {entry ? "Save" : "Add"}
        </button>
      </div>
    </Modal>
  );
}

export function Dictionary() {
  const data = useBoot().data;
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<DictionaryEntry | null | "new">(null);
  const [filter, setFilter] = useState<"all" | Kind>("all");
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.dictionary.filter(
      (e) =>
        (filter === "all" || (filter === "replace") === !!e.replacement) &&
        (!q || e.term.toLowerCase().includes(q) || (e.replacement ?? "").toLowerCase().includes(q))
    );
  }, [data.dictionary, query, filter]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Dictionary</h1>
          <p>Teach WhispARR the words it keeps getting wrong. They also nudge the speech model toward the right spelling.</p>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setEditing("new")}>
            <Icon name="plus" />
            Add word
          </button>
        </div>
      </div>
      {data.dictionary.length > 0 && (
        <div className="toolbar">
          <div className="search">
            <Icon name="search" />
            <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your dictionary" />
          </div>
          <Dropdown
            ghostly
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All entries" },
              { value: "spelling", label: "Spellings" },
              { value: "replace", label: "Replacements" }
            ]}
          />
        </div>
      )}
      {data.dictionary.length === 0 ? (
        <div className="card">
          <Empty icon="book" title="Your dictionary is empty">
            Add names, product names or shorthand like &ldquo;brb&rdquo;.
          </Empty>
        </div>
      ) : list.length === 0 ? (
        <Empty icon="search" title="No matches" />
      ) : (
        <div className="entry-list">
          {list.map((e) => (
            <div className="entry" key={e.id}>
              <div className="main-txt selectable">
                {e.replacement ? (
                  <>
                    <span className="muted">{e.term}</span>
                    <Icon name="arrow" className="arrow" />
                    <b>{e.replacement}</b>
                  </>
                ) : (
                  <b>{e.term}</b>
                )}
              </div>
              <span className="badge" style={{ ["--c" as string]: e.replacement ? "var(--hue-2)" : "var(--hue-1)" }}>
                {e.replacement ? "Replacement" : "Spelling"}
              </span>
              <div className="acts">
                <button className="iconbtn" title="Edit" onClick={() => setEditing(e)}>
                  <Icon name="edit" />
                </button>
                <button className="iconbtn danger" title="Delete" onClick={() => api.deleteDictionary(e.id)}>
                  <Icon name="trash" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && <EntryModal entry={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
