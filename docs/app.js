const $ = (id) => document.getElementById(id);
const KEEP = 12; // seconds of sound kept in memory, so that a detection can be saved

/* ---------- the big sign ---------- */

function sign(state, title, detail) {
  $('now').dataset.state = state;
  if ($('state').textContent !== title) $('state').textContent = title;
  if ($('detail').textContent !== detail) $('detail').textContent = detail;
}
const time = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/* ---------- the picture of the sound ---------- */

const picture = $('picture'), pen = picture.getContext('2d');
pen.fillStyle = '#070908';
pen.fillRect(0, 0, picture.width, picture.height);
function paint(column, alarm) {
  const wide = 6, high = picture.height / column.length;
  pen.drawImage(picture, -wide, 0);
  pen.fillStyle = '#070908';
  pen.fillRect(picture.width - wide, 0, wide, picture.height);
  column.forEach((v, i) => {
    if (v < 40) return;
    pen.fillStyle = alarm ? `rgb(255 184 77 / ${v / 255})` : `rgb(214 226 218 / ${v / 255})`;
    pen.fillRect(picture.width - wide, picture.height - (i + 1) * high, wide, high);
  });
}

/* ---------- listening ---------- */

const worker = new Worker('worker.js', { type: 'module' });
let ears = null, starting = false, recent = [], alarm = null, learned = false;

const beepTone = () => {
  if (!ears || !$('beep').checked) return;
  const { context } = ears, at = context.currentTime;
  for (const [i, f] of [880, 1175, 880].entries()) {
    const tone = context.createOscillator(), volume = context.createGain();
    tone.frequency.value = f;
    volume.gain.setValueAtTime(0, at + i * 0.18);
    volume.gain.linearRampToValueAtTime(0.35, at + i * 0.18 + 0.02);
    volume.gain.linearRampToValueAtTime(0, at + i * 0.18 + 0.15);
    tone.connect(volume).connect(context.destination);
    tone.start(at + i * 0.18);
    tone.stop(at + i * 0.18 + 0.16);
  }
};

function clip() {
  const samples = new Float32Array(recent.reduce((n, r) => n + r.length, 0));
  let at = 0;
  for (const r of recent) { samples.set(r, at); at += r.length; }
  return { samples, rate: ears.context.sampleRate };
}
function wav({ samples, rate }) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2)), text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([v], { type: 'audio/wav' });
}

function begin(verdict) {
  const at = new Date(), li = document.createElement('li'), words = document.createElement('div'), line = document.createElement('small'), save = document.createElement('button');
  const kept = clip(); // the sound up to this moment, in memory only
  save.type = 'button';
  save.textContent = 'Save sound';
  save.onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(wav(kept));
    a.download = `drone-${at.toISOString().slice(0, 19).replaceAll(':', '-')}.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  words.append(time(at), line);
  li.append(words, save);
  $('log').prepend(li);
  while ($('log').children.length > 20) $('log').lastChild.remove();
  $('heard').hidden = false;
  alarm = { at, line, beeped: Date.now() };
  beepTone();
  if ($('shake').checked) navigator.vibrate?.([300, 120, 300]);
}

worker.onmessage = ({ data }) => {
  if (data.checked) return showChecked(data);
  if (data.learned !== undefined) {
    learned = data.learned;
    $('detail').textContent = learned ? 'Learned the sounds of this place.' : 'Listen for a few seconds first.';
    return;
  }
  if (!ears) return;
  const { verdict, level, column } = data;
  paint(column, verdict.alarm);
  if (verdict.alarm) {
    if (!alarm) begin(verdict);
    const seconds = Math.round((Date.now() - alarm.at) / 1000);
    alarm.line.textContent = `${seconds < 2 ? 'Just now' : `For ${seconds} seconds`}, propellers near ${Math.round(verdict.pitch || alarm.pitch || 0)} Hz`;
    alarm.pitch = verdict.pitch || alarm.pitch;
    if (Date.now() - alarm.beeped > 12000) { beepTone(); alarm.beeped = Date.now(); }
    return sign('drone', 'Drone heard', `Since ${time(alarm.at)}.`);
  }
  alarm = null;
  $('learn').disabled = verdict.why === 'warming up';
  if (level < -95) return sign('problem', 'No sound', 'The microphone is silent. Check that it is not muted.');
  if (verdict.score >= 0.5) return sign('on', 'Something humming', 'It could be a drone. Listening more closely.');
  sign('on', 'No drone heard', learned ? 'Listening. The usual sounds of this place are ignored.' : 'Listening.');
};

async function start() {
  if (starting) return;
  starting = true;
  $('listen').disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    const context = new AudioContext();
    await context.resume();
    await context.audioWorklet.addModule('microphone.js');
    const source = context.createMediaStreamSource(stream), node = new AudioWorkletNode(context, 'microphone', { numberOfOutputs: 0 });
    worker.postMessage({ start: context.sampleRate, limit: Number($('care').value) });
    recent = [];
    learned = false;
    let held = 0;
    node.port.onmessage = ({ data }) => {
      recent.push(data);
      held += data.length;
      while (held > KEEP * context.sampleRate) held -= recent.shift().length;
      worker.postMessage({ samples: data });
    };
    source.connect(node);
    ears = { context, stream };
    stream.getTracks()[0].onended = stop;
    stayAwake();
    $('listen').textContent = 'Stop';
    sign('on', 'No drone heard', 'Listening.');
  } catch (error) {
    sign('problem', 'Not listening', error.name === 'NotAllowedError' ? 'The browser is not allowed to use the microphone. Allow it in the address bar and try again.' : error.name === 'NotFoundError' ? 'No microphone was found.' : 'The microphone could not be started.');
  } finally {
    starting = false;
    $('listen').disabled = false;
  }
}
function stop() {
  ears?.stream.getTracks().forEach((t) => t.stop());
  ears?.context.close();
  ears = alarm = null;
  recent = [];
  awake?.release().catch(() => {});
  awake = null;
  $('listen').textContent = 'Listen';
  $('learn').disabled = true;
  sign('off', 'Not listening', 'Press Listen and leave this page open.');
}
$('listen').onclick = () => (ears ? stop() : start());
$('learn').onclick = () => worker.postMessage({ learn: true });
$('care').onchange = () => worker.postMessage({ limit: Number($('care').value) });

// Phones stop the microphone when the screen turns off
let awake = null;
async function stayAwake() {
  try { awake = await navigator.wakeLock?.request('screen'); } catch { /* not allowed, for example on low battery */ }
}
document.addEventListener('visibilitychange', () => { if (ears && document.visibilityState === 'visible') stayAwake(); });

/* ---------- checking a recording ---------- */

$('pick').onclick = () => $('file').click();
$('file').onchange = async () => {
  const [file] = $('file').files;
  $('file').value = '';
  if (!file) return;
  $('result').textContent = 'Checking.';
  try {
    if (file.size > 300e6) throw new Error('big');
    const context = new OfflineAudioContext(1, 1, 48000), sound = await context.decodeAudioData(await file.arrayBuffer());
    const one = new Float32Array(sound.length);
    for (let c = 0; c < sound.numberOfChannels; c++) sound.getChannelData(c).forEach((v, i) => { one[i] += v / sound.numberOfChannels; });
    worker.postMessage({ file: one, rate: sound.sampleRate, fileLimit: Number($('care').value) }, [one.buffer]);
  } catch (error) {
    $('result').textContent = error.message === 'big' ? 'That file is too big. Use one under 300 MB.' : 'This browser cannot read that file.';
  }
};
const at = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function showChecked({ checked, length }) {
  $('result').textContent = length < 5 ? 'Too short. It needs at least 5 seconds of sound.'
    : checked.length ? `Drone heard at ${checked.map(([a, b]) => `${at(a)} to ${at(b)}`).join(', ')}.` : 'No drone heard in this recording.';
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
