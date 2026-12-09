//! whisper.cpp, compiled in. The model stays loaded between dictations so text comes back fast.

use futures_util::StreamExt;
use parking_lot::Mutex;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub blurb: &'static str,
    pub size_mb: u32,
    pub english_only: bool,
    pub installed: bool,
}

const CATALOG: &[(&str, &str, &str, u32, bool, &str)] = &[
    ("tiny.en", "Tiny", "Instant, rough on names", 75, true, "ggml-tiny.en.bin"),
    ("base.en", "Base", "Fast and accurate for everyday English", 142, true, "ggml-base.en.bin"),
    ("small.en", "Small", "Sharper with names and jargon, a little slower", 466, true, "ggml-small.en.bin"),
    ("large-v3-turbo", "Large turbo", "Best accuracy and 99 languages, needs a strong CPU or Mac", 574, false, "ggml-large-v3-turbo-q5_0.bin"),
    ("base", "Base multilingual", "Fast, any language", 142, false, "ggml-base.bin"),
    ("small", "Small multilingual", "Better with accents and other languages", 466, false, "ggml-small.bin"),
];

fn file_for(id: &str) -> Option<&'static str> {
    CATALOG.iter().find(|m| m.0 == id).map(|m| m.5)
}

pub fn model_path(models_dir: &Path, id: &str) -> Option<PathBuf> {
    file_for(id).map(|f| models_dir.join(f))
}

pub fn is_english_only(id: &str) -> bool {
    CATALOG.iter().find(|m| m.0 == id).map(|m| m.4).unwrap_or(false)
}

pub fn catalog(models_dir: &Path) -> Vec<ModelInfo> {
    CATALOG
        .iter()
        .map(|&(id, name, blurb, size_mb, english_only, file)| ModelInfo {
            id,
            name,
            blurb,
            size_mb,
            english_only,
            installed: models_dir.join(file).exists(),
        })
        .collect()
}

pub struct Engine {
    loaded: Mutex<Option<(String, WhisperContext)>>,
    pub loading: Mutex<bool>,
}

impl Engine {
    pub fn new() -> Self {
        Self { loaded: Mutex::new(None), loading: Mutex::new(false) }
    }

    pub fn loaded_model(&self) -> Option<String> {
        self.loaded.lock().as_ref().map(|(id, _)| id.clone())
    }

    pub fn unload(&self) {
        *self.loaded.lock() = None;
    }

    pub fn ensure_loaded(&self, models_dir: &Path, id: &str) -> Result<(), String> {
        if self.loaded.lock().as_ref().map(|(m, _)| m == id).unwrap_or(false) {
            return Ok(());
        }
        let path = model_path(models_dir, id).ok_or("Unknown model")?;
        if !path.exists() {
            return Err("Speech model not downloaded yet".into());
        }
        *self.loading.lock() = true;
        let mut params = WhisperContextParameters::default();
        params.use_gpu(cfg!(target_os = "macos"));
        let ctx = WhisperContext::new_with_params(&path.to_string_lossy(), params)
            .map_err(|e| format!("Could not load the speech model: {e}"));
        *self.loading.lock() = false;
        *self.loaded.lock() = Some((id.to_string(), ctx?));
        Ok(())
    }

    /// `prompt` biases spelling toward dictionary words.
    pub fn transcribe(&self, pcm: &[f32], language: &str, prompt: &str) -> Result<String, String> {
        let guard = self.loaded.lock();
        let (model_id, ctx) = guard.as_ref().ok_or("Speech model not loaded")?;
        let mut state = ctx.create_state().map_err(|e| e.to_string())?;
        let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
        let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).saturating_sub(2).clamp(2, 16);
        params.set_n_threads(threads as i32);
        let lang = if is_english_only(model_id) { "en" } else { language };
        params.set_language(Some(if lang == "auto" { "auto" } else { lang }));
        params.set_no_timestamps(true);
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_special(false);
        params.set_print_timestamps(false);
        params.set_suppress_blank(true);
        params.set_no_context(true);
        if !prompt.is_empty() {
            params.set_initial_prompt(prompt);
        }
        // Pad short clips: whisper hallucinates on very short input.
        let mut audio = pcm.to_vec();
        let min = crate::audio::TARGET_RATE as usize + crate::audio::TARGET_RATE as usize / 4;
        if audio.len() < min {
            audio.resize(min, 0.0);
        }
        // Whisper encodes a fixed 30 s window by default. Sizing it to the clip makes short
        // dictations several times faster (50 frames per second, plus headroom).
        let secs = audio.len() as f32 / crate::audio::TARGET_RATE as f32;
        if secs < 26.0 {
            let frames = ((secs * 50.0).ceil() as i32 + 64 + 63) / 64 * 64;
            params.set_audio_ctx(frames.max(256));
        }
        state.full(params, &audio).map_err(|e| format!("Transcription failed: {e}"))?;
        let mut text = String::new();
        for seg in state.as_iter() {
            if let Ok(s) = seg.to_str_lossy() {
                text.push_str(&s);
            }
        }
        Ok(text.trim().to_string())
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress {
    id: String,
    received: u64,
    total: u64,
    done: bool,
    error: Option<String>,
}

pub async fn download(app: AppHandle, models_dir: PathBuf, id: String) -> Result<(), String> {
    let file = file_for(&id).ok_or("Unknown model")?;
    std::fs::create_dir_all(&models_dir).map_err(|e| e.to_string())?;
    let url = format!("https://huggingface.co/ggerganov/whisper.cpp/resolve/main/{file}");
    let emit = |received: u64, total: u64, done: bool, error: Option<String>| {
        let _ = app.emit("model-download", DownloadProgress { id: id.clone(), received, total, done, error });
    };
    let result: Result<(), String> = async {
        let resp = reqwest::get(&url).await.map_err(|e| format!("Download failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("Download failed: HTTP {}", resp.status()));
        }
        let total = resp.content_length().unwrap_or(0);
        let tmp = models_dir.join(format!("{file}.part"));
        let mut out = tokio::fs::File::create(&tmp).await.map_err(|e| e.to_string())?;
        let mut stream = resp.bytes_stream();
        let mut received = 0u64;
        let mut last_emit = std::time::Instant::now();
        use tokio::io::AsyncWriteExt;
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|e| format!("Download interrupted: {e}"))?;
            out.write_all(&chunk).await.map_err(|e| e.to_string())?;
            received += chunk.len() as u64;
            if last_emit.elapsed().as_millis() > 120 {
                emit(received, total, false, None);
                last_emit = std::time::Instant::now();
            }
        }
        out.flush().await.map_err(|e| e.to_string())?;
        drop(out);
        if total > 0 && received != total {
            let _ = tokio::fs::remove_file(&tmp).await;
            return Err("Download was incomplete, try again".into());
        }
        tokio::fs::rename(&tmp, models_dir.join(file)).await.map_err(|e| e.to_string())?;
        emit(received, total, true, None);
        Ok(())
    }
    .await;
    if let Err(e) = &result {
        emit(0, 0, true, Some(e.clone()));
    }
    result
}
