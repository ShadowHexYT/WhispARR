import { useState } from "react";
import { api, uid, useBoot, type VoiceProfile } from "../lib/api";
import { summarize } from "../lib/format";
import { Icon, profileColors, profileIcons, type IconName } from "../lib/icons";
import { Confirm, Dropdown, Empty, Modal, MoreMenu, SetRow, Switch } from "../components/ui";
import { TARGET_SAMPLES, Training } from "../components/Training";

export function ProfileEditor({ profile, onClose, onSaved }: { profile: VoiceProfile | null; onClose: () => void; onSaved?: (p: VoiceProfile) => void }) {
  const [name, setName] = useState(profile?.name ?? "");
  const [icon, setIcon] = useState(profile?.icon ?? "mic");
  const [color, setColor] = useState(profile?.color ?? profileColors[0]);
  const save = async () => {
    if (!name.trim()) return;
    const p: VoiceProfile = profile
      ? { ...profile, name: name.trim(), icon, color }
      : { id: uid(), name: name.trim(), icon, color, createdAt: new Date().toISOString(), samples: 0, print: [] };
    await api.saveProfile(p);
    onSaved?.(p);
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <h2>{profile ? "Edit profile" : "New voice profile"}</h2>
      <p className="lede">Each profile keeps its own voice print and stats. Switch between them from the sidebar.</p>
      <div className="stack" style={{ gap: 16 }}>
        <label className="field">
          <span>Name</span>
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Hunter" onKeyDown={(e) => e.key === "Enter" && save()} />
        </label>
        <div className="field">
          <span>Icon</span>
          <div className="icon-pick">
            {profileIcons.map((i) => (
              <button key={i} className={icon === i ? "on" : ""} onClick={() => setIcon(i)} title={i}>
                <Icon name={i} />
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Colour</span>
          <div className="color-pick">
            {profileColors.map((c) => (
              <button key={c} className={color === c ? "on" : ""} style={{ ["--sw" as string]: c }} onClick={() => setColor(c)} title={c} />
            ))}
          </div>
        </div>
      </div>
      <div className="foot">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" disabled={!name.trim()} onClick={save}>
          {profile ? "Save" : "Create profile"}
        </button>
      </div>
    </Modal>
  );
}

export function Profiles() {
  const data = useBoot().data;
  const s = data.settings;
  const [editing, setEditing] = useState<VoiceProfile | null | "new">(null);
  const [training, setTraining] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<VoiceProfile | null>(null);
  const trainingProfile = data.profiles.find((p) => p.id === training);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Voice profiles</h1>
          <p>Teach WhispARR how you sound. With the voice check on, it ignores other people talking near your mic.</p>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setEditing("new")}>
            <Icon name="plus" />
            New profile
          </button>
        </div>
      </div>

      <div className="card set-list" style={{ marginBottom: 22 }}>
        <SetRow title="Only type when it's my voice" sub="Skips dictations that don't match the active profile. They still show in History so nothing is lost.">
          <Switch on={s.voiceCheck} onChange={(v) => api.updateSettings({ voiceCheck: v })} />
        </SetRow>
        {s.voiceCheck && (
          <SetRow title="How strict" sub="Stricter means fewer false matches, but it may skip you on a bad mic day.">
            <Dropdown
              value={s.voiceStrictness}
              onChange={(v) => api.updateSettings({ voiceStrictness: v })}
              options={[
                { value: "relaxed", label: "Relaxed" },
                { value: "balanced", label: "Balanced" },
                { value: "strict", label: "Strict" }
              ]}
            />
          </SetRow>
        )}
      </div>

      {data.profiles.length === 0 ? (
        <div className="card">
          <Empty icon="users" title="No profiles yet">
            Create one and read three short passages out loud. It takes about a minute.
          </Empty>
        </div>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          {data.profiles.map((p) => {
            const active = p.id === s.activeProfile;
            const words = summarize({ ...data, settings: { ...s, activeProfile: p.id } }, "all").words;
            const ready = p.samples >= TARGET_SAMPLES;
            return (
              <div className="card profile-card" key={p.id}>
                <span className="avatar lg" style={{ ["--c" as string]: p.color }}>
                  <Icon name={p.icon as IconName} />
                </span>
                <div className="info">
                  <div className="row" style={{ gap: 8 }}>
                    <b>{p.name}</b>
                    {active ? <span className="badge">Active</span> : null}
                  </div>
                  <small>
                    {p.samples === 0 ? "No voice print yet" : ready ? `Voice print ready from ${p.samples} samples` : `${p.samples} of ${TARGET_SAMPLES} samples`}
                    {", "}
                    {words.toLocaleString()} words dictated
                  </small>
                </div>
                {!active && (
                  <button className="btn ghost sm" onClick={() => api.updateSettings({ activeProfile: p.id })}>
                    Use this profile
                  </button>
                )}
                <button className={`btn ${ready ? "ghost" : "primary"} sm`} onClick={() => setTraining(p.id)}>
                  <Icon name="mic" />
                  {ready ? "Add samples" : "Train voice"}
                </button>
                <MoreMenu
                  items={[
                    { label: "Edit name and icon", icon: "edit", onClick: () => setEditing(p) },
                    { label: "Start the voice print over", icon: "refresh", onClick: () => api.resetVoice(p.id) },
                    "sep",
                    { label: "Delete profile", icon: "trash", danger: true, onClick: () => setDeleting(p) }
                  ]}
                />
              </div>
            );
          })}
        </div>
      )}

      {editing && <ProfileEditor profile={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={(p) => editing === "new" && setTraining(p.id)} />}
      {trainingProfile && (
        <Modal onClose={() => setTraining(null)} width={600}>
          <h2>Train {trainingProfile.name}&rsquo;s voice</h2>
          <p className="lede">Read the passage at your normal pace, in the spot where you usually dictate.</p>
          <Training profile={trainingProfile} onDone={() => setTraining(null)} />
          <div className="foot">
            <button className="btn ghost" onClick={() => setTraining(null)}>
              Close
            </button>
          </div>
        </Modal>
      )}
      {deleting && (
        <Confirm
          title={`Delete ${deleting.name}?`}
          body="This removes the voice print and the profile's stats. History stays."
          confirm="Delete profile"
          onConfirm={() => api.deleteProfile(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
