// js/openingbalance.js — Opening Balance (online pot + cash pot), per-account
'use strict';

// When set, the OB modal targets this specific account instead of whatever
// is currently active — used when prompting for a newly-added account's
// opening balance without disrupting the user's current view.
let _obTargetAcctId = null;

async function openObModal(explicitAcctId) {
  _obTargetAcctId = explicitAcctId || null;
  const ob = await getOpeningBalance(_obTargetAcctId);

  // Show which account this is for
  const acctId   = _obTargetAcctId || (typeof getActiveAccountId === 'function' ? getActiveAccountId() : 'default');
  const acctName = (typeof getAccountById === 'function' && acctId !== 'all')
    ? (getAccountById(acctId)?.name || 'this account')
    : 'Default Account';
  const titleEl = document.getElementById('obModalTitle');
  if (titleEl) titleEl.textContent = `Opening Balance — ${acctName}`;

  let existingOnline = 0, existingCash = 0,
      existingDate   = new Date().toISOString().slice(0,10), existingNote = '';
  if (ob) {
    existingOnline = ob.online !== undefined ? ob.online : (ob.amount || 0);
    existingCash   = ob.cash   !== undefined ? ob.cash   : 0;
    existingDate   = ob.date   || existingDate;
    existingNote   = ob.note   || '';
  }

  document.getElementById('obOnline').value = existingOnline || '';
  document.getElementById('obCash').value   = existingCash   || '';
  document.getElementById('obDate').value   = existingDate;
  document.getElementById('obNote').value   = existingNote;
  document.getElementById('obModal').classList.add('show');
  setTimeout(() => document.getElementById('obOnline').focus(), 100);
}

function closeObModal() {
  document.getElementById('obModal').classList.remove('show');
  _obTargetAcctId = null;
}

async function saveOpeningBalanceEntry() {
  const onlineRaw = document.getElementById('obOnline').value.trim();
  const cashRaw   = document.getElementById('obCash').value.trim();
  const date      = document.getElementById('obDate').value;
  const note      = document.getElementById('obNote').value.trim();

  if (onlineRaw === '' && cashRaw === '') {
    showToast('Enter at least one amount (online or cash)', 'error'); return;
  }
  const online = onlineRaw !== '' ? Number(onlineRaw) : 0;
  const cash   = cashRaw   !== '' ? Number(cashRaw)   : 0;
  if (isNaN(online) || isNaN(cash)) { showToast('Amounts must be numbers', 'error'); return; }
  if (!date) { showToast('Select a date', 'error'); return; }

  const targetAcctId = _obTargetAcctId; // capture before closeObModal() clears it
  await saveOpeningBalance({ online, cash, date, note, setAt: new Date().toISOString() }, targetAcctId);
  closeObModal();

  const acctId   = targetAcctId || (typeof getActiveAccountId === 'function' ? getActiveAccountId() : 'default');
  const acctName = (typeof getAccountById === 'function' && acctId !== 'all')
    ? (getAccountById(acctId)?.name || '') : '';

  // Only re-render the Balance tab if we just set the OB for the account
  // that's actually being viewed — otherwise leave the current view alone.
  const activeAcctId = typeof getActiveAccountId === 'function' ? getActiveAccountId() : 'default';
  if (!targetAcctId || targetAcctId === activeAcctId || activeAcctId === 'all') {
    await renderBalance();
  }
  if (typeof renderAccountBalances === 'function') await renderAccountBalances();

  showToast(`Opening balance saved${acctName ? ' for ' + acctName : ''} — Online: ${fmt(online)}, Cash: ${fmt(cash)}`, 'success');
  addLog(`Opening balance — Online: ${fmt(online)}, Cash: ${fmt(cash)}`, '🏦');
}

async function clearOpeningBalance() {
  showConfirm({
    title: 'Remove Opening Balance',
    msg: 'The opening balance for this account will be cleared.',
    icon: '⚠️', okLabel: 'Remove', okClass: 'btn-danger',
    onOk: async () => {
      await saveOpeningBalance(null);
      await renderBalance();
      showToast('Opening balance cleared', 'info');
      addLog('Opening balance cleared', '🏦');
    }
  });
}

// ── Opening balance prompt — shown on first login AND every time a new
// account is added, targeting whichever account needs it. ─────────────
let _obPromptTargetAcctId = null;

function promptOpeningBalanceForAccount(acctId) {
  _obPromptTargetAcctId = acctId;
  const acctName = typeof getAccountById === 'function' ? (getAccountById(acctId)?.name || 'this account') : 'this account';
  const titleEl = document.getElementById('obPromptTitle');
  const textEl  = document.getElementById('obPromptText');
  if (titleEl) titleEl.textContent = `Set up “${acctName}”`;
  if (textEl) textEl.innerHTML = `Set the <b>opening balance</b> for <b>${escHtml(acctName)}</b> — how much money you currently have online (bank/UPI) and as cash. This lets FinTracky show you exactly how much you have left in each pot as you spend.`;
  const modal = document.getElementById('obPromptModal');
  if (modal) modal.classList.add('show');
}

function closeObPrompt() {
  document.getElementById('obPromptModal').classList.remove('show');
  const acctId = _obPromptTargetAcctId || (typeof getActiveAccountId === 'function' ? getActiveAccountId() : 'default');
  localStorage.setItem('fl_ob_prompted_' + acctId, '1');
  // Legacy key for compat with older checks
  localStorage.setItem('fl_ob_prompted', '1');
  _obPromptTargetAcctId = null;
}

function obPromptSetNow() {
  const acctId = _obPromptTargetAcctId;
  closeObPrompt();
  openObModal(acctId);
}
