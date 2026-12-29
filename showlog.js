// The page's own log, kept over restarts: one line per step with the phone's clock (ms) and the song position.
const KEY = "ledprops-show-log", MAX = 4000;
let lines = [];
try { lines = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}

export const audio = document.getElementById("audio");

export function log(what, x = "") {
  lines.push([Date.now(), audio.currentTime.toFixed(3) + (audio.paused ? " paused" : " playing") + (document.hidden ? " hidden" : ""), what, x].join(" | "));
  if (lines.length > MAX) lines = lines.slice(-MAX);
  try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch {}
}

export const text = () => lines.join("\n") + "\n";
export function clear() { lines = []; localStorage.removeItem(KEY); }
