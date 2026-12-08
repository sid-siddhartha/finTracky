// js/banks.js — Legacy shim + profile drawer (delegates to accounts.js)
'use strict';

// ── Legacy compat shims ───────────────────────────────
function getBankList()       { return getAccounts().filter(a => a.id !== 'default'); }
function getActiveBankId()   { return getActiveAccountId(); }
function getDefaultBankName(){ return getAccounts().find(a => a.id === 'default')?.name || 'Personal'; }
function initBankPrefix()    {} // no-op in unified model
function setActiveBank()     {} // no-op in unified model

function escHtml(s) {
  return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Profile Drawer ────────────────────────────────────
function openProfileDrawer() {
  getUserProfile().then(profile => {
    const el = document.getElementById('drawerUserName');
    if (el) el.textContent = profile?.name || 'FinTracky User';
  });

  const active = getActiveAccountId();
  const name   = active === 'all' ? 'All Accounts' : (getAccountById(active)?.name || 'All Accounts');
  const bankEl = document.getElementById('drawerBankName');
  if (bankEl) bankEl.textContent = name;

  const themeEl = document.getElementById('drawerThemeLabel');
  if (themeEl) themeEl.textContent = document.documentElement.getAttribute('data-theme') === 'dark' ? 'Dark' : 'Light';

  _updateDrawerAppSection();
  _updateDrawerSwStatus();
  _renderStartupBankPicker();
  if (typeof renderDrawerCreditCards === 'function') renderDrawerCreditCards();
  document.getElementById('profileOverlay').classList.add('show');
  document.body.style.overflow = 'hidden';
}

function closeProfileDrawer() {
  document.getElementById('profileOverlay').classList.remove('show');
  document.body.style.overflow = '';
  const f = document.getElementById('drawerAddBankForm');
  if (f) f.classList.add('hidden-custom-box');
}

function _updateDrawerAppSection() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  const instBtn    = document.getElementById('drawerInstallBtn');
  const instNote   = document.getElementById('drawerInstalledNote');
  const instManual = document.getElementById('drawerInstallManual');
  const show = (el, v) => { if (el) el.style.display = v ? 'flex' : 'none'; };
  if (isStandalone) { show(instBtn, false); show(instNote, true);  show(instManual, false); }
  else if (typeof _pwaPrompt !== 'undefined' && _pwaPrompt)
                    { show(instBtn, true);  show(instNote, false); show(instManual, false); }
  else              { show(instBtn, false); show(instNote, false); show(instManual, true);  }
}

// Shows which service worker is actually controlling this page right now
// (vs just what's been deployed) — the single biggest source of "the fix
// isn't working" confusion has been a stale SW quietly still serving old
// code. This makes that state visible instead of invisible.
function _updateDrawerSwStatus() {
  const el = document.getElementById('drawerSwStatus');
  if (!el) return;
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) {
    el.textContent = 'no service worker active';
    return;
  }
  const onMsg = (e) => {
    if (e.data?.type === 'VERSION') {
      el.textContent = 'running ' + e.data.version;
      navigator.serviceWorker.removeEventListener('message', onMsg);
    }
  };
  navigator.serviceWorker.addEventListener('message', onMsg);
  navigator.serviceWorker.controller.postMessage('GET_VERSION');
  setTimeout(() => { if (el.textContent === 'checking…') el.textContent = 'unknown'; }, 1500);
}

function _renderStartupBankPicker() {
  const el = document.getElementById('drawerStartupBankRow');
  if (!el) return;
  const accounts = getAccounts();
  const current  = localStorage.getItem('fl_startup_account') || 'all';

  const allBanks = [{ id: 'all', name: 'All Accounts', icon: '🌐' }, ...accounts];
  const curName  = allBanks.find(b => b.id === current)?.name || 'All Accounts';

  el.innerHTML = `
    <div style="font-size:11px;color:var(--muted);margin-bottom:6px">
      Which account to open on app start
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px">
      ${allBanks.map(b => `
        <button onclick="setStartupAccount('${b.id}','${escHtml(b.name)}')"
          style="font-size:11px;padding:5px 12px;border-radius:999px;
                 border:1px solid ${b.id===current?'var(--accent)':'var(--border)'};
                 background:${b.id===current?'rgba(240,192,20,.12)':'var(--surface2)'};
                 color:${b.id===current?'var(--accent)':'var(--muted)'};
                 cursor:pointer;font-weight:${b.id===current?700:400}">
          ${b.id===current?'⭐ ':''}${b.icon} ${escHtml(b.name)}
        </button>`).join('')}
    </div>`;
}

// Aliases so old HTML still works
function renderDrawerBankList() { renderAccountList(); }
function openAddBankInDrawer() {
  const f = document.getElementById('drawerAddBankForm');
  if (f) {
    const hidden = f.classList.contains('hidden-custom-box');
    f.classList.toggle('hidden-custom-box', !hidden);
    if (!hidden) return;
    setTimeout(() => document.getElementById('newBankName')?.focus(), 50);
  }
}

// addBank now calls addAccount
async function addBank() { return addAccount(); }
function deleteBank(id)  { return deleteAccount(id); }

// ── Switch bank (no reload — just filter) ────────────
async function switchBank(id) { return switchAccount(id); }
