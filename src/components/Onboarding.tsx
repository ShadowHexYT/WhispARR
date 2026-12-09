import { useEffect, useState } from "react";
import { api, uid, useBoot, useEvent, useModelState } from "../lib/api";
import { Ghost, Icon, profileColors } from "../lib/icons";
import { Dropdown, Keys, ShortcutField, toast } from "./ui";
import { MicPicker, MicTest, ModelList, themeOptions } from "../pages/Settings";
import { Training } from "./Training";

const stepNames = ["Welcome", "Speech model", "Microphone", "Shortcut", "Try it", "Your voice"];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { data, platform, v1Found, modelLoaded, models } = useBoot();
  useModelState();
  const s = data.settings;
  const [step, setStep] = useState(0);
  const [name, setName] = useState(s.name);
  const [imported, setImported] = useState(data.importedV1);
  const [tried, setTried] = useState("");
  const [permOk, setPermOk] = useState(true);
  const mac = platform === "mac";
  const modelReady = !!modelLoaded;
  const anyInstalled = models.some((m) => m.installed);
  const profile = data.profiles.find((p) => p.id === s.activeProfile);

  useEffect(() => {
    if (mac && step === 2) {
      const t = setInterval(() => api.hotkeyPermission().then(setPermOk), 1500);
      api.hotkeyPermission().then(setPermOk);
      return () => clearInterval(t);
    }
  }, [mac, step]);

  useEvent<{ text: string }>("dictated", (e) => setTried(e.text), []);

  const next = () => setStep((x) => Math.min(stepNames.length - 1, x + 1));
  const back = () => setStep((x) => Math.max(0, x - 1));
  const finish = async () => {
    await api.updateSettings({ onboardingDone: true, name: name.trim() });
    onDone();
  };

  return (
    <div className="onb">
      <aside className="onb-side">
        <div className="brand">
          <div className="mark">
            <Ghost />
          </div>
          <span className="name">WhispARR</span>
        </div>
        {stepNames.map((n, i) => (
          <div key={n} className={`onb-step ${i === step ? "on" : i < step ? "done" : ""}`}>
            <span className="n">{i < step ? <Icon name="check" /> : i + 1}</span>
            {n}
          </div>
        ))}
      </aside>
      <div className="onb-main">
        <div className="onb-inner">
          {step === 0 && (
            <>
              <h1>Talk instead of type</h1>
              <p className="lede">Hold a key, say what you mean, and it appears wherever your cursor is. Everything runs on this computer.</p>
              <div className="stack" style={{ gap: 18 }}>
                <label className="field">
                  <span>What should we call you?</span>
                  <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" onKeyDown={(e) => e.key === "Enter" && next()} />
                </label>
                <label className="field">
                  <span>Look</span>
                  <Dropdown value={s.theme} options={themeOptions} onChange={(v) => api.updateSettings({ theme: v })} width={300} />
                </label>
                {v1Found && !imported && (
                  <div className="card perm">
                    <Icon name="download" style={{ fontSize: 20, color: "var(--accent)" }} />
                    <div className="txt">
                      <b>Bring over WhispARR 1</b>
                      <small>Your dictionary, profiles, history and speech model.</small>
                    </div>
                    <button
                      className="btn ghost sm"
                      onClick={async () => {
                        try {
                          const r = await api.importV1();
                          setImported(true);
                          toast(`Imported ${r.dictionary} words, ${r.profiles} profiles, ${r.history} dictations`);
                        } catch (e) {
                          toast(String(e), true);
                        }
                      }}
                    >
                      Import
                    </button>
                  </div>
                )}
              </div>
              <div className="onb-foot">
                <span className="grow" />
                <button className="btn primary" onClick={next}>
                  Get started
                  <Icon name="arrow" />
                </button>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <h1>Pick a speech model</h1>
              <p className="lede">This is the part that turns your voice into text. It downloads once and never sends audio anywhere. You can change it later.</p>
              <ModelList compact />
              <div className="onb-foot">
                <button className="btn quiet" onClick={back}>
                  Back
                </button>
                <span className="grow" />
                <span className="muted" style={{ fontSize: 13 }}>
                  {modelReady ? "Ready" : anyInstalled ? "Loading..." : "You can keep going while it downloads"}
                </span>
                <button className="btn primary" onClick={next}>
                  Continue
                  <Icon name="arrow" />
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h1>Check your microphone</h1>
              <p className="lede">Pick the mic you talk into and say a few words. The bars should move.</p>
              <div className="card set-list">
                <div className="set-row">
                  <div className="txt">
                    <b>Microphone</b>
                  </div>
                  <div className="ctl">
                    <MicPicker />
                  </div>
                </div>
                <div className="set-row">
                  <div className="txt">
                    <b>Level</b>
                    <small>Talk normally.</small>
                  </div>
                  <div className="ctl">
                    <MicTest />
                  </div>
                </div>
              </div>
              {mac && (
                <div style={{ marginTop: 18 }}>
                  <div className="card perm">
                    <Icon name={permOk ? "check" : "lock"} style={{ fontSize: 20, color: permOk ? "var(--good)" : "var(--warn)" }} />
                    <div className="txt">
                      <b>Accessibility</b>
                      <small>Lets your shortcut work in every app and lets WhispARR type for you.</small>
                    </div>
                    {!permOk && (
                      <button className="btn primary sm" onClick={() => api.openPermission("accessibility")}>
                        Allow
                      </button>
                    )}
                  </div>
                  <div className="card perm">
                    <Icon name="mic" style={{ fontSize: 20, color: "var(--accent)" }} />
                    <div className="txt">
                      <b>Microphone</b>
                      <small>macOS asks the first time WhispARR listens.</small>
                    </div>
                    <button className="btn ghost sm" onClick={() => api.openPermission("microphone")}>
                      Open settings
                    </button>
                  </div>
                </div>
              )}
              <div className="onb-foot">
                <button className="btn quiet" onClick={back}>
                  Back
                </button>
                <span className="grow" />
                <button className="btn primary" onClick={next}>
                  Continue
                  <Icon name="arrow" />
                </button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h1>Your shortcut</h1>
              <p className="lede">Hold it to talk, wherever you are. Let go and your words are typed.</p>
              <div className="card set-list">
                <div className="set-row">
                  <div className="txt">
                    <b>Dictate</b>
                    <small>{mac ? "Fn works well on a Mac keyboard." : "Ctrl + Win is easy to hold with one hand."}</small>
                  </div>
                  <div className="ctl">
                    <ShortcutField value={s.dictateShortcut} onChange={(v) => v && api.updateSettings({ dictateShortcut: v })} />
                  </div>
                </div>
              </div>
              <div className="how">
                <div className="card">
                  <b>Hold</b>
                  Talk while holding, let go to type it.
                </div>
                <div className="card">
                  <b>Double tap</b>
                  Hands-free. Tap once more to finish.
                </div>
                <div className="card">
                  <b>Esc</b>
                  Cancel while it&rsquo;s listening.
                </div>
              </div>
              {mac && s.dictateShortcut.fnKey && (
                <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>
                  If an emoji picker opens when you press Fn, set &ldquo;Press fn key to&rdquo; to &ldquo;Do Nothing&rdquo; in System Settings, under Keyboard.
                </p>
              )}
              <div className="onb-foot">
                <button className="btn quiet" onClick={back}>
                  Back
                </button>
                <span className="grow" />
                <button className="btn primary" onClick={next}>
                  Continue
                  <Icon name="arrow" />
                </button>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <h1>Try it</h1>
              <p className="lede">
                Click the box, hold <Keys shortcut={s.dictateShortcut} />, and say something like &ldquo;Testing WhispARR, this is so much faster than typing.&rdquo;
              </p>
              {!modelReady && (
                <div className="tip">
                  <Icon name="refresh" />
                  <span className="grow">{anyInstalled ? "Loading the speech model..." : "Waiting for the speech model to download..."}</span>
                </div>
              )}
              <textarea className="input" rows={5} autoFocus placeholder="Your words land here" defaultValue="" />
              {tried && (
                <p className="muted" style={{ marginTop: 12, fontSize: 13.5 }}>
                  <Icon name="check" style={{ color: "var(--good)", verticalAlign: -2 }} /> Nice. Every dictation is also saved on Home.
                </p>
              )}
              <div className="onb-foot">
                <button className="btn quiet" onClick={back}>
                  Back
                </button>
                <span className="grow" />
                <button className="btn primary" onClick={next}>
                  {tried ? "Continue" : "Skip for now"}
                  <Icon name="arrow" />
                </button>
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <h1>Teach it your voice</h1>
              <p className="lede">Optional. Read three short passages so WhispARR can ignore other people talking near your mic.</p>
              {profile ? (
                <div className="card pad">
                  <Training profile={profile} compact />
                </div>
              ) : (
                <button
                  className="btn primary"
                  style={{ alignSelf: "flex-start" }}
                  onClick={() =>
                    api.saveProfile({
                      id: uid(),
                      name: name.trim() || "Me",
                      icon: "mic",
                      color: profileColors[0],
                      createdAt: new Date().toISOString(),
                      samples: 0,
                      print: []
                    })
                  }
                >
                  <Icon name="mic" />
                  Set up my voice
                </button>
              )}
              <div className="onb-foot">
                <button className="btn quiet" onClick={back}>
                  Back
                </button>
                <span className="grow" />
                {profile && profile.samples >= 3 && !s.voiceCheck ? (
                  <button className="btn ghost" onClick={() => api.updateSettings({ voiceCheck: true }).then(finish)}>
                    Turn on voice check and finish
                  </button>
                ) : null}
                <button className="btn primary" onClick={finish}>
                  {profile && profile.samples > 0 ? "Finish" : "Skip and finish"}
                  <Icon name="arrow" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
