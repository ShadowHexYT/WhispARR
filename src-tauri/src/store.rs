//! Everything WhispARR remembers, kept in one JSON file in the app data folder.

use chrono::{DateTime, Local, NaiveDate, Utc};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Shortcut {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub meta: bool,
    /// macOS Fn / Globe key.
    #[serde(default)]
    pub fn_key: bool,
    /// Platform key code of the non-modifier key, if any (VK code on Windows, keycode on macOS).
    pub key: Option<u32>,
    /// Display name for `key`, as recorded in the UI.
    #[serde(default)]
    pub key_label: Option<String>,
}

impl Shortcut {
    pub fn is_empty(&self) -> bool {
        !self.ctrl && !self.alt && !self.shift && !self.meta && !self.fn_key && self.key.is_none()
    }
}

pub fn default_dictate_shortcut() -> Shortcut {
    if cfg!(target_os = "macos") {
        Shortcut { fn_key: true, ..Default::default() }
    } else {
        Shortcut { ctrl: true, meta: true, ..Default::default() }
    }
}

pub fn default_hands_free_shortcut() -> Option<Shortcut> {
    if cfg!(target_os = "macos") {
        Some(Shortcut { fn_key: true, key: Some(49), key_label: Some("Space".into()), ..Default::default() })
    } else {
        Some(Shortcut { ctrl: true, meta: true, key: Some(0x20), key_label: Some("Space".into()), ..Default::default() })
    }
}

pub fn default_paste_last_shortcut() -> Option<Shortcut> {
    if cfg!(target_os = "macos") {
        Some(Shortcut { meta: true, ctrl: true, key: Some(9), key_label: Some("V".into()), ..Default::default() })
    } else {
        Some(Shortcut { shift: true, alt: true, key: Some(0x5A), key_label: Some("Z".into()), ..Default::default() })
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub name: String,
    pub theme: String,
    pub appearance: String,
    pub onboarding_done: bool,
    pub dictate_shortcut: Shortcut,
    pub hands_free_shortcut: Option<Shortcut>,
    pub paste_last_shortcut: Option<Shortcut>,
    pub mic_device: Option<String>,
    pub model: String,
    pub language: String,
    /// Run the speech model on the graphics card when there is one (Vulkan on Windows, Metal on Mac).
    pub use_gpu: bool,
    pub sounds: bool,
    pub sound_volume: f32,
    pub pill_always: bool,
    pub pill_position: String,
    pub duck_audio: bool,
    pub duck_level: f32,
    pub keep_in_clipboard: bool,
    pub clipboard_history: bool,
    pub launch_at_login: bool,
    pub close_to_tray: bool,
    pub smart_formatting: bool,
    pub spoken_punctuation: bool,
    pub filter_profanity: bool,
    pub voice_check: bool,
    pub voice_strictness: String,
    pub active_profile: Option<String>,
    pub history_retention: String,
    pub keep_audio: bool,
    pub auto_update: bool,
    pub tips_dismissed: Vec<String>,
    pub retro: bool,
    pub dev_unlocked: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            name: String::new(),
            theme: "ink".into(),
            appearance: "dark".into(),
            onboarding_done: false,
            dictate_shortcut: default_dictate_shortcut(),
            hands_free_shortcut: default_hands_free_shortcut(),
            paste_last_shortcut: default_paste_last_shortcut(),
            mic_device: None,
            model: "base.en".into(),
            language: "en".into(),
            use_gpu: true,
            sounds: true,
            sound_volume: 0.5,
            pill_always: false,
            pill_position: "bottom".into(),
            duck_audio: false,
            duck_level: 0.2,
            keep_in_clipboard: false,
            clipboard_history: false,
            launch_at_login: true,
            close_to_tray: true,
            smart_formatting: true,
            spoken_punctuation: true,
            filter_profanity: false,
            voice_check: false,
            voice_strictness: "balanced".into(),
            active_profile: None,
            history_retention: "forever".into(),
            keep_audio: true,
            auto_update: true,
            tips_dismissed: vec![],
            retro: false,
            dev_unlocked: false,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub text: String,
    pub raw: String,
    pub app: Option<String>,
    pub at: DateTime<Utc>,
    pub duration_ms: u64,
    pub words: u32,
    pub profile_id: Option<String>,
    /// "pasted" | "copied" | "rejected" | "failed"
    pub status: String,
    pub voice_score: Option<f32>,
    pub has_audio: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DictionaryEntry {
    pub id: String,
    pub term: String,
    /// When set, "term" is what you say and this is what gets written.
    pub replacement: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Snippet {
    pub id: String,
    pub cue: String,
    pub text: String,
    pub created_at: DateTime<Utc>,
    #[serde(default)]
    pub uses: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StyleCategory {
    pub id: String,
    pub name: String,
    /// "formal" | "casual" | "very-casual" | "code"
    pub style: String,
    pub apps: Vec<String>,
}

pub fn default_styles() -> Vec<StyleCategory> {
    let mk = |id: &str, name: &str, style: &str, apps: &[&str]| StyleCategory {
        id: id.into(),
        name: name.into(),
        style: style.into(),
        apps: apps.iter().map(|a| a.to_string()).collect(),
    };
    vec![
        mk("personal", "Personal messages", "casual", &["Discord", "WhatsApp", "Messages", "Telegram", "Signal", "Messenger"]),
        mk("work", "Work messages", "casual", &["Slack", "Teams"]),
        mk("email", "Email", "formal", &["Outlook", "Mail", "Thunderbird", "Spark"]),
        mk("code", "Coding", "code", &["Visual Studio Code", "Cursor", "Windsurf", "Zed", "Terminal", "iTerm", "Warp", "IntelliJ", "Rider", "Visual Studio"]),
        mk("other", "Everything else", "formal", &[]),
    ]
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceProfile {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub color: String,
    pub created_at: DateTime<Utc>,
    pub samples: u32,
    /// Averaged voice print; empty until trained.
    pub print: Vec<f32>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DayStat {
    pub words: u32,
    pub dictations: u32,
    pub speaking_ms: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Data {
    pub version: u32,
    pub settings: Settings,
    pub history: Vec<HistoryEntry>,
    pub dictionary: Vec<DictionaryEntry>,
    pub snippets: Vec<Snippet>,
    pub styles: Vec<StyleCategory>,
    pub profiles: Vec<VoiceProfile>,
    /// profile id ("" for no profile) -> date -> stats
    pub stats: BTreeMap<String, BTreeMap<NaiveDate, DayStat>>,
    pub seen_apps: Vec<String>,
    pub imported_v1: bool,
}

impl Default for Data {
    fn default() -> Self {
        Self {
            version: 2,
            settings: Settings::default(),
            history: vec![],
            dictionary: vec![],
            snippets: vec![],
            styles: default_styles(),
            profiles: vec![],
            stats: BTreeMap::new(),
            seen_apps: vec![],
            imported_v1: false,
        }
    }
}

pub struct Store {
    pub dir: PathBuf,
    pub data: Mutex<Data>,
}

impl Store {
    pub fn open(dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&dir);
        let path = dir.join("whisparr.json");
        let data = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| match serde_json::from_str::<Data>(&s) {
                Ok(d) => Some(d),
                Err(e) => {
                    log::error!("data file unreadable, keeping a copy: {e}");
                    let _ = std::fs::copy(&path, dir.join("whisparr.broken.json"));
                    None
                }
            })
            .unwrap_or_default();
        let mut data = data;
        // Early 2.0 builds listed raw process names; swap them for readable app names.
        let legacy = ["olk", "ms-teams", "Microsoft Teams", "idea64", "rider64", "devenv", "WindowsTerminal", "iTerm2", "Code"];
        if data.styles.iter().any(|c| c.apps.iter().any(|a| legacy.contains(&a.as_str()))) {
            let fresh = default_styles();
            for c in data.styles.iter_mut() {
                if let Some(f) = fresh.iter().find(|f| f.id == c.id) {
                    c.apps = f.apps.clone();
                }
            }
        }
        Self { dir, data: Mutex::new(data) }
    }

    pub fn models_dir(&self) -> PathBuf {
        self.dir.join("models")
    }

    pub fn audio_dir(&self) -> PathBuf {
        self.dir.join("recordings")
    }

    /// Writes atomically (temp file + rename) so a crash never leaves half a file.
    pub fn save(&self) {
        let json = {
            let d = self.data.lock();
            serde_json::to_string_pretty(&*d)
        };
        let Ok(json) = json else { return };
        let path = self.dir.join("whisparr.json");
        let tmp = self.dir.join("whisparr.json.tmp");
        if std::fs::write(&tmp, json).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }

    pub fn update<R>(&self, f: impl FnOnce(&mut Data) -> R) -> R {
        let r = {
            let mut d = self.data.lock();
            f(&mut d)
        };
        self.save();
        r
    }

    pub fn settings(&self) -> Settings {
        self.data.lock().settings.clone()
    }

    /// Drops history older than the retention setting, plus orphaned audio files.
    pub fn prune_history(&self) {
        let audio_dir = self.audio_dir();
        self.update(|d| {
            let keep_days: Option<i64> = match d.settings.history_retention.as_str() {
                "never" => Some(0),
                "7d" => Some(7),
                "30d" => Some(30),
                _ => None,
            };
            if let Some(days) = keep_days {
                let cutoff = Utc::now() - chrono::Duration::days(days);
                d.history.retain(|h| h.at > cutoff);
            }
            // Keep audio for the 20 newest entries only.
            for (i, h) in d.history.iter_mut().enumerate() {
                if h.has_audio && (i >= 20 || !d.settings.keep_audio) {
                    let _ = std::fs::remove_file(audio_dir.join(format!("{}.wav", h.id)));
                    h.has_audio = false;
                }
            }
        });
    }
}

pub fn today() -> NaiveDate {
    Local::now().date_naive()
}

/// True when an app name like "Microsoft Outlook" belongs to a style entry like "Outlook".
pub fn app_matches(app: &str, entry: &str) -> bool {
    let (a, e) = (app.to_lowercase(), entry.to_lowercase());
    !e.is_empty() && (a == e || a.contains(&e) || (e.len() > 4 && e.contains(&a)))
}
