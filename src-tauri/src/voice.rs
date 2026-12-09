//! A small, local voice print: the average shape of your voice's spectrum over voiced frames.
//! It tells speakers apart well enough to ignore someone else talking nearby.
//! It is not security-grade speaker recognition.

use rustfft::{num_complex::Complex, FftPlanner};

const FRAME: usize = 512;
const HOP: usize = 256;
const BANDS: usize = 26;
const RATE: f32 = 16_000.0;

fn hz_to_mel(hz: f32) -> f32 {
    2595.0 * (1.0 + hz / 700.0).log10()
}

fn mel_to_hz(mel: f32) -> f32 {
    700.0 * (10f32.powf(mel / 2595.0) - 1.0)
}

fn filterbank() -> Vec<Vec<(usize, f32)>> {
    let lo = hz_to_mel(80.0);
    let hi = hz_to_mel(7600.0);
    let points: Vec<f32> = (0..BANDS + 2).map(|i| mel_to_hz(lo + (hi - lo) * i as f32 / (BANDS + 1) as f32)).collect();
    let bin = |hz: f32| ((FRAME as f32 + 1.0) * hz / RATE).floor() as usize;
    (0..BANDS)
        .map(|b| {
            let (l, c, r) = (bin(points[b]), bin(points[b + 1]), bin(points[b + 2]));
            let mut f = vec![];
            for k in l..r.max(l + 1) {
                let w = if k < c {
                    (k - l) as f32 / (c - l).max(1) as f32
                } else {
                    (r - k) as f32 / (r - c).max(1) as f32
                };
                if w > 0.0 {
                    f.push((k, w));
                }
            }
            f
        })
        .collect()
}

/// Returns a normalised print (mean and spread of log-mel energies, plus pitch-ish stats),
/// or None if the clip has too little voiced audio.
pub fn print(pcm: &[f32]) -> Option<Vec<f32>> {
    if pcm.len() < FRAME * 8 {
        return None;
    }
    let fb = filterbank();
    let mut planner = FftPlanner::<f32>::new();
    let fft = planner.plan_fft_forward(FRAME);
    let window: Vec<f32> = (0..FRAME).map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / FRAME as f32).cos()).collect();

    // Frame energies, to keep only voiced frames.
    let frames: Vec<&[f32]> = pcm.windows(FRAME).step_by(HOP).collect();
    let energies: Vec<f32> = frames.iter().map(|f| f.iter().map(|v| v * v).sum::<f32>() / FRAME as f32).collect();
    let mut sorted = energies.clone();
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let gate = (sorted[sorted.len() * 6 / 10]).max(1e-6);

    let mut feats: Vec<[f32; BANDS]> = vec![];
    let mut zcrs = vec![];
    let mut buf = vec![Complex::new(0.0f32, 0.0); FRAME];
    for (f, &e) in frames.iter().zip(&energies) {
        if e < gate {
            continue;
        }
        for i in 0..FRAME {
            buf[i] = Complex::new(f[i] * window[i], 0.0);
        }
        fft.process(&mut buf);
        let mut bands = [0f32; BANDS];
        for (b, filt) in fb.iter().enumerate() {
            let mut s = 0.0;
            for &(k, w) in filt {
                s += buf[k].norm_sqr() * w;
            }
            bands[b] = (s + 1e-10).ln();
        }
        // Remove loudness so only the shape remains.
        let mean = bands.iter().sum::<f32>() / BANDS as f32;
        for v in bands.iter_mut() {
            *v -= mean;
        }
        feats.push(bands);
        let z = f.windows(2).filter(|w| w[0] * w[1] < 0.0).count() as f32 / FRAME as f32;
        zcrs.push(z);
    }
    if feats.len() < 20 {
        return None;
    }
    let n = feats.len() as f32;
    let mut out = Vec::with_capacity(BANDS * 2 + 2);
    for b in 0..BANDS {
        out.push(feats.iter().map(|f| f[b]).sum::<f32>() / n);
    }
    for b in 0..BANDS {
        let m = out[b];
        out.push((feats.iter().map(|f| (f[b] - m).powi(2)).sum::<f32>() / n).sqrt());
    }
    let zm = zcrs.iter().sum::<f32>() / n;
    out.push(zm * 20.0);
    out.push((zcrs.iter().map(|z| (z - zm).powi(2)).sum::<f32>() / n).sqrt() * 20.0);
    Some(out)
}

pub fn similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    let dot: f32 = a.iter().zip(b).map(|(x, y)| x * y).sum();
    let na: f32 = a.iter().map(|x| x * x).sum::<f32>().sqrt();
    let nb: f32 = b.iter().map(|x| x * x).sum::<f32>().sqrt();
    if na == 0.0 || nb == 0.0 {
        0.0
    } else {
        (dot / (na * nb)).clamp(-1.0, 1.0)
    }
}

/// Merges a new sample into a running average print.
pub fn merge(existing: &[f32], samples: u32, new: &[f32]) -> Vec<f32> {
    if existing.len() != new.len() || samples == 0 {
        return new.to_vec();
    }
    let w = samples as f32;
    existing.iter().zip(new).map(|(e, n)| (e * w + n) / (w + 1.0)).collect()
}

pub fn threshold(strictness: &str) -> f32 {
    match strictness {
        "relaxed" => 0.80,
        "strict" => 0.92,
        _ => 0.87,
    }
}
