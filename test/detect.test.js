import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DroneListener, look } from '../docs/detect.js';
import { drones, others, mix, level, quietPlace, dice } from './sounds.js';

const rate = 48000;
function listen(sound, r = rate, prepare) {
  const out = { alarms: 0, first: null, last: false, pitch: 0 };
  let n = 0;
  const listener = new DroneListener(r, (_, v) => {
    n++;
    if (v.alarm && !out.last) { out.alarms++; out.first ??= (n * listener.hop) / r; out.pitch = v.pitch; }
    out.last = v.alarm;
  });
  prepare?.(listener);
  for (let i = 0; i < sound.length; i += 4096) listener.push(sound.subarray(i, i + 4096));
  return out;
}
const outside = (sound, snr, r, at = rate) => mix(level(sound, 0.1), level(quietPlace(sound.length / at, at, r), 0.1 / 10 ** (snr / 20)));

// These seeds were not used while the detector was being built
for (const [name, make] of Object.entries(drones)) test(`hears a ${name}`, () => {
  for (const [seed, snr] of [[1001, 10], [1002, 3], [1003, 3]]) {
    const r = dice(seed), got = listen(outside(make(7, rate, r), snr, r));
    assert.equal(got.alarms, 1, `seed ${seed}`);
    assert.ok(got.first < 6, `took ${got.first} s`);
  }
});
for (const [name, make] of Object.entries(others)) test(`is not fooled by ${name}`, () => {
  for (const seed of [2001, 2002, 2003]) assert.equal(listen(level(make(8, rate, dice(seed)), 0.1)).alarms, 0, `seed ${seed}`);
});

test('the alarm ends after the drone has gone, and works with a 44.1 kHz microphone', () => {
  const r = dice(31), hz = 44100, sound = new Float32Array(hz * 18);
  sound.set(outside(drones['camera drone, moving'](7, hz, r), 10, r, hz));
  sound.set(level(quietPlace(11, hz, r), 0.03), hz * 7);
  const got = listen(sound, hz);
  assert.deepEqual([got.alarms, got.last], [1, false]);
});

test('a loud recording and a faint one give the same answer', () => {
  const r = dice(41), sound = outside(drones['camera drone, hovering'](7, rate, r), 6, r);
  for (const gain of [0.002, 1, 5]) assert.equal(listen(sound.map((v) => v * gain)).alarms, 1, `gain ${gain}`);
});

test('learns a hum that is always there, and still hears a drone over it', () => {
  const r = dice(51), hum = (s) => drones['big six-rotor drone'](s, rate, dice(52)), room = outside(hum(14), 10, r);
  assert.equal(listen(room.slice(0, rate * 6)).alarms, 1);
  const drone = new Float32Array(rate * 14);
  drone.set(level(drones['small racing drone'](6, rate, r), 0.3), rate * 8);
  let learned = false, before = 0, after = 0, looks = 0;
  const listener = new DroneListener(rate, (_, v) => { looks++; if (learned && v.alarm) { if (looks * 0.17 < 8.2) before++; else after++; } });
  const all = mix(room, drone);
  for (let i = 0; i < all.length; i += 4096) {
    if (!learned && i > rate * 4.5) learned = listener.learn();
    listener.push(all.subarray(i, i + 4096));
  }
  assert.equal(before, 0);
  assert.ok(after > 5);
});

test('silence is fine, and one look is quick enough for a slow phone', () => {
  assert.equal(listen(new Float32Array(rate * 6)).alarms, 0);
  const sound = level(drones['camera drone, hovering'](1, rate, dice(3)), 0.1), t = performance.now();
  for (let i = 0; i < 20; i++) look(sound, rate);
  const each = (performance.now() - t) / 20;
  assert.ok(each < 40, `${each.toFixed(1)} ms`); // a look happens every 170 ms
  console.log(`one look takes ${each.toFixed(1)} ms`);
});

/** Reads one of our own clips: 16-bit mono at 16 kHz after a 44-byte header. */
function clip(name) {
  const b = readFileSync(new URL(`real/${name}.wav`, import.meta.url)), at = b.indexOf('data') + 8;
  return Float32Array.from({ length: (b.length - at) >> 1 }, (_, i) => b.readInt16LE(at + i * 2) / 32768);
}
for (const name of ['mini-4-pro-23-to-37-m', 'mavic-pro-5-to-51-m', 'racing-4-inch']) test(`hears a real drone: ${name}`, () => {
  const got = listen(clip(name), 16000);
  assert.ok(got.alarms >= 1);
  assert.ok(got.first < 7, `took ${got.first} s`);
});
for (const name of ['no-drone-countryside', 'no-drone-same-field']) test(`stays quiet in a real place: ${name}`, () => assert.equal(listen(clip(name), 16000).alarms, 0));
