// js/idb.js — IndexedDB storage layer (unified — no bank prefix needed)
'use strict';

const IDB = (() => {
  const DB_NAME    = 'finledger_db';
  const DB_VERSION = 1;
  const STORE      = 'vault';
  let _db = null;

  async function open() {
    if (_db) return _db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE))
          db.createObjectStore(STORE, { keyPath: 'k' });
      };
      req.onsuccess = e => { _db = e.target.result; resolve(_db); };
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function get(key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result ? req.result.v : null);
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function set(key, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readwrite');
      const req = tx.objectStore(STORE).put({ k: key, v: value });
      req.onsuccess = () => resolve();
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function del(key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readwrite');
      const req = tx.objectStore(STORE).delete(key);
      req.onsuccess = () => resolve();
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function clearAll() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readwrite');
      const req = tx.objectStore(STORE).clear();
      req.onsuccess = () => resolve();
      req.onerror   = e => reject(e.target.error);
    });
  }

  // No prefix needed anymore — unified model
  // Kept for backward compat in case any code still calls these
  function setPrefix()    {}
  function getGlobal(k)   { return get(k); }
  function setGlobal(k,v) { return set(k, v); }

  // clearPrefixed = clearAll for unified model (only called for account wipe)
  async function clearPrefixed() { return clearAll(); }

  async function keys() {
    const db = await open();
    return new Promise((resolve, reject) => { const r = db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys(); r.onsuccess = () => resolve(r.result); r.onerror = e => reject(e.target.error); });
  }
  // Atomic: all records are written in one transaction, or none are.
  async function setMany(pairs) {
    if (!pairs.length) return; const db = await open();
    return new Promise((resolve, reject) => { const tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE); pairs.forEach(([k, v]) => st.put({ k, v })); tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = e => reject(e.target.error); });
  }
  return { keys, setMany, get, set, del, clearAll, clearPrefixed, setPrefix, getGlobal, setGlobal };
})();
