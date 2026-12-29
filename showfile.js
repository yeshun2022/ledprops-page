// Show files (*.ledshow): reading one, and keeping the last one on the phone (IndexedDB "ledprops-show").
// "LEDSHOW", 1 byte version, u32 little endian head length, head (UTF-8 JSON), song bytes; "at" counts from the end of the head.
const START = 12;

export async function read(file) {
  const first = new Uint8Array(await file.slice(0, START).arrayBuffer());
  if (first.length < START || String.fromCharCode(...first.subarray(0, 7)) !== "LEDSHOW") throw new Error("Not a show file");
  if (first[7] !== 1) throw new Error("Unknown show file version");
  const size = new DataView(first.buffer).getUint32(8, true), base = START + size;
  const damaged = () => new Error("Show file is damaged");
  if (base > file.size) throw damaged();
  let head;
  try { head = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await file.slice(START, base).arrayBuffer())); } catch { throw damaged(); }
  if (typeof head?.name !== "string" || !Array.isArray(head.songs) || !head.songs.length) throw damaged();
  const whole = n => Number.isInteger(n) && n >= 0;
  const songs = [];
  for (const s of head.songs) {
    // the id is one word of the message to the prop
    if (!s || !/^\S+$/.test(s.id) || typeof s.name !== "string" || !(s.seconds > 0) || !whole(s.at) || !whole(s.size) || !s.size || base + s.at + s.size > file.size) throw damaged();
    songs.push({ id: String(s.id), name: s.name, seconds: s.seconds, type: s.type || "audio/mpeg", data: await file.slice(base + s.at, base + s.at + s.size).arrayBuffer() });
  }
  return { name: head.name, songs };
}

const done = r => new Promise((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });

let db;
async function open() {
  if (db) return db;
  const r = indexedDB.open("ledprops-show", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("show");
  return db = await done(r);
}

export async function load() {
  return done((await open()).transaction("show").objectStore("show").get("show"));
}

// One record in one transaction: the old show stays until the new one is completely written.
export async function save(show) {
  const d = await open();
  return new Promise((ok, bad) => {
    const t = d.transaction("show", "readwrite"), r = t.objectStore("show").put(show, "show");
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => bad(t.error || r.error);
  });
}
