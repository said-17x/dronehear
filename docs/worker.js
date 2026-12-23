// Does the heavy listening away from the page, so that the page stays smooth.
import { DroneListener } from './detect.js';

let listener = null;
const ROWS = 130, SPAN = 4000; // height of the picture, hertz

/** One column of the picture, from low to high, 0 to 255. */
function column(now) {
  return Uint8Array.from({ length: ROWS }, (_, i) => {
    const from = Math.floor((i * SPAN) / ROWS / now.hz), to = Math.max(from + 1, Math.floor(((i + 1) * SPAN) / ROWS / now.hz));
    let top = -99;
    for (let b = from; b < to; b++) top = Math.max(top, now.tall[b]);
    return Math.max(0, Math.min(255, top * 11));
  });
}

onmessage = ({ data }) => {
  if (data.start) listener = new DroneListener(data.start, (now, verdict) => postMessage({ verdict, level: now.level, column: column(now) }), data.limit);
  else if (data.limit) listener && (listener.limit = data.limit);
  else if (data.learn) postMessage({ learned: listener?.learn() ?? false });
  else if (data.samples) listener?.push(data.samples);
  else if (data.file) {
    const seconds = [];
    let looks = 0, on = null;
    const all = data.file, checker = new DroneListener(data.rate, (_, v) => {
      const at = (looks++ * checker.hop) / data.rate;
      if (v.alarm && on === null) on = at;
      if (!v.alarm && on !== null) { seconds.push([on, at]); on = null; }
    }, data.fileLimit);
    for (let i = 0; i < all.length; i += 48000) checker.push(all.subarray(i, i + 48000));
    if (on !== null) seconds.push([on, all.length / data.rate]);
    postMessage({ checked: seconds, length: all.length / data.rate });
  }
};
