// Small synthesized sound effects for the easter eggs. No audio files needed.

let ctx: AudioContext | null = null;
let volume = 0.5;
let muted = false;

export function setSfx(v: number, on: boolean) {
  volume = v;
  muted = !on;
}

function ac() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain = 0.3, slideTo?: number) {
  if (muted) return;
  const c = ac();
  const t = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * volume, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(start: number, dur: number, gain = 0.3, filterFreq = 1200) {
  if (muted) return;
  const c = ac();
  const t = c.currentTime + start;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = filterFreq;
  const g = c.createGain();
  g.gain.value = gain * volume;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

const N = (n: number) => 440 * 2 ** ((n - 69) / 12);

export const sfx = {
  /** Retro mode: a quick chiptune fanfare. */
  chiptune() {
    const notes = [72, 76, 79, 84, 79, 84, 88];
    notes.forEach((n, i) => tone(N(n), i * 0.09, 0.12, "square", 0.12));
    tone(N(60), 0, 0.6, "triangle", 0.18);
    tone(N(96), 0.66, 0.25, "square", 0.08);
  },
  /** Retro mode off: the fanfare backwards and lower. */
  powerDown() {
    [84, 79, 76, 72, 67].forEach((n, i) => tone(N(n), i * 0.08, 0.12, "square", 0.1));
  },
  /** Jumpscare: a low hit, a screech and a burst of noise. */
  boo() {
    tone(55, 0, 0.7, "sawtooth", 0.45, 40);
    tone(880, 0.02, 0.5, "sawtooth", 0.22, 1700);
    tone(1244, 0.04, 0.45, "square", 0.12, 2200);
    noise(0, 0.6, 0.5, 2600);
  },
  /** Skeletons: a spooky minor xylophone run. */
  spooky() {
    const run = [69, 72, 76, 75, 72, 69, 68, 69];
    run.forEach((n, i) => tone(N(n + 12), i * 0.16, 0.22, "triangle", 0.22));
    run.forEach((n, i) => tone(N(n), i * 0.16 + 0.08, 0.14, "sine", 0.12));
  },
  /** Santa: sleigh bells and a little jingle. */
  bells() {
    for (let i = 0; i < 10; i++) {
      tone(2637 + Math.random() * 300, i * 0.11, 0.18, "sine", 0.08);
      tone(3520 + Math.random() * 400, i * 0.11 + 0.03, 0.12, "sine", 0.05);
    }
    const tune = [76, 76, 76, 76, 76, 76, 76, 79, 72, 74, 76];
    const lens = [0.2, 0.2, 0.4, 0.2, 0.2, 0.4, 0.2, 0.2, 0.3, 0.1, 0.6];
    let t = 0.3;
    tune.forEach((n, i) => {
      tone(N(n), t, lens[i] * 1.2, "triangle", 0.16);
      t += lens[i];
    });
  },
  /** Fireworks: a whistle, then a crackling burst. */
  firework(delay = 0) {
    tone(900 + Math.random() * 400, delay, 0.5, "sine", 0.06, 2400);
    noise(delay + 0.5, 0.7, 0.45, 900);
    for (let i = 0; i < 6; i++) noise(delay + 0.7 + Math.random() * 0.6, 0.05, 0.12, 5000);
  },
  /** Developer mode: a rising arpeggio with a sparkle. */
  unlock() {
    [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => tone(N(n), i * 0.06, 0.3, "triangle", 0.14));
    tone(N(96), 0.45, 0.5, "sine", 0.08);
  },
  /** Pirate ship: a ship's bell and a low horn. */
  ahoy() {
    tone(N(79), 0, 1.2, "sine", 0.18);
    tone(N(79) * 2.76, 0, 0.6, "sine", 0.05);
    tone(N(79), 0.5, 1.2, "sine", 0.14);
    tone(N(43), 0.9, 1.4, "sawtooth", 0.08);
  },
  /** One click while unlocking developer mode, pitch rising with the count. */
  tick(step: number) {
    tone(N(64 + step * 2), 0, 0.06, "square", 0.05);
  }
};
