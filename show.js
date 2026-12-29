// The show page: one show, its set list and the playback strip, as Perform in the main program. The prop is told through telltale.js.
import * as showfile from "./showfile.js?v=2-1";
import * as tell from "./telltale.js?v=2-1";
import { audio, log, text, clear } from "./showlog.js?v=2-1";

const VERSION = "2-1", SKIP = 10;
const PLAY = "M5 3l12 7-12 7z", PAUSE = "M5 3h4v14H5zM11 3h4v14h-4z";
const $ = id => document.getElementById(id);
const put = (e, k, v) => { if (e[k] !== v) e[k] = v; };
const clock = t => { t = Math.floor(Math.max(0, t || 0) + 1e-6); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
const say = t => { $("msg").textContent = t; $("msg").hidden = !t; };

let show = null, songs = [], at = -1;   // songs = {id, name, seconds, url}
let st = "X";                           // told to the prop: P plays, H held, X stopped
let ask = -1;                           // row of the song asked about while one plays
const length = () => audio.duration > 0 && audio.duration < Infinity ? audio.duration : at < 0 ? 0 : songs[at].seconds;

// ---- brightness
const stored = Number(localStorage.getItem("ledprops-show-light") ?? 100);
$("light").value = stored >= 0 && stored <= 100 ? stored : 100;
const level = () => Math.round(255 * ($("light").value / 100) ** 2);
const percent = () => { $("percent").textContent = $("light").value + "%"; };
let lightSent = 0, lightTimer = 0;
$("light").oninput = () => {
  percent(); localStorage.setItem("ledprops-show-light", $("light").value);
  if (lightTimer) return;   // the waiting one takes the newest value
  lightTimer = setTimeout(() => { lightTimer = 0; lightSent = performance.now(); send(); }, Math.max(0, 150 - (performance.now() - lightSent)));
};
percent();

// ---- message to the prop
function send(position) {
  if (at < 0) return;
  const s = songs[at];
  position ??= audio.ended ? length() : audio.currentTime;
  tell.send(audio, { id: s.id, name: s.name, position, level: level(), state: st });
}
let timers = [];
function quiet() { timers.forEach(clearTimeout); timers = []; }
function refreshSoon() {
  // the iPhone sometimes loses a jump; a new message 1 s and 2.2 s later sets the position right (bench 2026-12-29)
  quiet();
  timers = [1000, 2200].map(ms => setTimeout(() => { if (!audio.paused) send(); }, ms));
}

// ---- loop
let A = null, B = null, loopOn = false;
const looping = () => loopOn && A !== null && B !== null && B > A;
const outside = t => looping() && (t >= B || t < A - .05);
const intoLoop = t => outside(t) ? A : t;
let aimed = 0;
function wrapCheck() {
  if (audio.paused || audio.seeking || trying || wish !== null || !looping()) return;
  const t = audio.currentTime;
  if (outside(t)) { to(A, "loop"); return; }
  clearTimeout(aimed);
  if (B - t < .06) aimed = setTimeout(wrapCheck, (B - t) * 1000 + 2);
}
setInterval(() => { wrapCheck(); if (!audio.paused) time(); }, 50);
function mark(which) {
  if (at < 0) return;
  const t = audio.ended ? length() : wish ?? audio.currentTime;
  if (which === "A") A = t; else B = t;
  log("loop", which + " " + t.toFixed(3)); say(""); draw();
}
function toggleLoop() {
  if (!loopOn && (A === null || B === null || B <= A)) { say("Set a loop start and a later loop end first."); return; }
  loopOn = !loopOn; say(""); log("loop", loopOn ? "on " + A.toFixed(3) + " " + B.toFixed(3) : "off"); draw();
}
function clearLoop() { A = B = null; loopOn = false; say(""); log("loop", "cleared"); draw(); }

// ---- player
function select(i, why, state = "H") {
  quiet(); clearTimeout(aimed); wish = null; ask = -1; A = B = null; loopOn = false; say("");
  audio.pause();
  at = i; st = state;
  const s = songs[i];
  audio.src = s.url; audio.load();
  localStorage.setItem("ledprops-show-song", s.id);
  log("song", s.name + " (" + why + ")");
  send(0); draw();
}

// at the end Play starts from the beginning; inside a loop from A
function prepare() {
  let t = audio.currentTime;
  if (audio.ended || t >= length() - .1) t = 0;
  t = intoLoop(t);
  if (audio.ended || Math.abs(t - audio.currentTime) > .01) audio.currentTime = t;
}
function start(why) {
  log("play", why);
  audio.play().catch(e => {
    log("PLAYERR", e);
    if (e.name === "AbortError") return;   // paused or changed before it began
    say("Sound did not start");
    if (st === "P") { st = "H"; send(); draw(); }
  });
}
function play(why) { if (at < 0) return; say(""); prepare(); start(why); }
function pause(why) {
  log("pause", why);
  quiet(); clearTimeout(aimed);
  if (st === "P") { st = "H"; send(); }
  audio.pause(); draw();
}
function stop() {
  if (at < 0) return;
  log("stop", "page");
  quiet(); clearTimeout(aimed); wish = null; ask = -1; st = "X"; say("");
  audio.pause(); audio.currentTime = 0;
  send(0); draw();
}

// Sound that claims to play but stands still for 2.5 s: say so to the iPhone, or the prop runs on without music.
let seen = -1, still = 0, beat = Date.now(), woke = 0;
setInterval(() => {
  if (asleep()) woke = Date.now();
  beat = Date.now();
  if (audio.paused || audio.currentTime !== seen) { seen = audio.currentTime; still = 0; return; }
  if (++still < 5) return;
  still = 0; log("STUCK", "session " + navigator.audioSession?.state); pause("stuck"); say("Sound did not start");
}, 500);

// iOS puts a locked page without sound to sleep; a tap from that time arrives only at waking
const asleep = () => Date.now() - beat > 3000;
const late = () => asleep() || Date.now() - woke < 1000;

// quick jumps add up from the wished position; Safari sometimes drops one of two close jumps: then ask again
let wish = null, wishTimer = 0, again = 0, asked = 0;
function to(t, why) {
  if (at < 0 || !(audio.duration > 0)) return;
  if (why !== "loop") {
    t = Math.max(0, Math.min(audio.duration - 1, t));
    if (!audio.paused || audio.ended) t = intoLoop(t);   // paused or stopped: only the start position moves, Play brings it into the loop
  }
  wish = t; again = 0; asked = performance.now();
  log("jump", wish.toFixed(3) + " " + why);
  clearTimeout(wishTimer); wishTimer = setTimeout(() => { wish = null; }, 700);
  audio.currentTime = wish;
  time();
}
const by = (d, why) => to((wish ?? audio.currentTime) + d, why);

function running() { st = "P"; send(); refreshSoon(); draw(); }
audio.onplaying = () => { if (trying) return; log("playing"); running(); };
audio.onpause = () => {
  if (audio.ended) return;
  log("paused");
  if (st === "P" && audio.paused) { quiet(); st = "H"; send(); } else tell.state(audio);
  draw();
};
audio.onseeked = () => {
  if (wish !== null) {
    const d = audio.currentTime - wish;
    if ((d < -.3 || d > (performance.now() - asked) / 1000 + .5) && again++ < 2) { log("jump again", wish.toFixed(3)); audio.currentTime = wish; }
  }
  log("jumped"); send(); if (!audio.paused) refreshSoon(); time(); draw();
};
audio.onended = () => {
  log("ended");
  if (looping()) { to(A, "loop"); start("loop"); return; }   // B is the end of the song
  quiet(); st = "H"; send(length()); draw();
};
audio.onloadedmetadata = () => { tell.state(audio); time(); };
audio.onerror = () => { if (at >= 0) { log("AUDIOERR", audio.error?.code + " " + audio.error?.message); say("Song can't be played"); } };
audio.ontimeupdate = () => time();
setInterval(() => { if (!audio.paused) log("still"); }, 30000);

// Play while locked: start and look whether the sound really runs. If not, back to the pause.
let trying = false;
function playLocked() {
  if (at < 0 || trying || !audio.paused) return;
  if (late()) { log("late", "play, lock screen"); return; }  // an old tap must not start the music now
  prepare();
  const from = audio.currentTime, t0 = Date.now();
  trying = true; log("try", "play, lock screen");
  audio.play().catch(e => log("try failed", e));
  const look = setInterval(() => {
    const runs = !audio.paused && audio.currentTime - from > .2;
    if (!runs && Date.now() - t0 < 1500) return;
    clearInterval(look); trying = false;
    if (runs) { log("play", "lock screen"); running(); }
    else { log("no sound", "lock screen"); audio.pause(); }
  }, 100);
}
tell.onButtons({
  play: () => document.hidden ? playLocked() : play("control centre"),
  pause: () => pause(document.hidden ? "lock screen" : "control centre"),
  seekbackward: () => by(-SKIP, "lock screen"), seekforward: () => by(SKIP, "lock screen"),
  seekto: d => to(d.seekTime, "lock screen"),
}, k => log("no button", k));

// ---- set list
function choose(i) {
  if (i === at) return;
  if (audio.paused) { select(i, "list"); return; }
  ask = i; draw();
}
const el = (tag, cls, txt) => Object.assign(document.createElement(tag), { className: cls, textContent: txt ?? "" });
function key(cls, txt, fn) { const b = el("button", cls, txt); b.type = "button"; b.onclick = fn; return b; }
let drawn = "";
function list() {
  const live = !audio.paused;
  const now = [show?.name, songs.length && songs[0].url, at, live, ask].join("|");
  if (now === drawn) return;
  drawn = now;
  const box = $("list"), rows = [];
  songs.forEach((s, i) => {
    const on = i === at && live, b = key("item" + (i === at ? " cued" : "") + (on ? " live" : ""), "", () => choose(i));
    b.append(el("span", "mk", on ? "\u25b6\ufe0e" : i + 1), el("span", "nm", s.name), el("span", "ln", clock(s.seconds)));
    rows.push(b);
    if (i === ask) {
      const q = el("div", "ask");
      q.append(el("span", "", `Switch to ${s.name}?`), key("yes", "Switch", () => select(ask, "switch")), key("no", "Cancel", () => { ask = -1; draw(); }));
      rows.push(q);
    }
  });
  box.replaceChildren(...rows);
  (box.querySelector(".ask") || box.querySelector(".cued"))?.scrollIntoView({ block: "nearest" });
}

// ---- playback strip
let drag = null;   // position under the finger
const pct = (t, d) => Math.max(0, Math.min(100, t / d * 100)) + "%";
function time() {
  const d = length(), t = drag ?? (audio.ended ? d : audio.currentTime);
  put($("now"), "textContent", clock(Math.min(t, d)));
  put($("len"), "textContent", "/ " + clock(d));
  const x = d ? pct(t, d) : "0%";
  put($("fill").style, "width", x); put($("head").style, "left", x);
  $("bar").setAttribute("aria-valuemax", d.toFixed(0)); $("bar").setAttribute("aria-valuenow", t.toFixed(0));
  put($("stop"), "disabled", at < 0 || (audio.paused && !(audio.currentTime > 0)));
}
function draw() {
  if (audio.paused) ask = -1;
  const none = at < 0, live = !audio.paused;
  list();
  put($("tab"), "textContent", show ? show.name : "Open show");
  put($("tab"), "disabled", live);
  put($("name"), "textContent", none ? "No show" : songs[at].name);
  for (const id of ["play", "back", "ahead", "a", "b", "loop"]) $(id).disabled = none;
  $("next").disabled = none || at + 1 >= songs.length;
  $("playicon").setAttribute("d", live ? PAUSE : PLAY);
  $("play").title = live ? "Pause" : "Play"; $("play").setAttribute("aria-label", $("play").title);
  const d = length(), band = d > 0 && A !== null && B !== null && B > A;
  for (const [id, key, t, word] of [["markA", "a", A, "start"], ["markB", "b", B, "end"]]) {
    $(id).hidden = !d || t === null;
    if (d && t !== null) $(id).style.left = pct(t, d);
    $(key).classList.toggle("on", t !== null);
    $(key).title = t === null ? `Mark loop ${word} here` : `Loop ${word} ${clock(t)}`; $(key).setAttribute("aria-label", $(key).title);
  }
  $("band").hidden = !band;
  if (band) { $("band").style.left = pct(A, d); $("band").style.width = pct(B - A, d); }
  $("band").classList.toggle("on", loopOn);
  $("loop").classList.toggle("on", loopOn);
  $("unloop").style.visibility = A === null && B === null ? "hidden" : "";   // its place stays: A / B / Loop must not move
  time();
}

// the bar: drag, the jump comes on release
const under = e => { const r = $("track").getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * length(); };
$("bar").onpointerdown = e => { if (at < 0 || !e.isPrimary) return; $("bar").setPointerCapture(e.pointerId); drag = under(e); time(); };
$("bar").onpointermove = e => { if (drag === null) return; drag = under(e); time(); };
$("bar").onpointerup = e => { if (drag === null) return; const t = under(e); drag = null; to(t, "bar"); };
$("bar").onpointercancel = () => { drag = null; time(); };

$("play").onclick = () => audio.paused ? play("page") : pause("page");
$("stop").onclick = stop;
$("next").onclick = () => { if (at + 1 < songs.length) choose(at + 1); };
$("back").onclick = () => by(-SKIP, "page");
$("ahead").onclick = () => by(SKIP, "page");
$("a").onclick = () => mark("A");
$("b").onclick = () => mark("B");
$("loop").onclick = toggleLoop;
$("unloop").onclick = clearLoop;

// ---- the show
function use(next) {
  const old = songs;
  show = next;
  songs = next.songs.map(s => ({ id: s.id, name: s.name, seconds: s.seconds, url: URL.createObjectURL(new Blob([s.data], { type: s.type })) }));
  drawn = "";
  return () => old.forEach(s => URL.revokeObjectURL(s.url));
}
$("tab").onclick = () => $("file").click();
$("file").onchange = async () => {
  const f = $("file").files[0]; $("file").value = "";
  if (!f) return;
  say("");
  let next;
  try { next = await showfile.read(f); } catch (e) { log("SHOWERR", f.name + " " + e.message); say(e.message); return; }
  try { await showfile.save(next); } catch (e) { log("SAVEERR", f.name + " " + e); say("Show was not saved"); return; }
  log("show", next.name + ", " + next.songs.length + " songs, " + f.size + " B");
  quiet(); audio.pause();
  const free = use(next);
  select(0, "new show"); free();
  try { const yes = await navigator.storage.persist(), e = await navigator.storage.estimate(); log("storage", "persistent " + yes + ", used " + e.usage + " of " + e.quota); }
  catch (e) { log("storage", "can't ask: " + e); }
};

// ---- log
$("share").onclick = async () => {
  const f = new File([text()], "ledprops-log-" + new Date().toISOString().slice(0, 19).replace(/:/g, "") + ".txt", { type: "text/plain" });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== "AbortError") say("Log was not shared"); } return; }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
$("clear").onclick = () => { clear(); log("log cleared"); };
document.onvisibilitychange = () => log(document.hidden ? "hidden" : "visible");
addEventListener("pagehide", () => log("page left"));
addEventListener("pageshow", e => { if (e.persisted) log("page back"); });
addEventListener("error", e => log("JSERROR", e.message + " " + e.lineno));
addEventListener("unhandledrejection", e => log("JSERROR", e.reason));

// ---- start
log("OPEN", "show " + VERSION + (navigator.standalone ? ", icon" : ", browser tab") + (navigator.onLine ? ", online" : ", no internet"));
log("phone", navigator.userAgent);
log("can", "media session " + tell.possible + ", position " + !!navigator.mediaSession?.setPositionState + ", audio session " + ("audioSession" in navigator));
draw();
try {
  const kept = await showfile.load();
  if (kept && !show) {
    use(kept);
    const last = localStorage.getItem("ledprops-show-song"), i = songs.findIndex(s => s.id === last);
    select(Math.max(0, i), "opened", "X");
  }
} catch (e) { log("STOREERR", e); say("Show can't be read"); }
draw();
