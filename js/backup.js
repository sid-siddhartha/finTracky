// js/backup.js — Backup & Restore
// Plain backup:     always works, survives any PIN change or wipe
// Encrypted backup: keyed to SECURITY PHRASE, not PIN — works even after PIN reset
'use strict';

// ── PLAIN EXPORT ─────────────────────────────────────
async function _buildBackupPayload() {
  // getData() only returns the CURRENTLY ACTIVE account's records (unless
  // "All Accounts" happens to be selected) — a backup taken while viewing
  // a single account must still capture every account, or restoring it
  // later silently wipes out every other account's history. getAllData()
  // is unfiltered by design; use that here regardless of what's on screen.
  const d  = await getAllData();
  const b  = await getBudgets(), g = await getGoals();
  const pr = await getUserProfile();
  const accounts = typeof getAccounts === 'function' ? getAccounts() : [];

  // Opening balance and credit cards are stored per-account — capture
  // every account's, not just whichever one is currently active.
  const openingBalances = {};
  const creditCards = {};
  const acctIds = accounts.length ? accounts.map(a => a.id) : ['default'];
  for (const id of acctIds) {
    openingBalances[id] = typeof getOpeningBalance === 'function' ? await getOpeningBalance(id) : null;
    creditCards[id]     = typeof getCreditCards === 'function' ? await getCreditCards(id) : [];
  }

  return {
    _type:'finledger_plain', version:7, ts:Date.now(),
    data:d, budgets:b, goals:g, plan: (typeof getPlan==='function' ? await getPlan() : undefined), people: (typeof getPeople==='function' ? await getPeople() : undefined), currency:S(),
    accounts, openingBalances, creditCards, profile:pr,
    // Legacy single-account field, kept for older restore code paths
    openingBalance: openingBalances[acctIds[0]] || null,
  };
}

async function backupData() {
  const payload = JSON.stringify(await _buildBackupPayload());
  _downloadBlob(payload, 'finledger_' + _today() + '.finledger', 'application/json');
  showToast('Plain backup saved — always restorable', 'success');
  addLog('Plain backup exported', '💾');
}

// ── ENCRYPTED EXPORT (phrase-keyed — survives PIN resets) ──
async function backupEncrypted() { showToast('Use plain backup or PDF export', 'info'); }

function closeEncBackupModal() {}

async function doEncryptedBackup() {}

// ── RESTORE ───────────────────────────────────────────
async function restoreData(evt) {
  const file = evt.target.files[0]; if (!file) return;
  try {
    const text   = await file.text();
    const parsed = JSON.parse(text);
    let payload;

    if (parsed._type === 'finledger_plain') {
      // Plain — no decryption needed
      payload = parsed;

    } else if (parsed._type === 'finledger_enc_v2') {
      // Encrypted with security phrase
      const ph = await showPromptDialog({
        title: 'Security Phrase Needed',
        msg: 'Enter your security phrase to restore this encrypted backup.',
        icon: '🔐', placeholder: 'Security phrase', okLabel: 'Restore', inputType: 'password'
      });
      if (!ph) { evt.target.value = ''; return; }
      try {
        const bkKey = await derivePhraseKey(ph.trim() + '_backup_v1');
        payload = JSON.parse(await CR.decrypt(parsed.iv, parsed.ct, bkKey));
      } catch {
        showToast('Wrong security phrase — cannot restore encrypted backup', 'error');
        evt.target.value = ''; return;
      }

    } else if (parsed.data && Array.isArray(parsed.data)) {
      // Legacy plain format
      payload = parsed;

    } else if (parsed.iv && parsed.ct) {
      // Legacy PIN-encrypted — try current key
      try {
        payload = JSON.parse(await CR.decrypt(parsed.iv, parsed.ct, STATE.cryptoKey));
      } catch {
        showToast('Cannot restore — this is an old encrypted backup that requires the original PIN. Use a plain backup instead.', 'error');
        evt.target.value = ''; return;
      }
    } else {
      throw new Error('Unknown format');
    }

    const { data, budgets, goals, currency, openingBalance, profile } = payload;
    if (!Array.isArray(data)) throw new Error('Invalid data');
    // Show custom confirm before restoring
    await new Promise((res, rej) => {
      showConfirm({
        title: 'Restore Backup',
        msg: `Overwrite current data with ${data.length} records from this backup?`,
        icon: '📦', okLabel: 'Restore', okClass: 'btn-blue', onOk: res
      });
      document.getElementById('confirmDialogCancel').addEventListener('click', () => rej('cancelled'), { once: true });
    }).catch(() => { evt.target.value = ''; throw new Error('cancelled'); });
    await _applyRestorePayload(payload);
    showToast('Restored — ' + data.length + ' records', 'success');
    addLog('Data restored', '♻️');
  } catch(e) {
    if (e?.message !== 'cancelled') {
      console.error('Restore:', e);
      showToast('Restore failed — file may be corrupt or unrecognised format', 'error');
    }
  }
  evt.target.value = '';
}

// Shared by file-restore and auto-backup restore — actually writes a
// backup payload's contents into storage and refreshes the UI.
async function _applyRestorePayload(payload) {
  const { data, budgets, goals, currency, openingBalance, profile,
          accounts, openingBalances, creditCards } = payload;
  await saveData(data);
  await saveBudgets(budgets || {});
  await saveGoals(goals || []);
  if (payload.plan && typeof savePlan === 'function') await savePlan(payload.plan);
  if (payload.people && typeof savePeople === 'function') await savePeople(payload.people);
  if (profile) await saveUserProfile(profile);
  if (currency) { localStorage.setItem('fl_display_sym', currency); updateCsym(); }

  if (Array.isArray(accounts) && accounts.length && typeof saveAccounts === 'function') {
    // Newer (v7+) multi-account backup — restore the account list itself,
    // plus each account's own opening balance and credit cards.
    saveAccounts(accounts);
    for (const a of accounts) {
      const ob = openingBalances?.[a.id];
      if (ob && typeof saveOpeningBalance === 'function') await saveOpeningBalance(ob, a.id);
      const cc = creditCards?.[a.id];
      if (Array.isArray(cc) && typeof saveCreditCards === 'function') await saveCreditCards(cc, a.id);
    }
  } else if (openingBalance) {
    // Older (pre-v7) single-account backup — no per-account map available.
    await saveOpeningBalance(openingBalance);
  }

  await renderBalance();
  if (typeof renderAccountBalances === 'function') await renderAccountBalances();
  buildTagFilters(); buildMonthFilter(); renderTable(); updateTxBadge();
}

// ── Wipe ──────────────────────────────────────────────
async function clearAllData() {
  // Snapshot everything right now, before any confirmation UI even shows.
  // This is the actual safety net: whatever happens next — a mis-tap, a
  // cancelled dialog that still somehow goes through, or a genuine wipe —
  // there's always a "moment before this wipe was attempted" backup sitting
  // in a separate database untouched by the wipe itself.
  if (typeof saveAutoBackupSnapshot === 'function') {
    await saveAutoBackupSnapshot('Before Wipe Attempt').catch(() => {});
  }

  // showConfirm() only ever calls onOk when the user taps the confirm
  // button — tapping Cancel (or the backdrop) just closes the dialog and
  // calls nothing. Wait for that explicit confirmation instead of
  // resolving either way, so Cancel genuinely aborts the wipe.
  const caBtn = document.getElementById('confirmDialogCancel');
  const confirmed = await new Promise(resolve => {
    let settled = false;
    const onCancel = () => { if (!settled) { settled = true; resolve(false); } if (caBtn) caBtn.removeEventListener('click', onCancel); };
    showConfirm({
      title: 'Wipe All Data',
      msg: 'This permanently deletes ALL transactions, budgets, goals, and your PIN. This cannot be undone.',
      icon: '💀', okLabel: 'Wipe Everything', okClass: 'btn-danger',
      onOk: () => { settled = true; if (caBtn) caBtn.removeEventListener('click', onCancel); resolve(true); }
    });
    if (caBtn) caBtn.addEventListener('click', onCancel);
  });
  if (!confirmed) return;

  // Second, deliberately-friction-y layer: a full wipe is irreversible, so
  // a single tap-to-confirm isn't enough — require typing an exact phrase.
  // This also means an accidental double-tap, or any future regression in
  // the tap-confirm flow above, still can't complete a wipe on its own.
  const typed = await showPromptDialog({
    title: 'Type to Confirm',
    icon: '⚠️',
    msg: 'This cannot be undone. Type DELETE (all caps) to permanently erase everything.',
    placeholder: 'Type DELETE',
    okLabel: 'Erase Everything',
  });
  if (!typed || typed.trim() !== 'DELETE') {
    if (typed) showToast('Didn\'t match "DELETE" exactly — nothing was erased', 'info');
    return;
  }

  await clearSilent();
  STATE.sessionEvents = [];
  const logEl = document.getElementById('sessionLog');
  if (logEl) logEl.innerHTML = '<div style="font-size:11px;color:var(--muted);padding:7px 0">No events yet</div>';
  lockApp();
  showToast('All data cleared', 'info');
  setTimeout(() => {
    if (typeof showWelcomeIfNew === 'function') showWelcomeIfNew();
    else showSetup('first');
  }, 800);
}

// ── Helpers ───────────────────────────────────────────
function _today() { return new Date().toISOString().slice(0,10); }
function _downloadBlob(content, filename, type) {
  const blob = new Blob([content], { type });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function closeQr() {}
