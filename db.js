// Tiny dependency-free IndexedDB wrapper.
// If the browser blocks IndexedDB (private mode, embedded viewers),
// it works in memory and the app shows a warning.
window.DB = (function () {
  "use strict";
  const NAME = "my-day"; // kept as is so existing data keeps loading
  const VERSION = 1;
  const STORES = {
    settings: "key",
    routines: "id",
    books: "id",
    log: "id",
    reads: "id",
    days: "date",
    photos: "id"
  };
  let db = null;
  let mem = null;

  function open() {
    return new Promise((resolve) => {
      if (!("indexedDB" in window)) return resolve(false);
      let req;
      try { req = indexedDB.open(NAME, VERSION); } catch (e) { return resolve(false); }
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const [name, keyPath] of Object.entries(STORES)) {
          if (!d.objectStoreNames.contains(name)) d.createObjectStore(name, { keyPath });
        }
      };
      req.onsuccess = () => { db = req.result; resolve(true); };
      req.onerror = () => resolve(false);
      req.onblocked = () => resolve(false);
    });
  }

  function run(stores, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let out;
      tx.oncomplete = () => resolve(out && "result" in out ? out.result : out);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      out = fn(tx);
    });
  }
  const keyOf = (store, v) => v[STORES[store]];
  const clone = (v) => (v && typeof v === "object" && !(v instanceof Blob) ? structuredClone(v) : v);

  return {
    STORES: Object.keys(STORES),
    get persistent() { return !!db; },

    async init() {
      const ok = await open();
      if (!ok) {
        mem = {};
        for (const s of Object.keys(STORES)) mem[s] = new Map();
      }
      // Ask the browser not to evict data when storage is low (matters on iPhone).
      try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
      return ok;
    },

    getAll(store) {
      if (mem) return Promise.resolve([...mem[store].values()].map(clone));
      return run(store, "readonly", (tx) => tx.objectStore(store).getAll());
    },
    get(store, key) {
      if (mem) return Promise.resolve(clone(mem[store].get(key)));
      return run(store, "readonly", (tx) => tx.objectStore(store).get(key));
    },
    put(store, value) {
      if (mem) { mem[store].set(keyOf(store, value), clone(value)); return Promise.resolve(); }
      return run(store, "readwrite", (tx) => { tx.objectStore(store).put(value); });
    },
    del(store, key) {
      if (mem) { mem[store].delete(key); return Promise.resolve(); }
      return run(store, "readwrite", (tx) => { tx.objectStore(store).delete(key); });
    },
    // Replace a store's whole content in one transaction.
    replaceAll(store, values) {
      if (mem) { mem[store] = new Map(values.map((v) => [keyOf(store, v), clone(v)])); return Promise.resolve(); }
      return run(store, "readwrite", (tx) => {
        const s = tx.objectStore(store);
        s.clear();
        values.forEach((v) => s.put(v));
      });
    },
    clearAll() {
      if (mem) { for (const s of Object.keys(STORES)) mem[s].clear(); return Promise.resolve(); }
      return run(Object.keys(STORES), "readwrite", (tx) => {
        for (const s of Object.keys(STORES)) tx.objectStore(s).clear();
      });
    }
  };
})();
