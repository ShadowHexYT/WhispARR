mod audio;
mod dictation;
mod engine;
mod hotkey;
mod migrate;
mod paste;
mod pill;
mod store;
mod text;
mod voice;

use dictation::Cmd;
use engine::Engine;
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::Value;
use std::sync::mpsc::{channel, Sender};
use std::sync::Arc;
use store::{DictionaryEntry, Snippet, StyleCategory, Store, VoiceProfile};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};

struct Ctl(Mutex<Sender<Cmd>>);

type St<'a> = State<'a, Arc<Store>>;

fn send(ctl: &Ctl, cmd: Cmd) {
    let _ = ctl.0.lock().send(cmd);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Boot {
    data: store::Data,
    platform: &'static str,
    version: String,
    models: Vec<engine::ModelInfo>,
    model_loaded: Option<String>,
    hotkey_permission: bool,
    v1_found: bool,
}

pub fn emit_data(app: &AppHandle, store: &Store) {
    let data = store.data.lock().clone();
    let _ = app.emit("data", data);
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn platform() -> &'static str {
    if cfg!(target_os = "macos") {
        "mac"
    } else {
        "windows"
    }
}

fn apply_bindings(s: &store::Settings) {
    hotkey::set_bindings(hotkey::Bindings {
        dictate: s.dictate_shortcut.clone(),
        hands_free: s.hands_free_shortcut.clone().filter(|x| !x.is_empty()),
        paste_last: s.paste_last_shortcut.clone().filter(|x| !x.is_empty()),
    });
}

fn load_model_async(app: &AppHandle) {
    let (store, engine) = (app.state::<Arc<Store>>().inner().clone(), app.state::<Arc<Engine>>().inner().clone());
    let app = app.clone();
    std::thread::spawn(move || {
        let id = store.settings().model;
        let _ = app.emit("model-state", serde_json::json!({ "loading": true, "model": id }));
        let r = engine.ensure_loaded(&store.models_dir(), &id);
        let _ = app.emit("model-state", serde_json::json!({ "loading": false, "model": engine.loaded_model(), "error": r.err() }));
    });
}

// ---------------------------------------------------------------- commands

#[tauri::command]
fn boot(app: AppHandle, store: St, engine: State<Arc<Engine>>) -> Boot {
    Boot {
        data: store.data.lock().clone(),
        platform: platform(),
        version: app.package_info().version.to_string(),
        models: engine::catalog(&store.models_dir()),
        model_loaded: engine.loaded_model(),
        hotkey_permission: hotkey::has_permission(),
        v1_found: migrate::find().is_some(),
    }
}

/// Merges a partial settings object and applies side effects.
#[tauri::command]
fn update_settings(app: AppHandle, store: St, engine: State<Arc<Engine>>, patch: Value) -> Result<store::Data, String> {
    let before = store.settings();
    let mut merged = serde_json::to_value(&before).map_err(|e| e.to_string())?;
    if let (Some(m), Some(p)) = (merged.as_object_mut(), patch.as_object()) {
        for (k, v) in p {
            m.insert(k.clone(), v.clone());
        }
    }
    let after: store::Settings = serde_json::from_value(merged).map_err(|e| e.to_string())?;
    store.update(|d| d.settings = after.clone());
    apply_bindings(&after);
    if before.model != after.model || before.use_gpu != after.use_gpu {
        engine.set_use_gpu(after.use_gpu);
        engine.unload();
        load_model_async(&app);
    }
    if before.launch_at_login != after.launch_at_login {
        use tauri_plugin_autostart::ManagerExt;
        let al = app.autolaunch();
        let _ = if after.launch_at_login { al.enable() } else { al.disable() };
    }
    if before.pill_always != after.pill_always || before.pill_position != after.pill_position {
        pill::position(&app);
        pill::refresh_visibility(&app);
    }
    if before.history_retention != after.history_retention || before.keep_audio != after.keep_audio {
        store.prune_history();
    }
    emit_data(&app, &store);
    Ok(store.data.lock().clone())
}

#[tauri::command]
fn dictionary_save(app: AppHandle, store: St, entry: DictionaryEntry) -> store::Data {
    store.update(|d| match d.dictionary.iter_mut().find(|e| e.id == entry.id) {
        Some(e) => *e = entry,
        None => d.dictionary.insert(0, entry),
    });
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn dictionary_delete(app: AppHandle, store: St, id: String) -> store::Data {
    store.update(|d| d.dictionary.retain(|e| e.id != id));
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn snippet_save(app: AppHandle, store: St, snippet: Snippet) -> store::Data {
    store.update(|d| match d.snippets.iter_mut().find(|e| e.id == snippet.id) {
        Some(e) => *e = snippet,
        None => d.snippets.insert(0, snippet),
    });
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn snippet_delete(app: AppHandle, store: St, id: String) -> store::Data {
    store.update(|d| d.snippets.retain(|e| e.id != id));
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn styles_save(app: AppHandle, store: St, styles: Vec<StyleCategory>) -> store::Data {
    store.update(|d| d.styles = styles);
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn style_preview(text: String, style: String) -> String {
    text::apply_style(&text::smart_formatting(&text), &style)
}

#[tauri::command]
fn history_delete(app: AppHandle, store: St, id: String) -> store::Data {
    let _ = std::fs::remove_file(store.audio_dir().join(format!("{id}.wav")));
    store.update(|d| d.history.retain(|h| h.id != id));
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn history_clear(app: AppHandle, store: St) -> store::Data {
    let _ = std::fs::remove_dir_all(store.audio_dir());
    store.update(|d| d.history.clear());
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
async fn history_retry(app: AppHandle, store: State<'_, Arc<Store>>, engine: State<'_, Arc<Engine>>, id: String) -> Result<String, String> {
    let (store, engine) = (store.inner().clone(), engine.inner().clone());
    let r = tauri::async_runtime::spawn_blocking(move || dictation::retry(&store, &engine, &id).map(|t| (t, store)))
        .await
        .map_err(|e| e.to_string())??;
    emit_data(&app, &r.1);
    Ok(r.0)
}

#[tauri::command]
fn copy_text(text: String) -> Result<(), String> {
    paste::set_clipboard(&text, false)
}

#[tauri::command]
fn profile_save(app: AppHandle, store: St, profile: VoiceProfile) -> store::Data {
    store.update(|d| {
        match d.profiles.iter_mut().find(|p| p.id == profile.id) {
            Some(p) => {
                p.name = profile.name;
                p.icon = profile.icon;
                p.color = profile.color;
            }
            None => {
                if d.settings.active_profile.is_none() {
                    d.settings.active_profile = Some(profile.id.clone());
                }
                d.profiles.push(profile);
            }
        }
    });
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn profile_delete(app: AppHandle, store: St, id: String) -> store::Data {
    store.update(|d| {
        d.profiles.retain(|p| p.id != id);
        d.stats.remove(&id);
        if d.settings.active_profile.as_deref() == Some(&id) {
            d.settings.active_profile = d.profiles.first().map(|p| p.id.clone());
        }
    });
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn profile_reset_voice(app: AppHandle, store: St, id: String) -> store::Data {
    store.update(|d| {
        if let Some(p) = d.profiles.iter_mut().find(|p| p.id == id) {
            p.print.clear();
            p.samples = 0;
        }
    });
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn listen_start(ctl: State<Ctl>) {
    send(&ctl, Cmd::MonitorStart);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TrainResult {
    ok: bool,
    message: String,
    samples: u32,
    match_score: Option<f32>,
}

/// Stops listening. With a profile id, the clip becomes a voice sample for that profile.
#[tauri::command]
async fn listen_stop(app: AppHandle, ctl: State<'_, Ctl>, store: State<'_, Arc<Store>>, profile_id: Option<String>) -> Result<TrainResult, String> {
    let (tx, rx) = channel();
    send(&ctl, Cmd::MonitorStop(tx));
    let pcm = tauri::async_runtime::spawn_blocking(move || rx.recv().map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())???;
    let Some(pid) = profile_id else {
        return Ok(TrainResult { ok: audio::has_speech(&pcm), message: String::new(), samples: 0, match_score: None });
    };
    if !audio::has_speech(&pcm) {
        return Ok(TrainResult { ok: false, message: "Didn't hear enough. Read the whole passage out loud.".into(), samples: 0, match_score: None });
    }
    let Some(print) = voice::print(&pcm) else {
        return Ok(TrainResult { ok: false, message: "That was too short. Keep reading for a few more seconds.".into(), samples: 0, match_score: None });
    };
    let r = store.update(|d| {
        let p = d.profiles.iter_mut().find(|p| p.id == pid)?;
        let score = if p.print.is_empty() { None } else { Some(voice::similarity(&p.print, &print)) };
        p.print = voice::merge(&p.print, p.samples, &print);
        p.samples += 1;
        Some((p.samples, score))
    });
    emit_data(&app, &store);
    match r {
        Some((samples, score)) => Ok(TrainResult { ok: true, message: "Saved".into(), samples, match_score: score }),
        None => Err("Profile not found".into()),
    }
}

#[tauri::command]
fn models_list(store: St) -> Vec<engine::ModelInfo> {
    engine::catalog(&store.models_dir())
}

#[tauri::command]
async fn model_download(app: AppHandle, store: State<'_, Arc<Store>>, id: String) -> Result<(), String> {
    let dir = store.models_dir();
    engine::download(app.clone(), dir, id.clone()).await?;
    if store.settings().model == id {
        load_model_async(&app);
    }
    Ok(())
}

#[tauri::command]
fn model_delete(store: St, engine: State<Arc<Engine>>, id: String) -> Result<(), String> {
    if engine.loaded_model().as_deref() == Some(&id) {
        engine.unload();
    }
    if let Some(p) = engine::model_path(&store.models_dir(), &id) {
        let _ = std::fs::remove_file(p);
    }
    Ok(())
}

#[tauri::command]
fn model_load(app: AppHandle) {
    load_model_async(&app);
}

#[tauri::command]
fn mics_list() -> Vec<audio::MicInfo> {
    audio::list_mics()
}

#[tauri::command]
fn shortcut_capture(on: bool) {
    if on {
        hotkey::begin_capture();
    } else {
        hotkey::end_capture();
    }
}

#[tauri::command]
fn shortcut_label(shortcut: store::Shortcut) -> String {
    hotkey::label(&shortcut)
}

#[tauri::command]
fn set_paused(app: AppHandle, paused: bool) {
    hotkey::PAUSED.store(paused, std::sync::atomic::Ordering::Relaxed);
    let _ = app.emit("paused", paused);
}

#[tauri::command]
fn pill_bounds(x: f64, y: f64, w: f64, h: f64) {
    pill::set_bounds(x, y, w, h);
}

#[tauri::command]
fn pill_toggle(ctl: State<Ctl>) {
    send(&ctl, Cmd::PillToggle);
}

#[tauri::command]
fn pill_cancel(ctl: State<Ctl>) {
    send(&ctl, Cmd::PillCancel);
}

#[tauri::command]
fn hotkey_permission() -> bool {
    hotkey::has_permission()
}

#[tauri::command]
fn open_permission(kind: String) {
    #[cfg(target_os = "macos")]
    {
        let url = match kind.as_str() {
            "microphone" => "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
            "input" => "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent",
            _ => "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
        };
        if kind == "accessibility" {
            extern "C" {
                fn AXIsProcessTrustedWithOptions(options: *const std::ffi::c_void) -> bool;
            }
            use core_foundation::base::TCFType;
            use core_foundation::boolean::CFBoolean;
            use core_foundation::dictionary::CFDictionary;
            use core_foundation::string::CFString;
            let key = CFString::new("AXTrustedCheckOptionPrompt");
            let dict = CFDictionary::from_CFType_pairs(&[(key, CFBoolean::true_value())]);
            unsafe {
                AXIsProcessTrustedWithOptions(dict.as_concrete_TypeRef() as *const _);
            }
            return;
        }
        let _ = std::process::Command::new("open").arg(url).status();
    }
    #[cfg(windows)]
    {
        if kind == "microphone" {
            let _ = std::process::Command::new("cmd").args(["/C", "start", "ms-settings:privacy-microphone"]).status();
        }
    }
}

#[tauri::command]
fn import_v1(app: AppHandle, store: St) -> Result<migrate::ImportSummary, String> {
    let r = migrate::import(&store)?;
    if r.model {
        load_model_async(&app);
    }
    emit_data(&app, &store);
    Ok(r)
}

#[tauri::command]
fn export_data(store: St) -> Result<String, String> {
    let dir = dirs::download_dir().or_else(dirs::document_dir).ok_or("No Downloads folder")?;
    let path = dir.join(format!("WhispARR export {}.json", chrono::Local::now().format("%Y-%m-%d %H%M")));
    let mut data = store.data.lock().clone();
    for p in data.profiles.iter_mut() {
        p.print.clear();
    }
    std::fs::write(&path, serde_json::to_string_pretty(&data).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn reset_all(app: AppHandle, store: St) -> store::Data {
    let _ = std::fs::remove_dir_all(store.audio_dir());
    store.update(|d| {
        let keep_model = d.settings.model.clone();
        *d = store::Data::default();
        d.settings.model = keep_model;
    });
    apply_bindings(&store.settings());
    emit_data(&app, &store);
    store.data.lock().clone()
}

#[tauri::command]
fn diagnostics(app: AppHandle, store: St, engine: State<Arc<Engine>>) -> Value {
    let d = store.data.lock();
    serde_json::json!({
        "version": app.package_info().version.to_string(),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "dataDir": store.dir.to_string_lossy(),
        "modelsDir": store.models_dir().to_string_lossy(),
        "model": d.settings.model,
        "modelLoaded": engine.loaded_model(),
        "threads": std::thread::available_parallelism().map(|n| n.get()).unwrap_or(0),
        "history": d.history.len(),
        "dictionary": d.dictionary.len(),
        "snippets": d.snippets.len(),
        "profiles": d.profiles.len(),
        "seenApps": d.seen_apps,
        "hotkeyPermission": hotkey::has_permission(),
        "paused": hotkey::PAUSED.load(std::sync::atomic::Ordering::Relaxed),
    })
}

/// Lets the Developer page show any pill state without dictating.
#[tauri::command]
fn pill_preview(app: AppHandle, phase: String, message: Option<String>) {
    let phase: &'static str = match phase.as_str() {
        "listening" => "listening",
        "handsfree" => "handsfree",
        "transcribing" => "transcribing",
        "error" => "error",
        "done" => "done",
        _ => "idle",
    };
    let _ = app.emit("pill-state", dictation::PillState { phase, message, elapsed_ms: 0 });
    pill::on_phase(&app, phase);
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

// ---------------------------------------------------------------- setup

fn create_main(app: &AppHandle, visible: bool) -> tauri::Result<()> {
    let b = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("WhispARR")
        .inner_size(1180.0, 760.0)
        .min_inner_size(900.0, 600.0)
        .center()
        .visible(visible);
    #[cfg(target_os = "macos")]
    let b = b.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
    #[cfg(not(target_os = "macos"))]
    let b = b.decorations(false).shadow(true);
    let w = b.build()?;
    let app2 = app.clone();
    w.on_window_event(move |e| {
        if let WindowEvent::CloseRequested { api, .. } = e {
            if app2.state::<Arc<Store>>().settings().close_to_tray {
                api.prevent_close();
                if let Some(w) = app2.get_webview_window("main") {
                    let _ = w.hide();
                }
            } else {
                app2.exit(0);
            }
        }
    });
    Ok(())
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open WhispARR", true, None::<&str>)?;
    let pause = CheckMenuItem::with_id(app, "pause", "Pause dictation", true, false, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit WhispARR", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &pause, &PredefinedMenuItem::separator(app)?, &quit])?;
    let pause2 = pause.clone();
    TrayIconBuilder::with_id("tray")
        .icon(app.default_window_icon().cloned().expect("icon"))
        .tooltip("WhispARR")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, e| match e.id.as_ref() {
            "open" => show_main(app),
            "pause" => {
                let p = !hotkey::PAUSED.load(std::sync::atomic::Ordering::Relaxed);
                hotkey::PAUSED.store(p, std::sync::atomic::Ordering::Relaxed);
                let _ = pause2.set_checked(p);
                let _ = app.emit("paused", p);
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let handle = app.handle().clone();
            let dir = app.path().app_data_dir().expect("app data dir");
            let store = Arc::new(Store::open(dir));
            store.prune_history();
            let engine = Arc::new(Engine::new());
            let settings = store.settings();
            engine.set_use_gpu(settings.use_gpu);
            apply_bindings(&settings);

            let (tx, rx) = channel::<Cmd>();
            app.manage(store.clone());
            app.manage(engine.clone());
            app.manage(Ctl(Mutex::new(tx.clone())));

            // Shortcut events feed the controller.
            let (htx, hrx) = channel();
            hotkey::start(htx);
            let tx2 = tx.clone();
            std::thread::spawn(move || {
                while let Ok(e) = hrx.recv() {
                    if tx2.send(Cmd::Hotkey(e)).is_err() {
                        break;
                    }
                }
            });
            let cap_app = handle.clone();
            hotkey::set_capture_handler(move |c| {
                let _ = cap_app.emit("shortcut-captured", c);
            });

            let ctx = dictation::Ctx { app: handle.clone(), store: store.clone(), engine: engine.clone(), tx: tx.clone() };
            std::thread::Builder::new().name("dictation".into()).spawn(move || dictation::run(ctx, rx))?;

            let hidden = std::env::args().any(|a| a == "--hidden") && settings.onboarding_done;
            create_main(&handle, !hidden)?;
            pill::create(&handle)?;
            pill::start_hover_watch(handle.clone());
            create_tray(&handle)?;
            if settings.onboarding_done {
                pill::refresh_visibility(&handle);
            }
            load_model_async(&handle);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            boot,
            update_settings,
            dictionary_save,
            dictionary_delete,
            snippet_save,
            snippet_delete,
            styles_save,
            style_preview,
            history_delete,
            history_clear,
            history_retry,
            copy_text,
            profile_save,
            profile_delete,
            profile_reset_voice,
            listen_start,
            listen_stop,
            models_list,
            model_download,
            model_delete,
            model_load,
            mics_list,
            shortcut_capture,
            shortcut_label,
            set_paused,
            pill_bounds,
            pill_toggle,
            pill_cancel,
            hotkey_permission,
            open_permission,
            import_v1,
            export_data,
            reset_all,
            diagnostics,
            pill_preview,
            quit
        ])
        .run(tauri::generate_context!())
        .expect("error while running WhispARR");
}
