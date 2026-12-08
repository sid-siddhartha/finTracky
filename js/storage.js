// js/storage.js — Encrypted data storage via IndexedDB
// All financial data goes through IndexedDB (persists through cookie clears).
// PIN metadata stays in localStorage (small, non-sensitive, needed before IDB opens).
'use strict';

// ── helpers ──────────────────────────────────────────
async function _enc(data) {
  if (!STATE.cryptoKey) return null;
  return CR.encrypt(JSON.stringify(data), STATE.cryptoKey);
}
async function _dec(raw, fallback) {
  try {
    if (!raw || !STATE.cryptoKey) return fallback;
    const { iv, ct } = raw;
    return JSON.parse(await CR.decrypt(iv, ct, STATE.cryptoKey));
  } catch { return fallback; }
}

// ── Transactions ──────────────────────────────────────
async function getData() {
  const raw  = await IDB.get('fl_data');
  const all  = await _dec(raw, []);
  // Filter by active account (or return all if 'all' is selected)
  const acct = typeof getActiveAccountId === 'function' ? getActiveAccountId() : 'all';
  return acct === 'all' ? all : all.filter(d => (d.account || 'default') === acct);
}
async function getAllData() {
  const raw = await IDB.get('fl_data');
  return _dec(raw, []);
}
async function saveData(d) {
  const enc = await _enc(d); if (!enc) return;
  await IDB.set('fl_data', enc);
}

// ── Budgets ───────────────────────────────────────────
async function getBudgets() {
  const raw = await IDB.get('fl_budgets');
  return _dec(raw, {});
}
async function saveBudgets(b) {
  const enc = await _enc(b); if (!enc) return;
  await IDB.set('fl_budgets', enc);
  if (typeof updatePlanChips === 'function') updatePlanChips();
}

// ── Budget rollover settings (per category, {cat: true}) ─
async function getBudgetSettings() {
  const raw = await IDB.get('fl_budget_settings');
  return _dec(raw, {});
}
async function saveBudgetSettings(s) {
  const enc = await _enc(s); if (!enc) return;
  await IDB.set('fl_budget_settings', enc);
}

// ── Credit cards (per-account) ─────────────────────────
// Credit card spending is borrowed money — it shouldn't reduce Online/Cash
// until the bill is actually paid. Each card just tracks a name and the
// day of the month its bill is due, so reminders can fire.
// Cards belong to a specific bank/account (an SBI card shouldn't show up
// while viewing an ICICI account), so — like Opening Balance — they're
// stored under a per-account key instead of one shared global list.
async function getCreditCards(explicitAcctId) {
  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId(explicitAcctId) : (explicitAcctId || 'default');
  const key    = 'fl_credit_cards_' + acctId;
  let raw = await IDB.get(key);
  if (!raw && acctId === 'default') {
    // Migrate from the old unscoped global key (pre-account-scoping versions)
    raw = await IDB.get('fl_credit_cards');
    if (raw) await IDB.set(key, raw);
  }
  return _dec(raw, []);
}
async function saveCreditCards(cards, explicitAcctId) {
  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId(explicitAcctId) : (explicitAcctId || 'default');
  const key    = 'fl_credit_cards_' + acctId;
  const enc = await _enc(cards); if (!enc) return;
  await IDB.set(key, enc);
}
// All cards across every account — used where we need to look a card up
// by id without knowing which account it belongs to (e.g. rendering a
// past transaction's card name).
async function getAllCreditCardsAcrossAccounts() {
  if (typeof getAccounts !== 'function') return getCreditCards();
  const out = [];
  for (const a of getAccounts()) {
    const cards = await getCreditCards(a.id);
    cards.forEach(c => out.push({ ...c, account: a.id }));
  }
  return out;
}

// ── Goals ─────────────────────────────────────────────
async function getGoals() {
  const raw = await IDB.get('fl_goals');
  return _dec(raw, []);
}
async function saveGoals(g) {
  const enc = await _enc(g); if (!enc) return;
  await IDB.set('fl_goals', enc);
  if (typeof updatePlanChips === 'function') updatePlanChips();
}

// ── Opening Balance ───────────────────────────────────
// Helper: read OB for a specific account ID (used by renderBalance for All Accounts view)
async function _readObForAccount(acctId) {
  const key = 'fl_opening_balance_' + acctId;
  let raw = await IDB.get(key);
  if (!raw && acctId === 'default') raw = await IDB.get('fl_opening_balance_default') || await IDB.get('fl_opening_balance');
  return _dec(raw, null);
}
// Combined OB for the current view — sums all accounts when 'all' is active
async function getCombinedOpeningBalance() {
  const acctId = typeof getActiveAccountId === 'function' ? getActiveAccountId() : 'all';
  if (acctId === 'all' && typeof getAccounts === 'function') {
    let online = 0, cash = 0;
    for (const a of getAccounts()) {
      const ob = await _readObForAccount(a.id);
      if (ob) { online += Number(ob.online ?? ob.amount ?? 0); cash += Number(ob.cash ?? 0); }
    }
    return { online, cash };
  }
  const ob = await getOpeningBalance();
  return {
    online: ob ? Number(ob.online !== undefined ? ob.online : (ob.amount || 0)) : 0,
    cash:   ob ? Number(ob.cash   !== undefined ? ob.cash   : 0) : 0,
  };
}

async function getOpeningBalance(explicitAcctId) {
  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId(explicitAcctId) : (explicitAcctId || 'default');
  const key    = 'fl_opening_balance_' + acctId;
  let raw = await IDB.get(key);
  if (!raw && acctId === 'default') {
    // Migrate from legacy key
    raw = await IDB.get('fl_opening_balance');
    if (raw) await IDB.set(key, raw);
  }
  return _dec(raw, null);
}
async function saveOpeningBalance(ob, explicitAcctId) {
  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId(explicitAcctId) : (explicitAcctId || 'default');
  const key    = 'fl_opening_balance_' + acctId;
  if (ob === null) { await IDB.del(key); return; }
  const enc = await _enc(ob); if (!enc) return;
  await IDB.set(key, enc);
}

// ── Receipt photos (per-entry, encrypted dataURL) ─────
// Stored as a separate IDB record per entry so the main data blob doesn't
// balloon in size / re-encrypt time as photos are added.
async function getReceipt(entryId) {
  const raw = await IDB.get('fl_receipt_' + entryId);
  return _dec(raw, null); // returns dataURL string or null
}
async function saveReceipt(entryId, dataUrl) {
  const enc = await _enc(dataUrl); if (!enc) return;
  await IDB.set('fl_receipt_' + entryId, enc);
}
async function deleteReceipt(entryId) {
  await IDB.del('fl_receipt_' + entryId);
}

// ── User Profile (name) — stored globally, not per-bank ──
async function getUserProfile() {
  // Try global (unprefixed) key first — persists across bank switches
  const raw = await IDB.getGlobal('fl_profile');
  if (raw) return _dec(raw, { name: '' });
  // Fallback: prefixed key (migration from older versions)
  const rawOld = await IDB.get('fl_profile');
  return _dec(rawOld, { name: '' });
}
async function saveUserProfile(profile) {
  const enc = await _enc(profile); if (!enc) return;
  await IDB.setGlobal('fl_profile', enc);
  await IDB.set('fl_profile', enc); // also write prefixed for compat
}

// ── Wipe everything ───────────────────────────────────
async function clearSilent() {
  await (IDB.clearPrefixed ? IDB.clearPrefixed() : IDB.clearAll());
  // Clear all app data from localStorage including accounts
  ['fl_pin_salt','fl_currency','fl_display_sym','fl_display_code',
   'fl_theme','fl_amounts_hidden','fl_base_currency','fl_display_currency',
   'fl_accounts_v2','fl_active_account','fl_startup_account',
   'fl_accounts_migrated_v2','fl_ob_prompted',
   'fl_banks','fl_active_bank','fl_default_bank_name',
   'fl_me_snooze','fl_me_archived',
   'fl_pin_cooling','fl_nopin','fl_nopin_key',
   'fl_bio_cred_id','fl_bio_vault','fl_bio_enabled',
   'fl_notif_enabled',
  ].forEach(k => localStorage.removeItem(k));
  // Clear any per-bank ob-prompted keys
  Object.keys(localStorage).filter(k => k.startsWith('fl_ob_prompted_') || k.startsWith('fl_me_')).forEach(k => localStorage.removeItem(k));
  STATE.cryptoKey = null;
}

// ── Migrate old localStorage data to IDB on first run ─
async function migrateFromLocalStorage() {
  // If IDB already has data, skip migration
  const existing = await IDB.get('fl_data');
  if (existing) return;
  // Check if there's old localStorage data
  const old = localStorage.getItem('fl_data');
  if (!old) return;
  try {
    // Copy raw encrypted blobs directly to IDB (same key format)
    const keys = ['fl_data','fl_budgets','fl_goals','fl_opening_balance'];
    for (const k of keys) {
      const v = localStorage.getItem(k);
      if (v) {
        const parsed = JSON.parse(v);
        await IDB.set(k, parsed);
      }
    }
    console.log('FinLedger: migrated data from localStorage to IndexedDB');
  } catch(e) { console.warn('Migration partial:', e); }
}
