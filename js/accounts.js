// js/accounts.js — Unified account model
// All banks/wallets live in ONE data store. Every transaction has an `account` field.
// No more IDB prefix switching, no more page reloads to switch accounts.
'use strict';

const ACCOUNTS_KEY = 'fl_accounts_v2'; // localStorage key for account list

// ── Account list management ───────────────────────────
function getAccounts() {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  // Seed with defaults if nothing exists
  return _seedAccounts();
}

function _seedAccounts() {
  // Migrate old multi-bank setup if present
  const bankList  = JSON.parse(localStorage.getItem('fl_banks') || '[]');
  const defName   = localStorage.getItem('fl_default_bank_name') || 'Personal';
  const accounts  = [{ id: 'default', name: defName, icon: '🏦', color: '#f0c014', type: 'bank' }];
  bankList.forEach(b => accounts.push({
    id:    b.id,
    name:  b.name,
    icon:  b.icon || '🏦',
    color: '#60a5fa',
    type:  'bank',
  }));
  saveAccounts(accounts);
  return accounts;
}

function saveAccounts(list) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
}

function getAccountById(id) {
  return getAccounts().find(a => a.id === id) || { id: 'default', name: 'Personal', icon: '🏦' };
}

function getActiveAccountId() {
  return localStorage.getItem('fl_active_account') || 'all';
}
function setActiveAccountId(id) {
  localStorage.setItem('fl_active_account', id);
}

// Resolves an account reference down to one CONCRETE account id, consistently,
// everywhere in the app. Previously different files each had their own
// fallback for "the active account is 'all'" — some used the first real
// account, others used a hardcoded 'default' — and those two conventions
// could silently diverge (e.g. Opening Balance saved against one, the
// import wizard saved against the other). This is now the single source
// of truth every other file should call instead of re-implementing it.
function resolveAccountId(explicitId) {
  if (explicitId && explicitId !== 'all') return explicitId;
  const active = getActiveAccountId();
  if (active && active !== 'all') return active;
  const accounts = getAccounts();
  return accounts[0]?.id || 'default';
}
function setStartupAccount(id, name) {
  localStorage.setItem('fl_startup_account', id);
  _renderStartupBankPicker();
  showToast('Default view set to "' + name + '"', 'success');
}

function applyStartupAccount() {
  const startup = localStorage.getItem('fl_startup_account') || 'all';
  setActiveAccountId(startup);
}

// ── Account filter for data queries ──────────────────
function filterByAccount(data, accountId) {
  if (!accountId || accountId === 'all') return data;
  return data.filter(d => (d.account || 'default') === accountId);
}

// ── Drawer account list ───────────────────────────────
function renderAccountList() {
  const el = document.getElementById('drawerBankList');
  if (!el) return;
  const accounts = getAccounts();
  const active   = getActiveAccountId();

  const allRow = `
    <div class="drawer-bank-row ${active === 'all' ? 'active-bank' : ''}"
         onclick="switchAccount('all')">
      <span class="drawer-bank-icon">🌐</span>
      <span style="flex:1">All Accounts${active === 'all' ? ' ●' : ''}</span>
    </div>`;

  const rows = accounts.map(a => `
    <div class="drawer-bank-row ${a.id === active ? 'active-bank' : ''}"
         onclick="switchAccount('${a.id}')">
      <span class="drawer-bank-icon">${escHtml(a.icon || '🏦')}</span>
      <span style="flex:1">${escHtml(a.name)}${a.id === active ? ' ●' : ''}</span>
      <button onclick="event.stopPropagation();openEditAccountModal('${a.id}')"
              style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:13px;padding:4px">
        <i class="bi bi-pencil"></i>
      </button>
      <button onclick="event.stopPropagation();deleteAccount('${a.id}')"
              style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:13px;padding:4px">
        <i class="bi bi-trash"></i>
      </button>
    </div>`).join('');

  el.innerHTML = allRow + rows;
}

// ── Switch active account (no reload!) ───────────────
async function switchAccount(id) {
  setActiveAccountId(id);
  closeProfileDrawer();
  const name = id === 'all' ? 'All Accounts' : (getAccountById(id)?.name || id);
  const bankEl = document.getElementById('drawerBankName');
  if (bankEl) bankEl.textContent = name;
  const headerBank = document.getElementById('headerBankName');
  if (headerBank) headerBank.textContent = name;

  // Update form account picker
  _renderAccountPicker();

  // Re-render: balance first (fast, shows data immediately), then transactions
  await renderBalance();
  if (typeof renderNetWorth === 'function') renderNetWorth();
  if (typeof renderCreditCards === 'function') renderCreditCards();
  buildTagFilters(); buildMonthFilter(); renderTable(); updateTxBadge();

  // Update stats only if that tab is currently visible (avoid unnecessary work)
  const statsTab  = document.getElementById('statsTab');
  if (statsTab && statsTab.classList.contains('active')) renderStats();

  showToast('Viewing: ' + name, 'info');
}

// ── Add account ───────────────────────────────────────
async function addAccount() {
  const nameEl = document.getElementById('newBankName');
  const iconEl = document.getElementById('newBankIcon');
  const name   = nameEl?.value?.trim();
  const icon   = iconEl?.value?.trim() || '🏦';
  if (!name) { showToast('Enter an account name', 'error'); return; }
  const accounts = getAccounts();
  const id       = 'acc_' + Date.now();
  accounts.push({ id, name, icon, color: '#60a5fa', type: 'bank' });
  saveAccounts(accounts);
  if (nameEl) nameEl.value = '';
  if (iconEl) iconEl.value = '';
  const f = document.getElementById('drawerAddBankForm');
  if (f) f.classList.add('hidden-custom-box');
  // Refresh ALL views that show the account list
  renderAccountList();
  _renderAccountPicker();
  _renderStartupBankPicker();
  await renderAccountBalances(); // ← this updates the strip under Pots
  if (typeof renderBalanceMirror === 'function') renderBalanceMirror(); // keep mobile Balance tab in sync
  showToast('Account "' + name + '" added ✓', 'success');
  // Prompt for this new account's opening balance every time — a fresh
  // account never has one, so there's no "already asked" check to skip.
  if (typeof promptOpeningBalanceForAccount === 'function') {
    setTimeout(() => promptOpeningBalanceForAccount(id), 700);
  }
}

// ── Edit account ──────────────────────────────────────
let _editAccountId = null;

function openEditAccountModal(id) {
  _editAccountId = id;
  const acc   = getAccountById(id);
  const input = document.getElementById('editBankInput');
  if (input) input.value = acc?.name || '';
  document.getElementById('editBankModal').classList.add('show');
  setTimeout(() => { const i = document.getElementById('editBankInput'); if (i) { i.focus(); i.select(); }}, 100);
}

// Alias so existing HTML onclick="openEditBankModal" still works
function openEditBankModal(id) { openEditAccountModal(id); }

function confirmEditBank() {
  const input   = document.getElementById('editBankInput');
  const newName = input?.value?.trim();
  if (!newName) { showToast('Enter a name', 'error'); return; }
  document.getElementById('editBankModal').classList.remove('show');
  const accounts = getAccounts();
  const idx      = accounts.findIndex(a => a.id === _editAccountId);
  if (idx >= 0) { accounts[idx].name = newName; saveAccounts(accounts); }
  renderAccountList();
  _renderAccountPicker();
  showToast('Renamed to "' + newName + '"', 'success');
}

// ── Delete account ────────────────────────────────────
async function deleteAccount(id) {
  const acc = getAccountById(id);
  showConfirm({
    title: 'Delete Account',
    msg: `"${acc?.name || id}" will be deleted. All its transactions will be moved to the first account.`,
    icon: '🗑️', okLabel: 'Delete', okClass: 'btn-danger',
    onOk: async () => {
      const accounts   = getAccounts().filter(a => a.id !== id);
      const fallbackId = accounts[0]?.id || 'default';
      saveAccounts(accounts);
      const data = await getAllData();
      let changed = false;
      data.forEach(d => {
        if ((d.account || 'default') === id) { d.account = fallbackId; changed = true; }
      });
      if (changed) await saveData(data);
      if (getActiveAccountId() === id) setActiveAccountId('all');
      // Clean up this account's own per-account data (opening balance, net worth)
      // rather than leaving orphaned encrypted entries behind
      await IDB.del('fl_opening_balance_' + id);
      await IDB.del('fl_networth_' + id);
      await IDB.del('fl_nw_snapshots_' + id);
      await IDB.del('fl_credit_cards_' + id);
      renderAccountList();
      _renderAccountPicker();
      if (typeof _renderStartupBankPicker === 'function') _renderStartupBankPicker();
      await renderAccountBalances();
      await renderBalance();
      if (typeof renderNetWorth === 'function') renderNetWorth();
  if (typeof renderCreditCards === 'function') renderCreditCards();
      renderTable();
      showToast('Account deleted — transactions moved to "' + (getAccountById(fallbackId)?.name || fallbackId) + '"', 'success');
    }
  });
}

// ── Account picker for the Add Transaction form ───────
function _renderAccountPicker() {
  const el = document.getElementById('txAccountPicker');
  if (!el) return;
  const accounts = getAccounts();
  const selected = resolveAccountId();

  el.innerHTML = accounts.map(a => `
    <span class="filter-pill ${a.id === selected ? 'active' : ''}"
          data-val="${a.id}"
          onclick="selectTxAccount(this,'${a.id}')">
      ${escHtml(a.icon || '🏦')} ${escHtml(a.name)}
    </span>`).join('');
}

function selectTxAccount(el, id) {
  document.querySelectorAll('#txAccountPicker .filter-pill').forEach(p => p.classList.remove('active'));
  el.classList.add('active');
}

function getSelectedTxAccount() {
  const active = document.querySelector('#txAccountPicker .filter-pill.active');
  return active?.dataset?.val || 'default';
}

// ── Balance per account (always uses ALL data) ────────
async function renderAccountBalances() {
  const allDataRaw = await getAllData();
  // Exclude archived transactions — already folded into the opening
  // balance at month-end, so counting them again would double it.
  const allData  = allDataRaw.filter(d => !d.archived);
  const accounts = getAccounts();
  const el       = document.getElementById('accountBalanceList');
  if (!el) return;

  // Load opening balance per account from per-account IDB keys
  const obMap = {};
  for (const a of accounts) {
    const raw = await IDB.get('fl_opening_balance_' + a.id);
    if (raw) {
      try {
        const dec = STATE.cryptoKey ? JSON.parse(await CR.decrypt(raw.iv, raw.ct, STATE.cryptoKey)) : null;
        if (dec) { obMap[a.id] = Number(dec.online ?? dec.amount ?? 0) + Number(dec.cash ?? 0); }
      } catch {}
    }
    // Legacy fallback for default account
    if (!obMap[a.id] && a.id === 'default') {
      const legRaw = await IDB.get('fl_opening_balance_default') || await IDB.get('fl_opening_balance');
      if (legRaw) {
        try {
          const dec = STATE.cryptoKey ? JSON.parse(await CR.decrypt(legRaw.iv, legRaw.ct, STATE.cryptoKey)) : null;
          if (dec) obMap[a.id] = Number(dec.online ?? dec.amount ?? 0) + Number(dec.cash ?? 0);
        } catch {}
      }
    }
  }

  const totals = {};
  accounts.forEach(a => { totals[a.id] = { credit: 0, debit: 0, reimb: 0 }; });

  allData.forEach(d => {
    const aid = d.account || 'default';
    if (!totals[aid]) totals[aid] = { credit: 0, debit: 0, reimb: 0 };
    const a = Number(d.amount);

    if (d.isTransfer) {
      // Transfers move money in/out of this account's balance.
      // Same-account online↔cash transfers have one credit + one debit
      // leg both tagged to this account, so they cancel out (net 0).
      // Inter-account transfers tag each leg to a different account,
      // so each account's balance correctly reflects the in/out flow.
      if (d.type === 'credit') totals[aid].credit += a;
      else                     totals[aid].debit  += a;
      return;
    }

    if (d.type === 'credit') totals[aid].credit += a;
    else {
      if (d.creditCardId) {
        // Credit card purchase — borrowed money, not a real debit against
        // this account yet. Must mirror the same exclusion renderBalance()
        // uses for the Online/Cash pots, or the purchase gets counted here
        // AND again when the bill is actually paid — silently doubling
        // the hit to this account's balance.
        return;
      }
      totals[aid].debit += a;
      if (d.isGroup && d.reimbursedTotal) totals[aid].reimb += Number(d.reimbursedTotal);
    }
  });

  const active = getActiveAccountId();
  el.innerHTML = accounts.map(a => {
    const t   = totals[a.id] || { credit: 0, debit: 0, reimb: 0 };
    const net = (obMap[a.id] || 0) + t.credit - t.debit + (t.reimb || 0);
    const isActive = active === a.id;
    return `
      <div class="acct-row">
        <div class="acct-main ${isActive ? 'acct-active' : ''}" onclick="switchAccount('${a.id}')">
          <div class="acct-info">
            <span class="acct-icon">${a.icon || '🏦'}</span>
            <span class="acct-name ${isActive ? 'acct-name-active' : ''}">${escHtml(a.name)}</span>
          </div>
          <span class="acct-amt-val acct-amt ${net >= 0 ? 'acct-pos' : 'acct-neg'}">${fmt(net)}</span>
        </div>
        <button class="acct-side-btn" onclick="openEditAccountModal('${a.id}')" title="Rename">
          <i class="bi bi-pencil"></i>
        </button>
        <button class="acct-side-btn" onclick="deleteAccount('${a.id}')" title="Delete account">
          <i class="bi bi-trash"></i>
        </button>
      </div>`;
  }).join('');

  // Apply current hide state to newly rendered amounts
  if (typeof _amountsHidden !== 'undefined' && _amountsHidden) {
    _hideAccountAmounts(true);
  }
}
function _hideAccountAmounts(hide) {
  document.querySelectorAll('.acct-amt-val').forEach(el => {
    if (hide) {
      if (!el.dataset.real) el.dataset.real = el.textContent;
      el.textContent = '••••';
    } else {
      if (el.dataset.real) el.textContent = el.dataset.real;
    }
  });
}

async function migrateMultiBankData() {
  const migrated = localStorage.getItem('fl_accounts_migrated_v2');
  if (migrated) return;

  const bankList = JSON.parse(localStorage.getItem('fl_banks') || '[]');
  if (!bankList.length) { localStorage.setItem('fl_accounts_migrated_v2', '1'); return; }

  // For each old bank, read its prefixed data and merge into unified store
  const mainData = await getData(); // current (default) bank data
  let merged = [...mainData];

  for (const bank of bankList) {
    const prefix  = 'bank_' + bank.id + '_';
    const rawData = await IDB.get(prefix + 'fl_data');
    if (!rawData) continue;
    // Decrypt with current key
    try {
      const bankData = await (async () => {
        if (!STATE.cryptoKey) return [];
        const { iv, ct } = rawData;
        const json = await CR.decrypt(iv, ct, STATE.cryptoKey);
        return JSON.parse(json);
      })();
      // Tag each entry with this bank's account id
      bankData.forEach(d => { if (!d.account) d.account = bank.id; });
      merged = merged.concat(bankData);
    } catch (e) {
      console.warn('Migration: could not read bank', bank.name, e);
    }
  }

  // Tag untagged entries as default account
  merged.forEach(d => { if (!d.account) d.account = 'default'; });
  // Deduplicate by id
  const seen = new Set();
  const deduped = merged.filter(d => { if (seen.has(d.id)) return false; seen.add(d.id); return true; });

  await saveData(deduped);
  localStorage.setItem('fl_accounts_migrated_v2', '1');
  console.log('FinTracky: migrated', deduped.length, 'entries from multi-bank to unified model');
}
