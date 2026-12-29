import * as store from "./store.js";
import * as tell from "./tell.js";
import { audio, log, text, clear } from "./log.js";

const VERSION = "1b-3";
const $ = id => document.getElementById(id);
const say = t => { $("msg").textContent = t; };
const clock = s => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

let songs = [], at = -1;  // songs = {id, name, seconds, url}

// ---- player
let timers = [];
function refreshSoon() {
  // the iPhone sometimes loses a jump; a new title 1 s and 2.2 s later sets the position right (bench 2026-12-29)
  timers.forEach(clearTimeout);
  timers = [1000, 2200].map(ms => setTimeout(() => { if (!audio.paused) log("refresh", tell.refresh(audio)); }, ms));
}

function select(i, why) {
  timers.forEach(clearTimeout); wish = null;
  at = i;
  const s = songs[i];
  audio.src = s.url; audio.load();
  tell.song(audio, s.name);
  localStorage.setItem("ledprops-song", s.id);
  log("song", s.name + " (" + why + ")");
  draw();
}

// Locked iPhone, page opened from its icon (Safari 26.6.1): Play after a pause says "playing" but the sound stands still.
// Four ways to compare: plain; session = tell iOS that this page plays music; reload = load the song again before Play;
// silent = a second, silent sound runs from the first Play on, so that iOS never closes the sound channel.
let mode = localStorage.getItem("ledprops-mode") || "plain", silence = null;
function useMode(m) {
  mode = m; $("mode").value = m;
  if (navigator.audioSession) try { navigator.audioSession.type = m === "session" ? "playback" : "auto"; } catch (e) { log("session type", e); }
  if (m !== "silent") silence?.pause();
  log("mode", m + ", session " + navigator.audioSession?.type + " " + navigator.audioSession?.state);
}
$("mode").onchange = () => { localStorage.setItem("ledprops-mode", $("mode").value); useMode($("mode").value); };

function silentSound() {
  const n = 16000, v = new DataView(new ArrayBuffer(44 + n)), word = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  word(0, "RIFF"); v.setUint32(4, 36 + n, true); word(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); word(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  const a = new Audio(URL.createObjectURL(new Blob([v], { type: "audio/wav" })));
  a.loop = true; return a;
}

function start(why) {
  log("play", why);
  if (mode === "silent") { silence ??= silentSound(); if (silence.paused) silence.play().then(() => log("silence on"), e => log("PLAYERR", "silence " + e)); }
  if (mode === "reload" && audio.currentTime > 0) {
    const t = audio.currentTime;
    audio.src = songs[at].url; audio.load();
    audio.addEventListener("loadedmetadata", () => { audio.currentTime = t; }, { once: true });
  }
  audio.play().catch(e => { log("PLAYERR", e); if (e.name !== "AbortError") say("Sound did not start"); });
}

// Sound that claims to play but stands still for 2.5 s: say so to the iPhone, or the props run on without music.
let seen = -1, still = 0;
setInterval(() => {
  if (audio.paused || audio.currentTime !== seen) { seen = audio.currentTime; still = 0; return; }
  if (++still < 5) return;
  still = 0; stopped = true; log("STUCK", mode + ", session " + navigator.audioSession?.state); audio.pause(); say("Sound did not start");
}, 500);

let stopped = true;
function play(why) { if (at < 0) return; stopped = false; say(""); start(why); }
function pause(why) { stopped = true; log("pause", why); audio.pause(); }

// quick jumps add up from the wished position; Safari sometimes drops one of two close jumps: then ask again
let wish = null, wishTimer = 0, again = 0, asked = 0;
function to(t, why) {
  if (at < 0 || !(audio.duration > 0)) return;
  wish = Math.max(0, Math.min(audio.duration - 1, t)); again = 0; asked = performance.now();
  log("jump", wish.toFixed(3) + " " + why);
  clearTimeout(wishTimer); wishTimer = setTimeout(() => { wish = null; }, 700);
  audio.currentTime = wish;
}
const by = (d, why) => to((wish ?? audio.currentTime) + d, why);

audio.onplaying = () => { tell.state(audio); refreshSoon(); log("playing"); draw(); };
audio.onpause = () => { if (audio.ended) return; tell.state(audio); log("paused"); draw(); };
audio.onseeked = () => {
  if (wish !== null) {
    const d = audio.currentTime - wish;
    if ((d < -.3 || d > (performance.now() - asked) / 1000 + .5) && again++ < 2) { log("jump again", wish.toFixed(3)); audio.currentTime = wish; }
  }
  tell.state(audio); if (!audio.paused) refreshSoon(); log("jumped"); time();
};
audio.onended = () => {
  log("ended");
  if (at + 1 < songs.length) { select(at + 1, "next"); start("next"); }
  else { stopped = true; tell.state(audio); draw(); }
};
audio.onerror = () => { if (at >= 0) { log("AUDIOERR", audio.error?.code + " " + audio.error?.message); say("Song can't be played"); } };
audio.ontimeupdate = time;
setInterval(() => { if (!audio.paused) log("still"); }, 30000);

$("play").onclick = () => audio.paused ? play("page") : pause("page");
$("back").onclick = () => by(-10, "page");
$("ahead").onclick = () => by(10, "page");
tell.onButtons({
  play: () => play("lock screen"), pause: () => pause("lock screen"),
  seekbackward: () => by(-10, "lock screen"), seekforward: () => by(10, "lock screen"),
  seekto: d => to(d.seekTime, "lock screen"),
}, k => log("no button", k));

// ---- list
function time() {
  $("time").textContent = at < 0 ? "\u00a0" : clock(audio.currentTime) + " / " + clock(audio.duration || songs[at].seconds || 0);
}
function draw() {
  $("title").textContent = at < 0 ? "LEDprops" : songs[at].name;
  $("play").textContent = audio.paused ? "Play" : "Pause";
  for (const id of ["play", "back", "ahead"]) $(id).disabled = at < 0;
  $("songs").replaceChildren(...songs.map((s, i) => {
    const li = document.createElement("li"), b = document.createElement("button"), x = document.createElement("button");
    li.className = i === at ? "on" : "";
    b.className = "song"; b.onclick = () => { stopped = true; select(i, "list"); };
    for (const t of [s.name, s.seconds ? clock(s.seconds) : ""]) b.append(Object.assign(document.createElement("span"), { textContent: t }));
    x.className = "remove"; x.textContent = "✕"; x.title = "Remove"; x.setAttribute("aria-label", "Remove " + s.name); x.onclick = () => drop(i);
    li.append(b, x); return li;
  }));
  time();
}

const item = r => ({ id: r.id, name: r.name, seconds: r.seconds, url: URL.createObjectURL(new Blob([r.data], { type: r.type })) });

function lengthOf(file) {
  return new Promise(ok => {
    const a = new Audio(), url = URL.createObjectURL(file), end = s => { clearTimeout(t); URL.revokeObjectURL(url); ok(s); };
    const t = setTimeout(() => end(0), 4000);
    a.onloadedmetadata = () => end(a.duration); a.onerror = () => end(-1);
    a.preload = "metadata"; a.src = url; a.load();
  });
}

$("add").onchange = async () => {
  const files = [...$("add").files]; $("add").value = ""; say("");
  for (const f of files) try {
    const seconds = await lengthOf(f);
    if (seconds < 0) { log("NOT A SONG", f.name); say(f.name + " can't be played"); continue; }
    const name = f.name.replace(/\.[^.]+$/, ""), old = songs.findIndex(s => s.name === name);
    const r = { name, type: f.type || "audio/mpeg", seconds, data: await f.arrayBuffer() };
    if (old >= 0) r.id = songs[old].id;
    r.id = await store.save(r);
    log("saved", name + ", " + r.data.byteLength + " B, " + seconds.toFixed(3) + " s");
    if (old < 0) songs.push(item(r));
    else { URL.revokeObjectURL(songs[old].url); songs[old] = item(r); if (old === at) { stopped = true; select(at, "replaced"); } }
    if (at < 0) select(0, "first"); else draw();
  } catch (e) { log("SAVEERR", f.name + " " + e); say(f.name + " was not saved"); }
  keep();
};

async function drop(i) {
  await store.remove(songs[i].id);
  log("removed", songs[i].name);
  const [s] = songs.splice(i, 1);
  if (i === at) {
    stopped = true; timers.forEach(clearTimeout); at = -1; audio.pause();
    if (songs.length) select(Math.min(i, songs.length - 1), "removed"); else { audio.removeAttribute("src"); audio.load(); }
  } else if (i < at) at--;
  URL.revokeObjectURL(s.url); draw();
}

async function keep() {
  try { const yes = await navigator.storage.persist(), e = await navigator.storage.estimate(); log("storage", "persistent " + yes + ", used " + e.usage + " of " + e.quota); }
  catch (e) { log("storage", "can't ask: " + e); }
}

// ---- log
$("share").onclick = async () => {
  const f = new File([text()], "ledprops-log-" + new Date().toISOString().slice(0, 19).replace(/:/g, "") + ".txt", { type: "text/plain" });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== "AbortError") say("Log was not shared"); } return; }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
$("clear").onclick = () => { clear(); log("log cleared"); say("Log cleared"); };
document.onvisibilitychange = () => log(document.hidden ? "hidden" : "visible");
addEventListener("pagehide", () => log("page left"));
addEventListener("pageshow", e => { if (e.persisted) log("page back"); });
addEventListener("error", e => log("JSERROR", e.message + " " + e.lineno));
addEventListener("unhandledrejection", e => log("JSERROR", e.reason));

// ---- start
async function offline() {
  if (!navigator.serviceWorker) { log("offline", "not possible"); return; }
  try {
    await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready;
    log("offline", "ready"); $("info").textContent = VERSION + " · offline ready";
  } catch (e) { log("offline", "failed: " + e); }
}

log("OPEN", VERSION + (standalone ? ", icon" : ", browser tab") + (navigator.onLine ? ", online" : ", no internet"));
log("phone", navigator.userAgent);
log("can", "media session " + tell.possible + ", position " + !!navigator.mediaSession?.setPositionState + ", audio session " + ("audioSession" in navigator) + ", service worker " + ("serviceWorker" in navigator) + ", persist " + !!navigator.storage?.persist + ", share " + !!navigator.canShare);
$("info").textContent = VERSION;
useMode(mode);
offline();
try {
  await store.open(); songs = (await store.all()).map(item);
  log("songs", songs.length + ": " + songs.map(s => s.name).join(", "));
  const last = Number(localStorage.getItem("ledprops-song")), i = songs.findIndex(s => s.id === last);
  if (songs.length) select(Math.max(0, i), "opened");
} catch (e) { log("STOREERR", e); say("Songs can't be read"); }
draw();
