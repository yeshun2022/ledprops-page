// How the show page tells the prop: the iPhone shows it title, artist and album of the page's sound.
import { log } from "./showlog.js?v=2-4";

const M = navigator.mediaSession;
export const possible = !!M;

const KEY = "ledprops-show-count";
let count = Number(localStorage.getItem(KEY)) || 0;  // counts on after a restart

// album, six words: L1, routine id, count, position (s), brightness level 0..255, state P / H / X; while looping three more: start (s), end (s), pause (ms) the sound needs to start again
export function send(audio, m) {
  localStorage.setItem(KEY, ++count);
  const album = `L1 ${m.id} ${count} ${m.position.toFixed(3)} ${m.level} ${m.state}` + (m.loop ? ` ${m.loop.A.toFixed(3)} ${m.loop.B.toFixed(3)} ${m.loop.pause}` : "");
  log("tell", album);
  if (!M) return;
  M.metadata = new MediaMetadata({ title: m.state === "P" ? m.name : "Unlock to play", artist: "LEDprops", album });
  state(audio);
}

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
