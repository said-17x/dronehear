// Made-up sounds for the tests. They follow what is known about each source, but they are not recordings.
export function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const make = (seconds, rate, f) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => f(i / rate, i));
export function level(s, rms) {
  const now = Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length) || 1;
  return s.map((v) => (v * rms) / now);
}
export const mix = (a, b) => a.map((v, i) => v + (b[i] ?? 0));

/** A slow random wander around 0, used for motor speeds and hands on a throttle. */
function wander(r, rate, seconds, hold) {
  const points = Array.from({ length: Math.ceil(seconds / hold) + 3 }, () => gauss(r));
  return (t) => { const x = t / hold, k = Math.floor(x), u = x - k, s = u * u * (3 - 2 * u); return points[k] * (1 - s) + points[k + 1] * s; };
}
function combs(seconds, rate, r, { pitch, voices = 1, spread = 0, waver = 0, hold = 0.25, glide = () => 1, fall = 1, top = 7000, only }) {
  const parts = Array.from({ length: voices }, () => ({ base: pitch * (1 + spread * gauss(r)), w: wander(r, rate, seconds, hold), phase: 0, tilt: Array.from({ length: 80 }, () => 0.5 + r()) }));
  return make(seconds, rate, (t) => {
    let sum = 0;
    for (const p of parts) {
      const f = p.base * glide(t) * (1 + waver * p.w(t));
      p.phase += f / rate;
      for (let h = 1; h * f < top && h < 60; h++) if (!only || only(h)) sum += (p.tilt[h] / h ** fall) * Math.sin(2 * Math.PI * h * p.phase);
    }
    return sum;
  });
}
const pink = (seconds, rate, r, slope = 0.98) => { let a = 0; return make(seconds, rate, () => (a = slope * a + gauss(r)) + gauss(r) * 0.3); };

export const drones = {
  'camera drone, hovering': (s, rate, r) => mix(level(combs(s, rate, r, { pitch: 165 + r() * 90, voices: 4, spread: 0.012, waver: 0.006, fall: 0.8 }), 1), level(pink(s, rate, r, 0.5), 0.35)),
  'camera drone, moving': (s, rate, r) => mix(level(combs(s, rate, r, { pitch: 180 + r() * 60, voices: 4, spread: 0.025, waver: 0.012, hold: 0.5, fall: 0.8 }), 1), level(pink(s, rate, r, 0.5), 0.35)),
  'small racing drone': (s, rate, r) => mix(level(combs(s, rate, r, { pitch: 420 + r() * 150, voices: 4, spread: 0.015, waver: 0.012, hold: 0.4, fall: 0.9 }), 1), level(pink(s, rate, r, 0.3), 0.35)),
  'big six-rotor drone': (s, rate, r) => mix(level(combs(s, rate, r, { pitch: 112 + r() * 20, voices: 6, spread: 0.01, waver: 0.006, fall: 0.8 }), 1), level(pink(s, rate, r, 0.7), 0.35)),
};
export const others = {
  wind: (s, rate, r) => { const w = wander(r, rate, s, 0.8); const p = pink(s, rate, r, 0.995); return p.map((v, i) => v * (1 + 0.6 * w(i / rate))); },
  rain: (s, rate, r) => make(s, rate, () => gauss(r)),
  'mains hum': (s, rate, r) => mix(level(combs(s, rate, r, { pitch: 100, fall: 0.9, top: 2500 }), 1), level(pink(s, rate, r, 0.6), 0.2)),
  'motorbike idling': (s, rate, r) => combs(s, rate, r, { pitch: 26 + r() * 14, waver: 0.02, fall: 0.5, top: 4000 }),
  'motorbike passing': (s, rate, r) => combs(s, rate, r, { pitch: 45, waver: 0.01, fall: 0.5, top: 5000, glide: (t) => 1 + 0.9 * Math.abs(Math.sin(t * 0.7)) }),
  generator: (s, rate, r) => mix(combs(s, rate, r, { pitch: 25, waver: 0.004, fall: 0.4, top: 5000 }), level(pink(s, rate, r), 0.5)),
  'desk fan': (s, rate, r) => mix(level(combs(s, rate, r, { pitch: 110 + r() * 60, waver: 0.001, hold: 1, fall: 1.2 }), 0.5), level(pink(s, rate, r, 0.8), 1)),
  'car at speed': (s, rate, r) => mix(level(combs(s, rate, r, { pitch: 55 + r() * 15, waver: 0.004, hold: 1, fall: 0.8 }), 0.6), level(pink(s, rate, r, 0.9), 1)),
  music: (s, rate, r) => { const notes = Array.from({ length: Math.ceil(s / 0.4) + 1 }, () => [0, 1, 2].map(() => 110 * 2 ** (Math.floor(r() * 24) / 12))); let ph = [0, 0, 0]; return make(s, rate, (t) => { const k = Math.floor(t / 0.4), e = Math.exp(-3 * (t / 0.4 - k)); let v = 0; notes[k].forEach((f, j) => { ph[j] += f / rate; for (let h = 1; h < 8; h++) v += Math.sin(2 * Math.PI * h * ph[j]) / h; }); return v * e; }); },
  siren: (s, rate, r) => combs(s, rate, r, { pitch: 700, fall: 1.2, glide: (t) => 1 + 0.4 * Math.sin(t * 1.6) }),
  crickets: (s, rate, r) => make(s, rate, (t) => Math.sin(2 * Math.PI * 4300 * t) * (Math.sin(2 * Math.PI * 28 * t) > 0 ? 1 : 0) + gauss(r) * 0.1),
};
export const quietPlace = (s, rate, r) => pink(s, rate, r, 0.9);
export function wav(samples, rate) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}
