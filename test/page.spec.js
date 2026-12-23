import { test, expect, chromium } from '@playwright/test';
import { writeFile, readFile } from 'node:fs/promises';
import { drones, others, mix, level, quietPlace, dice, wav } from './sounds.js';

const channel = process.env.CI ? undefined : 'chrome', rate = 48000;
const place = (seconds, seed) => level(quietPlace(seconds, rate, dice(seed)), 0.02);
function scene(make, seconds = 12) {
  const r = dice(5), quiet = place(seconds, 6), loud = new Float32Array(seconds * rate);
  loud.set(level(make(seconds - 1, rate, r), 0.12), rate);
  return mix(quiet, loud);
}
/** Opens the page in a browser whose microphone plays this sound. */
async function hearing(testInfo, sound, run) {
  const file = testInfo.outputPath('heard.wav');
  await writeFile(file, wav(sound, rate));
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor } = testInfo.project.use;
  const browser = await chromium.launch({ channel, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${file}`] });
  try {
    const page = await (await browser.newContext({ viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, permissions: ['microphone'] })).newPage(), problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    await page.goto('http://localhost:4183/');
    await run(page);
    expect(problems).toEqual([]);
  } finally {
    await browser.close();
  }
}

test('warns when a drone flies over, logs it and saves the sound', async ({}, testInfo) => {
  await hearing(testInfo, scene(drones['camera drone, moving']), async (page) => {
    await page.click('#listen');
    await expect(page.locator('#state')).toHaveText('Drone heard', { timeout: 15000 });
    await expect(page.locator('#now')).toHaveAttribute('data-state', 'drone');
    await expect(page.locator('#log li')).toHaveCount(1);
    await expect(page.locator('#log small')).toContainText(/propellers near \d+ Hz/);
    const [saved] = await Promise.all([page.waitForEvent('download'), page.locator('#log button').first().click()]), bytes = await readFile(await saved.path());
    expect(saved.suggestedFilename()).toMatch(/^drone-.*\.wav$/);
    expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
    expect(bytes.length).toBeGreaterThan(200000);
    await page.click('#listen');
    await expect(page.locator('#state')).toHaveText('Not listening');
  });
});

test('stays calm with an engine nearby', async ({}, testInfo) => {
  await hearing(testInfo, scene(others['motorbike idling']), async (page) => {
    await page.click('#listen');
    await expect(page.locator('#state')).toHaveText('No drone heard');
    await page.waitForTimeout(9000);
    await expect(page.locator('#log li')).toHaveCount(0);
  });
});

test('a hum that is always there can be learned', async ({}, testInfo) => {
  test.setTimeout(45000);
  const hum = mix(place(12, 8), level(drones['big six-rotor drone'](12, rate, dice(9)), 0.1));
  await hearing(testInfo, hum, async (page) => {
    await page.click('#listen');
    await expect(page.locator('#state')).toHaveText('Drone heard', { timeout: 12000 });
    await page.click('#learn');
    await expect(page.locator('#detail')).toContainText('usual sounds of this place are ignored', { timeout: 5000 });
    await page.waitForTimeout(5000);
    await expect(page.locator('#log li')).toHaveCount(1);
  });
});

test('checks a recording', async ({ page }) => {
  await page.goto('/');
  const sound = new Float32Array(rate * 16);
  sound.set(scene(drones['small racing drone'], 8), rate * 4);
  await page.setInputFiles('#file', { name: 'field.wav', mimeType: 'audio/wav', buffer: wav(mix(sound, place(16, 3)), rate) });
  await expect(page.locator('#result')).toHaveText(/^Drone heard at 0:\d\d to 0:\d\d\.$/, { timeout: 15000 });
  await page.setInputFiles('#file', { name: 'rain.wav', mimeType: 'audio/wav', buffer: wav(place(8, 4), rate) });
  await expect(page.locator('#result')).toHaveText('No drone heard in this recording.', { timeout: 15000 });
  await page.setInputFiles('#file', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.locator('#result')).toHaveText('This browser cannot read that file.');
});

test('opens without internet and fits the screen', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#state')).toHaveText('Not listening');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
