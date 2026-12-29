// Test page for stage 1c: do messages reach the prop while the music is paused? The normal page plus four buttons; not saved for offline.
import "./page.js";
import { audio, log } from "./log.js";

const NEEDS = "1b-8", $ = id => document.getElementById(id), M = navigator.mediaSession;

// The message is the third word of the album. kind "title" = the title changes too, "album" = only the album does.
let sent = 0;
function send(word, kind) {
  const old = M?.metadata;
  if (!old) return;
  const id = "p" + Date.now().toString(36) + "." + ++sent, base = old.title.startsWith("Unlock to play") ? "Unlock to play" : old.title.replace(/ #\d+$/, "");
  M.metadata = new MediaMetadata({ title: kind === "title" ? base + " #" + sent : old.title, artist: old.artist, album: id + " " + audio.currentTime.toFixed(3) + " " + word });
  log("message", id + " " + word + " " + kind);
}

$("stop").onclick = () => { if (!audio.paused) $("play").click(); send("stop", "title"); };
$("check").onclick = () => { if (audio.paused) send("check", "title"); };

const LEVELS = [50, 20, 100]; let level = 0;
$("bright").onclick = () => { if (!audio.paused) return; level = (level + 1) % 3; $("bright").textContent = "Bright " + LEVELS[level]; send("b" + LEVELS[level], "title"); };

// one every 3 s, title and album by turns
let k = 0, timer = 0;
function next() {
  if (!audio.paused || k >= 20) { clearInterval(timer); timer = 0; $("series").textContent = "20 messages"; log("series", k + " sent"); return; }
  k++; send("m" + k, k % 2 ? "title" : "album"); $("series").textContent = k + " of 20";
}
$("series").onclick = () => { if (timer || !audio.paused) return; k = 0; timer = setInterval(next, 3000); next(); };

// Safari may still hold an older saved page: it fetches the new one now and shows it at the next opening
if (!$("info").textContent.startsWith(NEEDS)) { $("msg").textContent = "Reload this page"; log("OLD PAGE", $("info").textContent); }
log("test", "paused messages");
