// Where songs come from: files chosen on the phone, kept in its own storage (IndexedDB), never uploaded.
let db;

const done = r => new Promise((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });

export async function open() {
  const r = indexedDB.open("ledprops", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("songs", { keyPath: "id", autoIncrement: true });
  db = await done(r);
}

const table = mode => db.transaction("songs", mode).objectStore("songs");

export const all = () => done(table("readonly").getAll());
export const remove = id => done(table("readwrite").delete(id));

// resolves only when the song is really written, not when the request is accepted
export function save(song) {
  return new Promise((ok, bad) => {
    const t = db.transaction("songs", "readwrite"), r = t.objectStore("songs").put(song);
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => bad(t.error || r.error);
  });
}
