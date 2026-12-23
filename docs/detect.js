// Listens for the sound of a multirotor drone.
//
// Each propeller pushes the air twice per turn, 100 to 700 times a second. That makes a hum with many evenly spaced
// overtones, a "comb", that goes on without a gap and wavers a little as the motors correct the flight. Speech has
// a comb too, but its pitch glides and it stops for breath. Engines have one that starts much lower. Mains hum does not waver.

const SIZE = 8192, LONG = 32768, HOP = 0.17; // samples in a short and a long look, seconds between looks
const LOWEST = 95, HIGHEST = 720;    // pitch of the propellers, hertz
const TOP = 6500;                    // overtones above this are too faint to use
const SHARP = 0.12;                  // overtones less blurred than this come from a single source
const MEMORY = 24;                   // looks kept for the decision, about 4 seconds

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let size = 2; size <= n; size *= 2) {
    const angle = (-2 * Math.PI) / size, half = size / 2;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(angle * k), wi = Math.sin(angle * k);
      for (let i = k; i < n; i += size) {
        const j = i + half, xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr;
        re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi;
      }
    }
  }
}

/** Decibels above the surroundings: each frequency against the median of its neighbours. */
function prominence(db, reach) {
  const out = new Float32Array(db.length), near = [];
  for (let from = 0; from < db.length; from += 8) {
    near.length = 0;
    for (let i = Math.max(1, from - reach); i < Math.min(db.length, from + reach); i += 2) near.push(db[i]);
    near.sort((a, b) => a - b);
    const middle = near[near.length >> 1];
    for (let i = from; i < Math.min(db.length, from + 8); i++) out[i] = db[i] - middle;
  }
  return out;
}

/** How well a comb with this pitch explains the sound: the average height of its teeth, and how many stand out. */
function comb(tall, pitch, hz) {
  const teeth = Math.min(14, Math.floor(TOP / pitch));
  let sum = 0, weight = 0, seen = 0;
  for (let h = 1; h <= teeth; h++) {
    const at = (h * pitch) / hz, slack = 1 + Math.round(h * 0.12); // rotors turn at slightly different speeds, which spreads the higher teeth
    let top = 0;
    for (let i = Math.round(at) - slack; i <= Math.round(at) + slack; i++) if (tall[i] > top) top = tall[i];
    const w = 1 / Math.sqrt(h);
    sum += w * Math.min(24, Math.max(0, top - 5));
    weight += w;
    if (top > 9 && h <= 6) seen++;
  }
  // Between the teeth it should be quiet, or this is not the real pitch
  let gaps = 0;
  for (let h = 1; h <= teeth; h++) {
    let top = 0;
    for (const part of [1 / 2, 1 / 3, 2 / 3]) { const i = Math.round(((h - part) * pitch) / hz); top += Math.max(tall[i - 1] ?? 0, tall[i] ?? 0, tall[i + 1] ?? 0) / 3; }
    gaps += Math.min(24, Math.max(0, top - 5)) / Math.sqrt(h);
  }
  return { strength: (sum - gaps) / weight, seen, teeth };
}

/**
 * How blurred the overtones are. A drone's propellers never turn at exactly the same speed, so its overtones are
 * smeared. A musical note, a ringtone or mains hum has overtones as thin as the measurement allows.
 * Uses the average of several looks, because one look at a faint sound is mostly noise.
 */
function blur(looks, pitch) {
  const { hz, db: { length } } = looks[0], db = new Float32Array(length), found = [];
  for (const l of looks) for (let i = 0; i < length; i++) db[i] += 10 ** (l.db[i] / 10) / looks.length;
  for (let i = 0; i < length; i++) db[i] = 10 * Math.log10(db[i]);
  const tall = prominence(db, Math.round(110 / hz));
  for (let h = 3; h * pitch < TOP * 0.8 && h < 24; h++) {
    const at = (h * pitch) / hz, reach = Math.min(Math.round(at * 0.035), Math.floor((pitch / hz) * 0.42));
    if (reach < 4) continue;
    let peak = 0, top = -Infinity;
    for (let i = Math.round(at) - Math.round(reach / 2); i <= Math.round(at) + Math.round(reach / 2); i++) if (db[i] > top) { top = db[i]; peak = i; }
    if (!(tall[peak] > 5)) continue;
    const floor = 10 ** ((db[peak] - tall[peak]) / 10) ;
    let inside = 0, outside = 0;
    for (let i = peak - reach; i <= peak + reach; i++) { const p = 10 ** (db[i] / 10) - floor; if (Math.abs(i - peak) <= 2) inside += p; else outside += p; }
    found.push(Math.max(0, outside) / Math.max(1e-9, inside));
  }
  return found.length >= 2 ? middle(found) : 0;
}

/** Looks for a pitch too low for propellers, such as an engine firing 25 times a second. Needs a longer look to tell such close overtones apart. */
function engine(samples, rate, pitch, usual) {
  if (samples.length < LONG) return { engine: 0 };
  const re = new Float64Array(LONG), im = new Float64Array(LONG), hz = rate / LONG, bins = Math.ceil(620 / hz), db = new Float32Array(bins);
  for (let i = 0; i < LONG; i++) re[i] = samples[samples.length - LONG + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / LONG));
  fft(re, im);
  for (let i = 0; i < bins; i++) db[i] = 10 * Math.log10(re[i] ** 2 + im[i] ** 2 + 1e-9);
  const tall = prominence(db, Math.round(45 / hz));
  if (usual) for (let i = 0; i < bins; i++) tall[i] = Math.min(tall[i], db[i] - usual[i] - 6);
  let most = 0;
  for (let f = 18; f < 90; f *= 1.004) {
    let there = 0, teeth = 0, between = 0;
    for (let h = 2; h <= 14 && h * f < 600; h++) {
      const share = (h * f) / pitch;
      if (Math.round(share) && Math.abs(share - Math.round(share)) < 0.06 * Math.round(share)) continue; // the propeller hum explains this one
      teeth++;
      const at = Math.round((h * f) / hz), mid = Math.round(((h + 0.5) * f) / hz);
      if (Math.max(tall[at - 1], tall[at], tall[at + 1]) > 7) there++;
      if (Math.max(tall[mid - 1], tall[mid], tall[mid + 1]) > 7) between++;
    }
    if (teeth >= 4) most = Math.max(most, (there - between) / teeth);
  }
  return { engine: most, low: db };
}

/** Everything worth knowing about one moment of sound. The newest samples come last. */
export function look(all, rate, usual = null) {
  const samples = all.subarray(all.length - SIZE);
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  let energy = 0;
  for (let i = 0; i < SIZE; i++) { re[i] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE)); energy += samples[i] ** 2; }
  fft(re, im);
  const hz = rate / SIZE, bins = Math.ceil((TOP + 200) / hz), db = new Float32Array(bins);
  for (let i = 0; i < bins; i++) db[i] = 10 * Math.log10(re[i] ** 2 + im[i] ** 2 + 1e-9);
  const tall = prominence(db, Math.round(110 / hz));
  // Sounds that are always there, such as a fan or a fridge, only count when they get clearly louder than usual
  if (usual) for (let i = 0; i < bins; i++) tall[i] = Math.min(tall[i], db[i] - usual.db[i] - 6);
  let best = { strength: 0, seen: 0, teeth: 1 }, pitch = 0;
  for (let f = LOWEST; f <= HIGHEST; f *= 1.004) {
    const c = comb(tall, f, hz);
    if (c.strength > best.strength) { best = c; pitch = f; }
  }
  let band = 0; // loudness without the rumble of wind
  for (let i = Math.round(300 / hz); i < bins; i++) band += re[i] ** 2 + im[i] ** 2;
  return { pitch, ...best, band: 10 * Math.log10(band + 1e-9), hz, engine: 0, ...(best.strength > 2.2 && engine(all, rate, pitch, usual?.low)), level: 10 * Math.log10(energy / SIZE + 1e-10), db, tall };
}

export const LIMIT = 0.6;
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

// Set by measuring real recordings, see the README
export const RULES = { strong: 2.2, share: 0.4, engine: 0.75, steady: 0.5, glide: 0.35, sharp: 0.05, pulse: 2.5 };

/** Judges the last few seconds. Gives 0 to 1. */
export function judge(looks) {
  if (looks.length < MEMORY / 2) return { score: 0, pitch: 0, why: 'warming up' };
  const strong = looks.filter((l) => l.strength > RULES.strong && l.seen >= 3), pitch = strong.length ? middle(strong.map((l) => l.pitch)) : 0;
  if (strong.length < looks.length * RULES.share) return { score: (strong.length / looks.length) * 0.5, pitch, why: 'no steady hum' };
  if (strong.filter((l) => l.engine > RULES.engine).length > strong.length / 2) return { score: 0.3, pitch, why: 'deeper, like an engine' };
  const same = strong.filter((l) => { const r = l.pitch / pitch; return Math.abs(r - 1) < 0.09 || Math.abs(r - 2) < 0.1 || Math.abs(r - 0.5) < 0.04; });
  // A drone being thrown around changes pitch, but it slides there. Count how often the pitch carries on from one look to the next.
  let slides = 0;
  for (let i = 1; i < looks.length; i++) { const [a, b] = [looks[i - 1], looks[i]]; if (a.strength > RULES.strong && b.strength > RULES.strong && Math.abs(b.pitch / a.pitch - 1) < 0.05) slides++; }
  const steady = same.length / looks.length, sliding = slides / (looks.length - 1), sure = Math.max(steady - RULES.steady, RULES.glide ? sliding - RULES.glide : -1);
  if (sure < 0) return { score: 0.4 * steady, pitch, why: 'pitch jumps around, like a voice or music' };
  const blurred = blur(same, pitch);
  if (blurred < RULES.sharp) return { score: 0.35, pitch, blurred, why: 'thin tones, like music or mains hum' };
  let pulse = 0;
  for (let i = 1; i < looks.length; i++) pulse += Math.abs(looks[i].band - looks[i - 1].band) / (looks.length - 1);
  if (pulse > RULES.pulse) return { score: 0.3, pitch, blurred, pulse, why: 'loud and soft in turns, like music' };
  const strength = middle(same.map((l) => l.strength));
  return { score: Math.min(1, 0.6 + sure * 0.6 + Math.min(0.35, (strength - RULES.strong) * 0.05)), pitch, why: 'steady propeller hum', strength, steady, blurred, pulse };
}

export class DroneListener {
  constructor(rate, onLook, limit = LIMIT) {
    Object.assign(this, { rate, onLook, limit });
    this.hop = Math.round(HOP * rate);
    this.heard = new Float32Array(0);
    this.done = 0;
    this.looks = [];
    this.usual = null;
    this.run = 0;
    this.alarm = false;
  }
  push(samples) {
    const joined = new Float32Array(this.heard.length + samples.length);
    joined.set(this.heard);
    joined.set(samples, this.heard.length);
    this.heard = joined;
    while (this.heard.length - this.done >= this.hop) {
      this.done += this.hop;
      if (this.done < SIZE) continue;
      const now = look(this.heard.subarray(Math.max(0, this.done - LONG), this.done), this.rate, this.usual);
      this.looks.push(now);
      if (this.looks.length > MEMORY) this.looks.shift();
      const verdict = judge(this.looks), over = verdict.score >= this.limit;
      // It has to last to raise the alarm, and to be gone for a while to end it
      this.run = over === this.alarm ? 0 : this.run + 1;
      if (this.run >= (this.alarm ? 18 : 8)) { this.alarm = !this.alarm; this.run = 0; }
      this.onLook?.(now, { ...verdict, alarm: this.alarm });
    }
    const old = this.done - LONG;
    if (old > 0) { this.heard = this.heard.slice(old); this.done = LONG; }
  }
  /** Learns how loud each tone of this place usually is, from what was just heard. */
  learn() {
    if (this.looks.length < MEMORY / 2) return false;
    const typical = (list) => {
      if (!list.length) return null;
      const each = list[0].map((_, i) => middle(list.map((db) => db[i])));
      return each.map((_, i) => Math.max(...each.subarray(Math.max(0, i - 2), i + 3))); // motors wander a little
    };
    this.usual = { db: typical(this.looks.map((l) => l.db)), low: typical(this.looks.filter((l) => l.low).map((l) => l.low)) };
    this.looks = [];
    this.run = 0;
    this.alarm = false;
    return true;
  }
}
