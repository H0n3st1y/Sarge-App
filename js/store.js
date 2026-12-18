// Time-lapse frames live in IndexedDB (too big for localStorage). The list of time-lapses,
// with a small thumbnail each, lives in the main Sarge state so it renders instantly.

const DB = "sarge-media";
const STORE = "timelapses";
let dbp = null;

function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

async function run(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// rec: { id, frames: Blob[], times: number[], interval, w, h }
export const saveFrames = (rec) => run("readwrite", (s) => s.put(rec));
export const loadFrames = (id) => run("readonly", (s) => s.get(id));
export const deleteFrames = (id) => run("readwrite", (s) => s.delete(id));
export const allIds = () => run("readonly", (s) => s.getAllKeys());

// Ask the browser not to clear saved time-lapses when space runs low.
export function keepStorage() {
  navigator.storage?.persist?.().catch(() => {});
}
