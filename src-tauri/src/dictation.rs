//! The dictation loop: shortcut events in, pasted text out.
//!
//! Hold the shortcut to talk. Tap it twice quickly to lock hands-free; press it again to finish.
//! Esc cancels. Everything runs on one controller thread; transcription runs on a worker thread.

use crate::audio::{self, Recorder};
use crate::hotkey::{HotkeyEvent, SWALLOW_ESC};
use crate::paste::{self, ActiveApp};
use crate::store::{today, HistoryEntry, Store};
use crate::{engine::Engine, text, voice};
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::sync::mpsc::{sync_channel, Receiver, Sender, SyncSender};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const TAP_MS: u128 = 280;
const DOUBLE_TAP_GAP_MS: u64 = 380;
const MAX_RECORDING: Duration = Duration::from_secs(6 * 60);

pub enum Cmd {
    Hotkey(HotkeyEvent),
    PillToggle,
    PillCancel,
    TapTimeout(u64),
    Finished(u64, Result<Option<String>, String>),
    /// Start listening without dictating: voice training or a mic test.
    MonitorStart,
    MonitorStop(Sender<Result<Vec<f32>, String>>),
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode {
    Hold,
    HandsFree,
}

struct Session {
    id: u64,
    recorder: Recorder,
    mode: Mode,
    started: Instant,
    down_at: Instant,
    tap_pending: bool,
    target: Option<ActiveApp>,
    duck_restore: Option<f32>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PillState {
    /// idle | listening | handsfree | transcribing | error | done | monitor
    pub phase: &'static str,
    pub message: Option<String>,
    pub elapsed_ms: u64,
}

pub struct Ctx {
    pub app: AppHandle,
    pub store: Arc<Store>,
    pub engine: Arc<Engine>,
    pub tx: Sender<Cmd>,
}

fn emit_pill(app: &AppHandle, phase: &'static str, message: Option<String>, elapsed_ms: u64) {
    // A finished dictation with a note (copied, not your voice) briefly shows that note.
    let visible_phase = if phase == "done" && message.is_some() { "notice" } else { phase };
    let _ = app.emit("pill-state", PillState { phase, message, elapsed_ms });
    crate::pill::on_phase(app, visible_phase);
}

enum Work {
    Recording { id: u64, pcm: Vec<f32>, target: Option<ActiveApp>, duration_ms: u64 },
    PasteLast(String, Option<ActiveApp>),
}

fn worker(ctx: &Ctx) -> SyncSender<Work> {
    // Bound queued audio without blocking the hotkey loop on a slow model.
    let (queue, jobs) = sync_channel(8);
    let (app, store, engine, tx) = (ctx.app.clone(), ctx.store.clone(), ctx.engine.clone(), ctx.tx.clone());
    std::thread::spawn(move || {
        for job in jobs {
            match job {
                Work::Recording { id, mut pcm, target, duration_ms } => {
                    let result = transcribe_and_paste(&app, &store, &engine, &mut pcm, target, duration_ms);
                    if let Err(e) = &result {
                        log::warn!("dictation failed: {e}");
                    }
                    let _ = tx.send(Cmd::Finished(id, result));
                }
                Work::PasteLast(text, target) => {
                    let st = store.settings();
                    if let Err(e) = paste::paste(&text, target.as_ref(), st.keep_in_clipboard, st.clipboard_history) {
                        log::warn!("paste last failed: {e}");
                    }
                }
            }
        }
    });
    queue
}

pub fn run(ctx: Ctx, rx: Receiver<Cmd>) {
    let mut session: Option<Session> = None;
    let mut monitor: Option<Recorder> = None;
    let queue = worker(&ctx);
    let mut next_id = 1u64;
    let mut last_level_emit = Instant::now();

    loop {
        let cmd = rx.recv_timeout(Duration::from_millis(33));
        // Live level for the pill meter and the training screen.
        if last_level_emit.elapsed() >= Duration::from_millis(33) {
            last_level_emit = Instant::now();
            if let Some(s) = &session {
                let _ = ctx.app.emit("mic-level", s.recorder.level());
                if s.started.elapsed() > MAX_RECORDING {
                    let s = session.take().unwrap();
                    finish(&ctx, s, &queue);
                }
            } else if let Some(m) = &monitor {
                let _ = ctx.app.emit("mic-level", m.level());
            }
        }
        let cmd = match cmd {
            Ok(c) => c,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => continue,
            Err(_) => break,
        };
        match cmd {
            Cmd::Hotkey(HotkeyEvent::DictateDown) => match &mut session {
                None if monitor.is_none() => {
                    session = start(&ctx, Mode::Hold, &mut next_id);
                }
                Some(s) if s.mode == Mode::Hold && s.tap_pending => {
                    s.tap_pending = false;
                    s.mode = Mode::HandsFree;
                    emit_pill(&ctx.app, "handsfree", None, s.started.elapsed().as_millis() as u64);
                }
                Some(s) if s.mode == Mode::HandsFree => {
                    let _ = s;
                    let s = session.take().unwrap();
                    finish(&ctx, s, &queue);
                }
                _ => {}
            },
            Cmd::Hotkey(HotkeyEvent::DictateUp) => {
                if let Some(s) = &mut session {
                    if s.mode == Mode::Hold && !s.tap_pending {
                        if s.down_at.elapsed().as_millis() < TAP_MS {
                            s.tap_pending = true;
                            let (tx, id) = (ctx.tx.clone(), s.id);
                            std::thread::spawn(move || {
                                std::thread::sleep(Duration::from_millis(DOUBLE_TAP_GAP_MS));
                                let _ = tx.send(Cmd::TapTimeout(id));
                            });
                        } else {
                            let s = session.take().unwrap();
                            finish(&ctx, s, &queue);
                        }
                    }
                }
            }
            Cmd::TapTimeout(id) => {
                if session.as_ref().map(|s| s.id == id && s.tap_pending).unwrap_or(false) {
                    // A single short tap: nothing to dictate.
                    cancel(&ctx, session.take().unwrap(), None);
                }
            }
            Cmd::Hotkey(HotkeyEvent::HandsFree) | Cmd::PillToggle => match &mut session {
                None if monitor.is_none() => {
                    session = start(&ctx, Mode::HandsFree, &mut next_id);
                }
                Some(s) if s.mode == Mode::Hold && !matches!(cmd, Cmd::PillToggle) => {
                    s.mode = Mode::HandsFree;
                    s.tap_pending = false;
                    emit_pill(&ctx.app, "handsfree", None, s.started.elapsed().as_millis() as u64);
                }
                Some(_) => {
                    let s = session.take().unwrap();
                    finish(&ctx, s, &queue);
                }
                _ => {}
            },
            Cmd::Hotkey(HotkeyEvent::Escape) | Cmd::PillCancel => {
                if let Some(s) = session.take() {
                    cancel(&ctx, s, Some("Cancelled".into()));
                }
            }
            Cmd::Hotkey(HotkeyEvent::OtherKey) => {
                // Ctrl + Win + D and friends: the user meant another shortcut.
                if let Some(s) = &session {
                    if s.mode == Mode::Hold && s.started.elapsed() < Duration::from_millis(700) {
                        cancel(&ctx, session.take().unwrap(), None);
                    }
                }
            }
            Cmd::Hotkey(HotkeyEvent::PasteLast) => {
                let target = paste::active_app();
                let last = ctx.store.data.lock().history.iter().find(|h| h.status != "rejected").map(|h| h.text.clone());
                if let Some(t) = last {
                    if queue.try_send(Work::PasteLast(t, target)).is_err() && session.is_none() {
                        emit_pill(&ctx.app, "error", Some("Paste queue unavailable".into()), 0);
                    }
                }
            }
            Cmd::Finished(id, result) => {
                // Older results still reach history, but cannot hide a newer recording.
                if id + 1 == next_id && session.is_none() {
                    match result {
                        Ok(msg) => emit_pill(&ctx.app, "done", msg, 0),
                        Err(e) => emit_pill(&ctx.app, "error", Some(e), 0),
                    }
                }
            }
            Cmd::MonitorStart => {
                if session.is_none() && monitor.is_none() {
                    let mic = ctx.store.settings().mic_device;
                    match Recorder::start(mic.as_deref()) {
                        Ok(r) => monitor = Some(r),
                        Err(e) => {
                            let _ = ctx.app.emit("monitor-error", e);
                        }
                    }
                }
            }
            Cmd::MonitorStop(reply) => {
                let r = match monitor.take() {
                    Some(r) => Ok(r.finish()),
                    None => Err("Not listening".into()),
                };
                let _ = reply.send(r);
            }
        }
    }
}

fn start(ctx: &Ctx, mode: Mode, next_id: &mut u64) -> Option<Session> {
    let settings = ctx.store.settings();
    if !settings.onboarding_done && ctx.engine.loaded_model().is_none() {
        emit_pill(&ctx.app, "error", Some("Finish setup in WhispARR first".into()), 0);
        crate::show_main(&ctx.app);
        return None;
    }
    let target = paste::active_app();
    let recorder = match Recorder::start(settings.mic_device.as_deref()) {
        Ok(r) => r,
        Err(e) => {
            emit_pill(&ctx.app, "error", Some(e), 0);
            return None;
        }
    };
    let duck_restore = if settings.duck_audio {
        let cur = paste::duck::get();
        if let Some(v) = cur {
            if v > settings.duck_level {
                paste::duck::set(settings.duck_level.min(v));
            }
        }
        cur
    } else {
        None
    };
    SWALLOW_ESC.store(true, Ordering::Relaxed);
    let id = *next_id;
    *next_id += 1;
    emit_pill(&ctx.app, if mode == Mode::HandsFree { "handsfree" } else { "listening" }, None, 0);
    // Warm the model while the user talks, in case it was unloaded.
    let (engine, store) = (ctx.engine.clone(), ctx.store.clone());
    std::thread::spawn(move || {
        let s = store.settings();
        let _ = engine.ensure_loaded(&store.models_dir(), &s.model);
    });
    let now = Instant::now();
    Some(Session { id, recorder, mode, started: now, down_at: now, tap_pending: false, target, duck_restore })
}

fn restore(s: &Session) {
    SWALLOW_ESC.store(false, Ordering::Relaxed);
    if let Some(v) = s.duck_restore {
        paste::duck::set(v);
    }
}

fn cancel(ctx: &Ctx, s: Session, message: Option<String>) {
    restore(&s);
    drop(s.recorder.finish());
    match message {
        Some(m) => emit_pill(&ctx.app, "error", Some(m), 0),
        None => emit_pill(&ctx.app, "idle", None, 0),
    }
}

fn finish(ctx: &Ctx, s: Session, queue: &SyncSender<Work>) {
    restore(&s);
    let duration_ms = s.started.elapsed().as_millis() as u64;
    let target = s.target;
    let pcm = s.recorder.finish();
    if duration_ms < 250 || !audio::has_speech(&pcm) {
        emit_pill(&ctx.app, "error", Some("Didn't hear anything".into()), 0);
        return;
    }
    let job = Work::Recording { id: s.id, pcm, target, duration_ms };
    if queue.try_send(job).is_err() {
        emit_pill(&ctx.app, "error", Some("Could not queue recording. Try again".into()), 0);
    } else {
        emit_pill(&ctx.app, "transcribing", None, duration_ms);
    }
}

fn style_for(store: &Store, app: Option<&str>) -> String {
    let d = store.data.lock();
    if let Some(app) = app {
        // Exact matches first, so "Visual Studio Code" doesn't land in "Visual Studio".
        for cat in &d.styles {
            if cat.apps.iter().any(|x| x.eq_ignore_ascii_case(app)) {
                return cat.style.clone();
            }
        }
        for cat in &d.styles {
            if cat.apps.iter().any(|x| crate::store::app_matches(app, x)) {
                return cat.style.clone();
            }
        }
    }
    d.styles.iter().find(|c| c.id == "other").map(|c| c.style.clone()).unwrap_or_else(|| "formal".into())
}

pub fn process_text(store: &Store, raw: &str, app: Option<&str>) -> (String, Vec<String>) {
    let style = style_for(store, app);
    let (dict, snippets, settings) = {
        let d = store.data.lock();
        (d.dictionary.clone(), d.snippets.clone(), d.settings.clone())
    };
    let out = text::process(
        raw,
        &text::Options {
            dictionary: &dict,
            snippets: &snippets,
            style: &style,
            smart_formatting: settings.smart_formatting,
            spoken_punctuation: settings.spoken_punctuation,
            filter_profanity: settings.filter_profanity,
        },
    );
    (out.text, out.snippets_used)
}

fn transcribe_and_paste(
    app: &AppHandle,
    store: &Arc<Store>,
    engine: &Arc<Engine>,
    pcm: &mut Vec<f32>,
    target: Option<ActiveApp>,
    duration_ms: u64,
) -> Result<Option<String>, String> {
    let settings = store.settings();

    // Voice check.
    let mut voice_score = None;
    let mut rejected = false;
    if settings.voice_check {
        let print = store
            .data
            .lock()
            .profiles
            .iter()
            .find(|p| Some(&p.id) == settings.active_profile.as_ref())
            .map(|p| p.print.clone())
            .filter(|p| !p.is_empty());
        if let (Some(reference), Some(sample)) = (print, voice::print(pcm)) {
            let score = voice::similarity(&reference, &sample);
            voice_score = Some(score);
            rejected = score < voice::threshold(&settings.voice_strictness);
        }
    }

    engine.ensure_loaded(&store.models_dir(), &settings.model)?;
    audio::trim_silence(pcm);
    audio::normalize(pcm);
    let prompt = text::prompt_from_dictionary(&store.data.lock().dictionary);
    let raw = engine.transcribe(pcm, &settings.language, &prompt)?;
    let app_name = target.as_ref().map(|t| t.name.clone());
    let (final_text, snippets_used) = process_text(store, &raw, app_name.as_deref());
    if final_text.is_empty() {
        return Err("Didn't catch that".into());
    }

    let (status, message) = if rejected {
        ("rejected", Some("Didn't sound like you, so nothing was typed".to_string()))
    } else {
        if paste::paste(&final_text, target.as_ref(), settings.keep_in_clipboard, settings.clipboard_history)? {
            ("pasted", None)
        } else {
            let key = if cfg!(target_os = "macos") { "Cmd + V" } else { "Ctrl + V" };
            ("copied", Some(format!("Copied. Press {key} to paste")))
        }
    };

    let words = text::word_count(&final_text);
    let id = uuid::Uuid::new_v4().to_string();
    let keep_audio = settings.keep_audio && settings.history_retention != "never";
    if keep_audio {
        let dir = store.audio_dir();
        let _ = std::fs::create_dir_all(&dir);
        let _ = audio::write_wav(&dir.join(format!("{id}.wav")), pcm);
    }
    let entry = HistoryEntry {
        id,
        text: final_text,
        raw,
        app: app_name.clone(),
        at: chrono::Utc::now(),
        duration_ms,
        words,
        profile_id: settings.active_profile.clone(),
        status: status.into(),
        voice_score,
        has_audio: keep_audio,
    };
    store.update(|d| {
        if d.settings.history_retention != "never" {
            d.history.insert(0, entry.clone());
            d.history.truncate(5000);
        }
        if status != "rejected" {
            let day = d.stats.entry(settings.active_profile.clone().unwrap_or_default()).or_default().entry(today()).or_default();
            day.words += words;
            day.dictations += 1;
            day.speaking_ms += duration_ms;
        }
        if let Some(a) = &app_name {
            if !a.is_empty() && !a.eq_ignore_ascii_case("whisparr") {
                d.seen_apps.retain(|x| x != a);
                d.seen_apps.insert(0, a.clone());
                d.seen_apps.truncate(40);
            }
        }
        for sid in &snippets_used {
            if let Some(s) = d.snippets.iter_mut().find(|s| &s.id == sid) {
                s.uses += 1;
            }
        }
    });
    store.prune_history();
    crate::emit_data(app, store);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.emit("dictated", &entry);
    }
    Ok(message)
}

/// Re-runs a saved recording through the current model and dictionary.
pub fn retry(store: &Store, engine: &Engine, id: &str) -> Result<String, String> {
    let (app_name, path) = {
        let d = store.data.lock();
        let h = d.history.iter().find(|h| h.id == id).ok_or("Not found")?;
        if !h.has_audio {
            return Err("The recording for this one is gone".into());
        }
        (h.app.clone(), store.audio_dir().join(format!("{id}.wav")))
    };
    let mut pcm = audio::read_wav(&path)?;
    let settings = store.settings();
    engine.ensure_loaded(&store.models_dir(), &settings.model)?;
    audio::normalize(&mut pcm);
    let prompt = text::prompt_from_dictionary(&store.data.lock().dictionary);
    let raw = engine.transcribe(&pcm, &settings.language, &prompt)?;
    let (t, _) = process_text(store, &raw, app_name.as_deref());
    if t.is_empty() {
        return Err("Still couldn't make that out".into());
    }
    store.update(|d| {
        if let Some(h) = d.history.iter_mut().find(|h| h.id == id) {
            h.raw = raw.clone();
            h.words = text::word_count(&t);
            h.text = t.clone();
        }
    });
    Ok(t)
}

#[cfg(test)]
mod tests {
    /// Run with WHISPARR_TEST_WAV and WHISPARR_TEST_MODEL set: cargo test --lib engine_end_to_end -- --ignored --nocapture
    #[test]
    #[ignore]
    fn engine_end_to_end() {
        let wav = std::env::var("WHISPARR_TEST_WAV").expect("WHISPARR_TEST_WAV");
        let model = std::path::PathBuf::from(std::env::var("WHISPARR_TEST_MODEL").expect("WHISPARR_TEST_MODEL"));
        let mut pcm = crate::audio::read_wav(std::path::Path::new(&wav)).unwrap();
        assert!(crate::audio::has_speech(&pcm));
        let before = pcm.len();
        crate::audio::trim_silence(&mut pcm);
        println!("trimmed {:.1}s to {:.1}s", before as f32 / 16000.0, pcm.len() as f32 / 16000.0);
        crate::audio::normalize(&mut pcm);
        let engine = crate::engine::Engine::new();
        engine.set_use_gpu(std::env::var("WHISPARR_TEST_CPU").is_err());
        let t = std::time::Instant::now();
        engine.ensure_loaded(model.parent().unwrap(), "base.en").unwrap();
        println!("load {:?}", t.elapsed());
        let mut raw = String::new();
        for run in 1..=3 {
            let t = std::time::Instant::now();
            raw = engine.transcribe(&pcm, "en", "WhispARR.").unwrap();
            println!("run {run}: transcribe {:?} for {:.1}s audio", t.elapsed(), pcm.len() as f32 / 16000.0);
        }
        for secs in [3usize, 6, 9] {
            let t = std::time::Instant::now();
            let part = engine.transcribe(&pcm[..secs * 16000], "en", "WhispARR.").unwrap();
            println!("{secs}s clip: {:?} {part}", t.elapsed());
        }
        println!("raw: {raw}");
        let snippets = vec![crate::store::Snippet { id: "1".into(), cue: "my email".into(), text: "sam@example.com".into(), created_at: chrono::Utc::now(), uses: 0 }];
        for style in ["formal", "casual", "very-casual"] {
            let out = crate::text::process(&raw, &crate::text::Options { dictionary: &[], snippets: &snippets, style, smart_formatting: true, spoken_punctuation: true, filter_profanity: false });
            println!("--- {style}\n{}", out.text);
        }
        let print = crate::voice::print(&pcm).unwrap();
        println!("self-similarity {}", crate::voice::similarity(&print, &print));
    }
}
