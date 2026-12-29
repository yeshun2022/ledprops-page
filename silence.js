// Silence during a pause: without sound iOS puts a locked page to sleep, then Play does not arrive and another app takes the lock screen.
import { log } from "./log.js";
const SECONDS = 60, LONGEST = 600000;  // after 10 min the page may sleep
let a = null, since = 0;

function make() {
  const n = SECONDS * 8000, v = new DataView(new ArrayBuffer(44 + n)), word = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  word(0, "RIFF"); v.setUint32(4, 36 + n, true); word(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); word(36, "data"); v.setUint32(40, n, true);
  new Uint8Array(v.buffer, 44).fill(128);
  a = new Audio(URL.createObjectURL(new Blob([v], { type: "audio/wav" }))); a.loop = true;
}

// Safari lets a sound start by itself only after a tap has started it once
export function prime() { if (a) return; make(); a.play().then(() => { if (!since) a.pause(); }, e => log("SILENCEERR", "first " + e)); }

export function on() {
  if (!a) make();
  since = Date.now();
  if (a.paused) a.play().then(() => log("silence on"), e => log("SILENCEERR", e));
}
export function off() { since = 0; if (a && !a.paused) { a.pause(); log("silence off"); } }
export function check() { if (since && Date.now() - since > LONGEST) { log("silence", "10 min over"); off(); } }
