// How the page tells the props: iPhone shows them the title, playing / paused and the position of the page's sound.
const M = navigator.mediaSession;
export const possible = !!M;

let name = "", n = Number(localStorage.getItem("ledprops-count")) || 0;  // counts on after a restart: never the same title twice
const count = () => localStorage.setItem("ledprops-count", ++n);

// Paused and locked, the title says what to do. The props hold their light as long as it does, also if iOS claims "playing".
const HOLD = "Unlock to play";
let held = false;

function meta(audio) {
  // The counter makes every title a new one: only then does the iPhone surely pass on the position.
  // The album carries counter and position, so that the prop's log can be compared with this page's.
  M.metadata = new MediaMetadata({ title: held ? HOLD : name + " / " + n, artist: "LEDprops", album: n + " " + audio.currentTime.toFixed(3) });
}

export function song(audio, title) { if (!M) return; name = title; held = false; count(); meta(audio); }

export function hold(audio, on) { if (!M || on === held) return; held = on; count(); meta(audio); state(audio); }

export function refresh(audio) { if (!M) return 0; count(); meta(audio); state(audio); return n; }

export function state(audio) {
  if (!M) return;
  M.playbackState = audio.paused ? "paused" : "playing";
  if (!(audio.duration > 0 && audio.duration < Infinity)) return;
  try { M.setPositionState({ duration: audio.duration, playbackRate: 1, position: Math.min(audio.currentTime, audio.duration) }); } catch {}
}

export function onButtons(list, failed) {
  if (!M) return;
  for (const [k, f] of Object.entries(list)) try { M.setActionHandler(k, d => f(d || {})); } catch { failed(k); }
}
