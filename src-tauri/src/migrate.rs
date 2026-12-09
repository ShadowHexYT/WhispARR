//! Brings over the dictionary, profiles, history and model from WhispARR 1.x (Electron).

use crate::store::{DictionaryEntry, HistoryEntry, Store, VoiceProfile};
use chrono::Utc;
use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;

fn candidates() -> Vec<PathBuf> {
    let mut v = vec![];
    if let Some(cfg) = dirs::config_dir() {
        for name in ["whisparr", "WhispARR"] {
            v.push(cfg.join(name).join("whisparr.json"));
        }
    }
    v
}

pub fn find() -> Option<PathBuf> {
    candidates().into_iter().find(|p| p.exists())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub dictionary: usize,
    pub profiles: usize,
    pub history: usize,
    pub model: bool,
}

pub fn import(store: &Store) -> Result<ImportSummary, String> {
    let path = find().ok_or("No WhispARR 1 data found on this computer")?;
    let v: Value = serde_json::from_str(&std::fs::read_to_string(&path).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let now = Utc::now();
    let mut summary = ImportSummary { dictionary: 0, profiles: 0, history: 0, model: false };

    // Reuse the old model file if it's one we know.
    if let Some(model) = v.pointer("/settings/whisperModelPath").and_then(|m| m.as_str()) {
        let src = PathBuf::from(model);
        if let Some(file) = src.file_name().and_then(|f| f.to_str()) {
            let dest = store.models_dir().join(file);
            if src.exists() && !dest.exists() && crate::engine::catalog(&store.models_dir()).iter().any(|m| crate::engine::model_path(&store.models_dir(), m.id).map(|p| p.ends_with(file)).unwrap_or(false)) {
                let _ = std::fs::create_dir_all(store.models_dir());
                summary.model = std::fs::copy(&src, &dest).is_ok();
            }
        }
    }

    store.update(|d| {
        if let Some(entries) = v.get("manualDictionary").and_then(|x| x.as_array()) {
            for e in entries {
                let Some(term) = e.get("term").and_then(|t| t.as_str()).map(str::trim).filter(|t| !t.is_empty()) else { continue };
                if d.dictionary.iter().any(|x| x.term.eq_ignore_ascii_case(term)) {
                    continue;
                }
                d.dictionary.push(DictionaryEntry {
                    id: uuid::Uuid::new_v4().to_string(),
                    term: term.to_string(),
                    replacement: e.get("replacement").and_then(|r| r.as_str()).map(str::to_string).filter(|r| !r.trim().is_empty()),
                    created_at: now,
                });
                summary.dictionary += 1;
            }
        }
        if let Some(profiles) = v.get("voiceProfiles").and_then(|x| x.as_array()) {
            let colors = ["#a3e3c4", "#7cc9ff", "#ffb86b", "#c9a7ff", "#ff8fa3"];
            for (i, p) in profiles.iter().enumerate() {
                let Some(name) = p.get("name").and_then(|n| n.as_str()) else { continue };
                if d.profiles.iter().any(|x| x.name == name) {
                    continue;
                }
                // Old voice prints use a different format, so profiles need a fresh sample.
                d.profiles.push(VoiceProfile {
                    id: uuid::Uuid::new_v4().to_string(),
                    name: name.to_string(),
                    icon: "mic".into(),
                    color: colors[i % colors.len()].into(),
                    created_at: now,
                    samples: 0,
                    print: vec![],
                });
                summary.profiles += 1;
            }
        }
        if let Some(hist) = v.get("transcriptHistory").and_then(|x| x.as_array()) {
            for (i, h) in hist.iter().enumerate() {
                let Some(t) = h.as_str().filter(|t| !t.trim().is_empty()) else { continue };
                d.history.push(HistoryEntry {
                    id: uuid::Uuid::new_v4().to_string(),
                    text: t.to_string(),
                    raw: t.to_string(),
                    app: None,
                    at: now - chrono::Duration::minutes(i as i64 + 1),
                    duration_ms: 0,
                    words: crate::text::word_count(t),
                    profile_id: None,
                    status: "pasted".into(),
                    voice_score: None,
                    has_audio: false,
                });
                summary.history += 1;
            }
            d.history.sort_by(|a, b| b.at.cmp(&a.at));
        }
        if let Some(words) = v.pointer("/stats/totalWords").and_then(|w| w.as_u64()) {
            // Keep lifetime words as one entry on the day before the import.
            let day = crate::store::today() - chrono::Duration::days(1);
            let e = d.stats.entry(String::new()).or_default().entry(day).or_default();
            e.words = e.words.max(words as u32);
        }
        if let Some(name) = v.pointer("/voiceProfiles/0/name").and_then(|n| n.as_str()) {
            if d.settings.name.is_empty() {
                d.settings.name = name.to_string();
            }
        }
        d.imported_v1 = true;
    });
    Ok(summary)
}
