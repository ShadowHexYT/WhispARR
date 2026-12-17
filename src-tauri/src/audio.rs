//! Microphone capture with cpal. The stream is opened only while recording.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use parking_lot::Mutex;
use serde::Serialize;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc;
use std::sync::Arc;
use std::thread::JoinHandle;

pub const TARGET_RATE: u32 = 16_000;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MicInfo {
    pub name: String,
    pub is_default: bool,
}

pub fn list_mics() -> Vec<MicInfo> {
    let host = cpal::default_host();
    let default = host.default_input_device().and_then(|d| d.name().ok());
    let mut out = vec![];
    if let Ok(devices) = host.input_devices() {
        for d in devices {
            if let Ok(name) = d.name() {
                if out.iter().any(|m: &MicInfo| m.name == name) {
                    continue;
                }
                out.push(MicInfo { is_default: Some(&name) == default.as_ref(), name });
            }
        }
    }
    out
}

fn pick_device(name: Option<&str>) -> Option<cpal::Device> {
    let host = cpal::default_host();
    if let Some(name) = name {
        if let Ok(mut devices) = host.input_devices() {
            if let Some(d) = devices.find(|d| d.name().map(|n| n == name).unwrap_or(false)) {
                return Some(d);
            }
        }
    }
    host.default_input_device()
}

/// A running capture. Samples are mono f32 at the device rate until `finish` resamples them.
pub struct Recorder {
    samples: Arc<Mutex<Vec<f32>>>,
    level: Arc<AtomicU32>,
    rate: u32,
    stop_tx: mpsc::Sender<()>,
    thread: Option<JoinHandle<()>>,
}

impl Recorder {
    /// cpal streams are not Send on every platform, so the stream lives on its own thread.
    pub fn start(device_name: Option<&str>) -> Result<Self, String> {
        let device = pick_device(device_name).ok_or("No microphone found")?;
        let config = device.default_input_config().map_err(|e| format!("Microphone unavailable: {e}"))?;
        let rate = config.sample_rate().0;
        let channels = config.channels() as usize;
        let format = config.sample_format();
        let stream_config: cpal::StreamConfig = config.into();

        let samples = Arc::new(Mutex::new(Vec::<f32>::with_capacity(rate as usize * 30)));
        let level = Arc::new(AtomicU32::new(0));
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();

        let s2 = samples.clone();
        let l2 = level.clone();
        let thread = std::thread::spawn(move || {
            let push = move |mono: &mut dyn Iterator<Item = f32>| {
                let mut buf = s2.lock();
                let mut peak_sq = 0.0f32;
                let mut n = 0usize;
                for v in mono {
                    buf.push(v);
                    peak_sq += v * v;
                    n += 1;
                }
                if n > 0 {
                    let rms = (peak_sq / n as f32).sqrt();
                    // Smooth so the pill meter moves calmly.
                    let prev = f32::from_bits(l2.load(Ordering::Relaxed));
                    let next = if rms > prev { rms } else { prev * 0.85 + rms * 0.15 };
                    l2.store(next.to_bits(), Ordering::Relaxed);
                }
            };
            let err_fn = |e| log::warn!("audio stream error: {e}");
            let stream = match format {
                cpal::SampleFormat::F32 => {
                    device.build_input_stream(
                        &stream_config,
                        move |data: &[f32], _| {
                            let mut it = data.chunks(channels).map(|f| f.iter().sum::<f32>() / channels as f32);
                            push(&mut it)
                        },
                        err_fn,
                        None,
                    )
                }
                cpal::SampleFormat::I16 => {
                    device.build_input_stream(
                        &stream_config,
                        move |data: &[i16], _| {
                            let mut it = data
                                .chunks(channels)
                                .map(|f| f.iter().map(|&s| s as f32 / 32768.0).sum::<f32>() / channels as f32);
                            push(&mut it)
                        },
                        err_fn,
                        None,
                    )
                }
                cpal::SampleFormat::U16 => {
                    device.build_input_stream(
                        &stream_config,
                        move |data: &[u16], _| {
                            let mut it = data.chunks(channels).map(|f| {
                                f.iter().map(|&s| (s as f32 - 32768.0) / 32768.0).sum::<f32>() / channels as f32
                            });
                            push(&mut it)
                        },
                        err_fn,
                        None,
                    )
                }
                cpal::SampleFormat::I32 => {
                    device.build_input_stream(
                        &stream_config,
                        move |data: &[i32], _| {
                            let mut it = data
                                .chunks(channels)
                                .map(|f| f.iter().map(|&s| s as f32 / 2147483648.0).sum::<f32>() / channels as f32);
                            push(&mut it)
                        },
                        err_fn,
                        None,
                    )
                }
                other => {
                    let _ = ready_tx.send(Err(format!("Unsupported microphone format {other:?}")));
                    return;
                }
            };
            let stream = match stream {
                Ok(s) => s,
                Err(e) => {
                    let _ = ready_tx.send(Err(format!("Could not open microphone: {e}")));
                    return;
                }
            };
            if let Err(e) = stream.play() {
                let _ = ready_tx.send(Err(format!("Could not start microphone: {e}")));
                return;
            }
            let _ = ready_tx.send(Ok(()));
            let _ = stop_rx.recv();
            drop(stream);
        });

        match ready_rx.recv() {
            Ok(Ok(())) => Ok(Self { samples, level, rate, stop_tx, thread: Some(thread) }),
            Ok(Err(e)) => Err(e),
            Err(_) => Err("Microphone thread stopped".into()),
        }
    }

    pub fn level(&self) -> f32 {
        f32::from_bits(self.level.load(Ordering::Relaxed))
    }

    /// Stops the stream and returns 16 kHz mono audio.
    pub fn finish(mut self) -> Vec<f32> {
        let _ = self.stop_tx.send(());
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
        let raw = std::mem::take(&mut *self.samples.lock());
        resample(&raw, self.rate, TARGET_RATE)
    }
}

impl Drop for Recorder {
    fn drop(&mut self) {
        let _ = self.stop_tx.send(());
    }
}

/// Linear resampler with a simple box low-pass when downsampling. Good enough for speech.
pub fn resample(input: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || input.is_empty() {
        return input.to_vec();
    }
    let ratio = from as f64 / to as f64;
    let src: Vec<f32> = if ratio > 1.0 {
        let w = ratio.round().max(1.0) as usize;
        let mut acc = 0.0f32;
        let mut out = Vec::with_capacity(input.len());
        for i in 0..input.len() {
            acc += input[i];
            if i >= w {
                acc -= input[i - w];
            }
            out.push(acc / w.min(i + 1) as f32);
        }
        out
    } else {
        input.to_vec()
    };
    let out_len = (src.len() as f64 / ratio) as usize;
    let mut out = Vec::with_capacity(out_len);
    for i in 0..out_len {
        let pos = i as f64 * ratio;
        let idx = pos as usize;
        let frac = (pos - idx as f64) as f32;
        let a = src[idx.min(src.len() - 1)];
        let b = src[(idx + 1).min(src.len() - 1)];
        out.push(a + (b - a) * frac);
    }
    out
}

/// True when the clip holds something that sounds like speech, not just room noise.
pub fn has_speech(pcm: &[f32]) -> bool {
    if pcm.len() < (TARGET_RATE as usize) / 4 {
        return false;
    }
    let win = 512;
    let mut peak = 0.0f32;
    let mut best_rms = 0.0f32;
    let mut active_windows = 0;
    for chunk in pcm.chunks(win) {
        let mut e = 0.0f32;
        for &v in chunk {
            peak = peak.max(v.abs());
            e += v * v;
        }
        let rms = (e / chunk.len() as f32).sqrt();
        best_rms = best_rms.max(rms);
        if rms > 0.01 {
            active_windows += 1;
        }
    }
    peak > 0.02 && best_rms > 0.008 && active_windows >= 3
}

/// Cuts the quiet lead-in and tail (holding the key before you start talking, or after you
/// finish). Whisper's time grows with clip length, so this is free speed. Keeps a short margin
/// so the first and last syllables aren't clipped.
pub fn trim_silence(pcm: &mut Vec<f32>) {
    const WIN: usize = 320; // 20 ms
    let margin = TARGET_RATE as usize * 3 / 10; // 300 ms
    let rms: Vec<f32> = pcm.chunks(WIN).map(|c| (c.iter().map(|v| v * v).sum::<f32>() / c.len() as f32).sqrt()).collect();
    let loudest = rms.iter().cloned().fold(0.0f32, f32::max);
    if loudest <= 0.0 {
        return;
    }
    let gate = (loudest * 0.08).max(0.004);
    let (Some(first), Some(last)) = (rms.iter().position(|&r| r > gate), rms.iter().rposition(|&r| r > gate)) else { return };
    let start = (first * WIN).saturating_sub(margin);
    let end = ((last + 1) * WIN + margin).min(pcm.len());
    if end > start && (start > 0 || end < pcm.len()) {
        pcm.truncate(end);
        pcm.drain(..start);
    }
}

/// Normalises quiet recordings so whisper hears them clearly.
pub fn normalize(pcm: &mut [f32]) {
    let peak = pcm.iter().fold(0.0f32, |m, v| m.max(v.abs()));
    if peak > 0.0 && peak < 0.5 {
        let gain = (0.5 / peak).min(8.0);
        for v in pcm.iter_mut() {
            *v *= gain;
        }
    }
}

pub fn write_wav(path: &std::path::Path, pcm: &[f32]) -> Result<(), String> {
    let spec = hound::WavSpec { channels: 1, sample_rate: TARGET_RATE, bits_per_sample: 16, sample_format: hound::SampleFormat::Int };
    let mut w = hound::WavWriter::create(path, spec).map_err(|e| e.to_string())?;
    for &s in pcm {
        w.write_sample((s.clamp(-1.0, 1.0) * 32767.0) as i16).map_err(|e| e.to_string())?;
    }
    w.finalize().map_err(|e| e.to_string())
}

pub fn read_wav(path: &std::path::Path) -> Result<Vec<f32>, String> {
    let mut r = hound::WavReader::open(path).map_err(|e| e.to_string())?;
    Ok(r.samples::<i16>().filter_map(|s| s.ok()).map(|s| s as f32 / 32768.0).collect())
}
