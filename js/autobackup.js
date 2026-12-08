// js/autobackup.js — Automatic rolling backups
// Lives in a COMPLETELY SEPARATE IndexedDB database from the app's main
// data (see js/idb.js — 'finledger_db'). This is deliberate: "Wipe All
// Data" only ever clears the main database, so these snapshots survive
// a wipe (accidental or intentional) untouched. They're the safety net
// for exactly the failure mode where the main data is gone and there's
// no other copy anywhere.
'use strict';

const ABK = (() => {
  const DB_NAME    = 'finledger_autobackup_db';
  const DB_VERSION = 1;
  const STORE      = 'snapshots';
  const MAX_KEEP   = 6; // rolling window — oldest gets pruned automatically
  let _db = null;

  async function open() {
    if (_db) return _db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE))
          db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = e => { _db = e.target.result; resolve(_db); };
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function put(snapshot) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror    = e => reject(e.target.error);
    });
  }

  async function getAll() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function getOne(id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror   = e => reject(e.target.error);
    });
  }

  async function del(id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror    = e => reject(e.target.error);
    });
  }

  return { put, getAll, getOne, del, MAX_KEEP };
})();

// ── Snapshot on meaningful moments ──────────────────────
// - Right after a successful unlock (baseline, so there's always something
//   recent even if nothing else triggers a snapshot that session)
// - Immediately before a wipe is even attempted (see backup.js)
// - When the app is backgrounded, throttled so it doesn't fire constantly
let _lastSnapshotAt = 0;
async function saveAutoBackupSnapshot(label, opts = {}) {
  const { throttleMs = 0 } = opts;
  const now = Date.now();
  if (throttleMs && (now - _lastSnapshotAt) < throttleMs) return;
  if (typeof _buildBackupPayload !== 'function') return; // backup.js not loaded yet
  if (typeof hasPinSet === 'function' && !hasPinSet()) return; // nothing set up yet

  const payload = await _buildBackupPayload();
  if (!payload.data || !payload.data.length) return; // nothing worth backing up yet

  _lastSnapshotAt = now;
  const snapshot = { id: now, label: label || 'Auto-Backup', ts: now, payload };
  await ABK.put(snapshot);

  // Prune down to the most recent MAX_KEEP snapshots
  const all = await ABK.getAll();
  if (all.length > ABK.MAX_KEEP) {
    all.sort((a, b) => b.ts - a.ts);
    for (const old of all.slice(ABK.MAX_KEEP)) await ABK.del(old.id);
  }
}

async function listAutoBackups() {
  const all = await ABK.getAll();
  return all.sort((a, b) => b.ts - a.ts);
}

function _formatBackupTime(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }) +
         ' · ' + d.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' });
}

// ── UI: pick a snapshot to restore, from the Profile drawer ───────────
async function openAutoBackupPicker() {
  const overlay = document.getElementById('pickerOverlay');
  const title   = document.getElementById('pickerSheetTitle');
  const body    = document.getElementById('pickerSheetBody');
  if (!overlay || !body) return;
  body.innerHTML = '';
  title.textContent = 'Restore an Auto-Backup';

  const snapshots = await listAutoBackups();
  if (!snapshots.length) {
    body.innerHTML = `<div style="font-size:12px;color:var(--muted);padding:14px 6px;text-align:center">
      No auto-backups yet — one is saved automatically each time you unlock the app, and right before any data wipe.
    </div>`;
  } else {
    snapshots.forEach(s => {
      const row = document.createElement('div');
      row.className = 'sheet-pill';
      row.style.cssText = 'display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;box-sizing:border-box;padding:12px 14px;cursor:pointer;border-radius:12px;margin-bottom:8px';
      row.innerHTML = `
        <span style="font-weight:600;font-size:13px">${escHtml(s.label)}</span>
        <span style="font-size:11px;color:var(--muted)">${_formatBackupTime(s.ts)} · ${s.payload?.data?.length || 0} records</span>`;
      row.onclick = () => { closePicker(); _confirmRestoreAutoBackup(s); };
      body.appendChild(row);
    });
  }

  overlay.classList.add('show');
  document.body.style.overflow = 'hidden';
}

async function _confirmRestoreAutoBackup(snapshot) {
  showConfirm({
    title: 'Restore This Backup',
    msg: `Overwrite current data with the auto-backup from ${_formatBackupTime(snapshot.ts)} (${snapshot.payload?.data?.length || 0} records)? Your current data will be replaced.`,
    icon: '📦', okLabel: 'Restore', okClass: 'btn-blue',
    onOk: async () => {
      await _applyRestorePayload(snapshot.payload);
      showToast('Restored from auto-backup — ' + (snapshot.payload?.data?.length || 0) + ' records', 'success');
      addLog('Restored from auto-backup', '♻️');
      if (typeof closeProfileDrawer === 'function') closeProfileDrawer();
    }
  });
}

// Snapshot on unlock (called from lock.js) and when backgrounding the app
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    saveAutoBackupSnapshot('Auto (app backgrounded)', { throttleMs: 10 * 60 * 1000 }).catch(() => {});
  }
});
