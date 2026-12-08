// js/balance.js — Balance bar, pot tracking (online vs cash), due alerts
'use strict';

// Determine which pot a transaction hits based on payment mode
function isCashPayment(paymentStr) {
  if (!paymentStr) return false;
  return paymentStr.toLowerCase().startsWith('cash');
}

async function renderBalance() {
  const allDataRaw = await getAllData();
  // Archived transactions have already had their net effect folded into
  // the opening balance during month-end carry-forward — counting them
  // again here would double the balance. Exclude them from all pot math.
  const allData  = allDataRaw.filter(d => !d.archived);
  const activeId = typeof getActiveAccountId === 'function' ? getActiveAccountId() : 'all';
  const data     = activeId === 'all' ? allData : allData.filter(d => (d.account||'default') === activeId);

  let obOnline = 0, obCash = 0;
  if (activeId === 'all') {
    // Sum opening balances across all accounts
    const accounts = typeof getAccounts === 'function' ? getAccounts() : [];
    for (const a of accounts) {
      const ob = await _readObForAccount(a.id);
      if (ob) {
        obOnline += Number(ob.online ?? ob.amount ?? 0);
        obCash   += Number(ob.cash   ?? 0);
      }
    }
  } else {
    // Single account OB — getOpeningBalance() reads correct keyed value
    const ob = await getOpeningBalance();
    obOnline = ob ? Number(ob.online !== undefined ? ob.online : (ob.amount || 0)) : 0;
    obCash   = ob ? Number(ob.cash   !== undefined ? ob.cash   : 0) : 0;
  }

  let onlineIncome  = 0, onlineExpense  = 0;
  let cashIncome    = 0, cashExpense    = 0;
  let onlineTransferNet = 0, cashTransferNet = 0; // transfers: credit - debit per pot
  let onlineReimb   = 0, cashReimb      = 0;
  const days = new Set();

  data.forEach(d => {
    const a    = Number(d.amount);
    const cash = isCashPayment(d.payment);

    if (d.isTransfer && !d.isInterAccountTransfer) {
      // Self transfer (Online ↔ Cash within the SAME account) — money just
      // moves between pots, so it's excluded from income/expense totals.
      if (d.type === 'credit') {
        if (cash) cashTransferNet   += a;
        else      onlineTransferNet += a;
      } else {
        if (cash) cashTransferNet   -= a;
        else      onlineTransferNet -= a;
      }
      return;
    }

    // Inter-account transfers (between two different accounts) DO count as
    // real income for the receiving account and real expense for the
    // sending account, in addition to updating the relevant pot.
    if (d.type === 'credit') {
      if (cash) cashIncome   += a;
      else      onlineIncome += a;
    } else {
      if (d.creditCardId) {
        // Credit card purchase — borrowed money. Doesn't reduce Online/Cash
        // until the bill is actually paid (see creditcards.js), so it's
        // excluded here entirely. Still counted as real spending in Stats
        // (a separate, independent calculation over the same data).
        return;
      }
      if (cash) cashExpense   += a;
      else      onlineExpense += a;
      days.add(d.date);
      if (d.isGroup && d.reimbursedTotal) {
        if (d.reimbursedByPot) {
          onlineReimb += Number(d.reimbursedByPot.online || 0);
          cashReimb   += Number(d.reimbursedByPot.cash   || 0);
        } else {
          // Older records saved before per-pot tracking existed — preserve
          // their original (Online-only) behavior rather than silently
          // shifting already-reconciled balances.
          onlineReimb += Number(d.reimbursedTotal);
        }
      }
    }
  });

  // Effective pots (opening + transactions + reimbursements + transfers)
  const onlineLeft = obOnline + onlineIncome - onlineExpense + onlineReimb + onlineTransferNet;
  const cashLeft   = obCash   + cashIncome   - cashExpense   + cashReimb   + cashTransferNet;
  const netLeft    = onlineLeft + cashLeft;

  const totalReimb    = onlineReimb + cashReimb;
  const totalExpense = onlineExpense + cashExpense - totalReimb;
  const totalIncome  = onlineIncome  + cashIncome;
  const avg = days.size > 0 ? totalExpense / days.size : 0;

  function setbal(id, value, color) {
    const el = document.getElementById(id);
    if (!el) return;
    const formatted = fmt(value);
    el.textContent = formatted;
    el.setAttribute('data-real', formatted);
    if (color) el.style.color = color;
  }

  setbal('balCredit', totalIncome,   null);
  setbal('balDebit',  totalExpense,  null);
  setbal('balReim',   totalReimb,    null);
  setbal('balAvg',    avg,           null);
  if (typeof updatePlanChips === 'function') updatePlanChips();
  setbal('balNet',    netLeft,       netLeft >= 0 ? 'var(--accent)' : 'var(--red)');

  const onlineEl = document.getElementById('balOnline');
  const cashEl   = document.getElementById('balCash');
  if (onlineEl) {
    onlineEl.setAttribute('data-real', fmt(onlineLeft));
    onlineEl.textContent = fmt(onlineLeft);
    onlineEl.style.color = onlineLeft >= 0 ? 'var(--blue)' : 'var(--red)';
  }
  if (cashEl) {
    cashEl.setAttribute('data-real', fmt(cashLeft));
    cashEl.textContent   = fmt(cashLeft);
    cashEl.style.color   = cashLeft   >= 0 ? 'var(--orange)' : 'var(--red)';
  }

  // Opening balance hint badge on Net card
  const obBadge = document.getElementById('obBadge');
  if (obBadge) {
    if (obOnline !== 0 || obCash !== 0) {
      obBadge.textContent = `Start: ${fmt(obOnline)} online + ${fmt(obCash)} cash`;
      obBadge.style.display = '';
      obBadge.style.color = 'var(--muted)';
    } else {
      obBadge.textContent = '⚙ Tap to set opening balance';
      obBadge.style.display = '';
      obBadge.style.color = 'var(--accent)';
    }
    // Clear stale hidden flag so reapplyHidden() below masks the fresh text
    obBadge.setAttribute('data-hidden', '0');
  }

  // Update per-account list
  if (typeof renderAccountBalances === 'function') await renderAccountBalances();
  // Re-apply hidden state after every render — runs LAST so it masks the
  // real values (incl. the opening balance badge above) set during this render
  if (typeof reapplyHidden === 'function') reapplyHidden();
  // Keep Balance tab in sync — must run AFTER renderAccountBalances() above
  // has actually finished writing to #accountBalanceList, or this mirrors
  // stale/empty content into #accountBalanceListB (the mobile Balance tab
  // list of banks would appear empty even though accounts exist).
  if (typeof renderBalanceMirror === 'function') renderBalanceMirror();
}

async function updateTxBadge() {
  const data  = await getData();
  const count = data.filter(d => !d.isTransfer).length;
  const badge    = document.getElementById('txBadge');
  const badgeNav = document.getElementById('txBadgeNav');
  [badge, badgeNav].forEach(b => {
    if (!b) return;
    if (count > 0) { b.textContent = count; b.style.display = ''; }
    else           { b.style.display = 'none'; }
  });
}

async function renderDueAlerts() {
  const data = await getAllData();
  const dom  = new Date().getDate();
  const due  = data.filter(d => {
    if (!d.recurring || !d.reminderDay || d.type !== 'debit') return false;
    const dd = Number(d.reminderDay);
    return Math.abs(dd - dom) <= 3 || (dom > 25 && dd <= 3);
  });

  // Credit card bills coming due — only shown when there's an actual
  // outstanding balance on the card.
  const ccDue = [];
  if (typeof getCreditCards === 'function' && typeof _calcCreditCardOutstanding === 'function') {
    const cards = await getCreditCards();
    const outstanding = _calcCreditCardOutstanding(data);
    cards.forEach(c => {
      const owed = Math.max(outstanding[c.id] || 0, 0);
      if (owed <= 0) return;
      const dd = Number(c.dueDay);
      if (Math.abs(dd - dom) <= 3 || (dom > 25 && dd <= 3)) ccDue.push({ card: c, owed });
    });
  }

  const html = (due.length || ccDue.length)
    ? `<div class="due-alert">
         <div class="due-title"><i class="bi bi-bell-fill"></i> Upcoming Bills</div>
         ${due.map(d =>
           `<div class="due-item">
              <span><i class="bi bi-repeat" style="color:var(--orange)"></i>
              ${d.merchant || d.category} —
              <b style="font-family:'DM Mono',monospace">${fmt(d.amount)}</b></span>
              <span class="due-badge">~${d.reminderDay}th</span>
            </div>`
         ).join('')}
         ${ccDue.map(({card, owed}) =>
           `<div class="due-item">
              <span><i class="bi bi-credit-card-2-front-fill" style="color:var(--blue)"></i>
              ${card.name} bill —
              <b style="font-family:'DM Mono',monospace">${fmt(owed)}</b></span>
              <span class="due-badge">~${card.dueDay}th</span>
            </div>`
         ).join('')}
       </div>`
    : '';

  const mobile   = document.getElementById('dueWrap');
  const sidebar  = document.getElementById('dueWrapSidebar');
  if (mobile)   mobile.innerHTML   = html;
  if (sidebar)  sidebar.innerHTML  = html;
}

// ── Self Transfer (Online ↔ Cash) ─────────────────────
let _transferDir = 'online-to-cash';
let _forceTransfer = false; // set true to bypass the insufficient-funds warning once

function setTransferDir(dir) {
  _transferDir = dir;
  document.getElementById('transferOnlineToCash').classList.toggle('active', dir === 'online-to-cash');
  document.getElementById('transferCashToOnline').classList.toggle('active', dir === 'cash-to-online');
  updateTransferPreview();
}

function updateTransferPreview() {
  const el  = document.getElementById('transferPreviewLine');
  if (!el) return;
  const amt = parseFloat(document.getElementById('transferAmount')?.value) || 0;
  if (amt <= 0) { el.innerHTML = 'Enter an amount to preview the effect'; el.style.color = 'var(--text2)'; return; }
  const isOnlineToCash = _transferDir === 'online-to-cash';
  const fromPot = isOnlineToCash ? 'Online' : 'Cash';
  const toPot   = isOnlineToCash ? 'Cash'   : 'Online';
  el.innerHTML =
    `<span style="color:var(--red)">−${fmt(amt)} ${fromPot}</span>` +
    `<i class="bi bi-arrow-right" style="margin:0 8px;color:var(--muted)"></i>` +
    `<span style="color:var(--green)">+${fmt(amt)} ${toPot}</span>`;
  el.style.color = '';
}

async function initTransferTab() {
  const dateEl = document.getElementById('transferDate');
  if (dateEl && !dateEl.value) dateEl.value = new Date().toISOString().slice(0, 10);
  _transferDir = 'online-to-cash';
  _forceTransfer = false;
  document.getElementById('transferOnlineToCash')?.classList.add('active');
  document.getElementById('transferCashToOnline')?.classList.remove('active');
  _populateTransferAccountDrops();
  updateTransferPreview();
  await renderTransferList();
}

function _populateTransferAccountDrops() {
  const accounts = typeof getAccounts === 'function' ? getAccounts() : [];
  const fromEl = document.getElementById('transferFromAccount');
  const toEl   = document.getElementById('transferToAccount');
  if (!fromEl || !toEl) return;
  const opts = accounts.map(a => `<option value="${a.id}">${escHtml(a.icon||'🏦')} ${escHtml(a.name)}</option>`).join('');
  fromEl.innerHTML = opts;
  toEl.innerHTML   = opts;
  // Default to second account for "to" if available
  if (accounts.length > 1) toEl.value = accounts[1].id;
  updateTransferUI();
}

function updateTransferUI() {
  const fromEl = document.getElementById('transferFromAccount');
  const toEl   = document.getElementById('transferToAccount');
  const potSec = document.getElementById('transferPotSection');
  if (!fromEl || !toEl || !potSec) return;
  const sameAccount = fromEl.value === toEl.value;
  potSec.style.display = sameAccount ? 'block' : 'none';
}

// Current balance of one pot (Online/Cash) for a specific account — used to
// warn before a transfer would push that pot negative.
async function _getPotBalance(accountId, potName) {
  const ob = await _readObForAccount(accountId);
  let bal = potName === 'Cash' ? Number(ob?.cash || 0) : Number(ob?.online !== undefined ? ob.online : (ob?.amount || 0));
  const allData = (await getAllData()).filter(d => !d.archived && (d.account || 'default') === accountId);
  allData.forEach(d => {
    const a    = Number(d.amount);
    const cash = isCashPayment(d.payment);
    const potMatches = (potName === 'Cash') === cash;
    if (!potMatches) return;
    if (d.isTransfer && !d.isInterAccountTransfer) {
      bal += d.type === 'credit' ? a : -a;
      return;
    }
    if (d.type === 'credit') bal += a;
    else {
      if (d.creditCardId) return; // credit card purchase — doesn't touch this pot until the bill is paid
      bal -= a;
      if (d.isGroup && d.reimbursedTotal) {
        if (d.reimbursedByPot) {
          bal += potName === 'Cash' ? Number(d.reimbursedByPot.cash || 0) : Number(d.reimbursedByPot.online || 0);
        } else {
          // Legacy record saved before per-pot tracking existed — preserve
          // its original (whichever pot the expense itself was paid from) behavior.
          bal += Number(d.reimbursedTotal);
        }
      }
    }
  });
  return bal;
}

// ── Reconcile Balance ─────────────────────────────────
// For when logging drifts from reality (a forgotten entry, a miscounted
// wallet, etc). Rather than the user hand-computing the difference and
// filing it under some made-up category like "Miscellaneous" (which then
// pollutes category stats/budgets with fake spending), this computes the
// exact drift per pot and logs it under one dedicated, clearly-labelled
// category instead.
const RECONCILE_CATEGORY = 'Balance Adjustment';

async function openReconcileModal() {
  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId() : 'default';
  const [online, cash] = await Promise.all([
    _getPotBalance(acctId, 'Online'),
    _getPotBalance(acctId, 'Cash'),
  ]);
  window._reconTracked = { online, cash };
  document.getElementById('reconOnline').value = online.toFixed(2);
  document.getElementById('reconCash').value   = cash.toFixed(2);
  document.getElementById('reconNote').value   = '';
  updateReconcilePreview();
  document.getElementById('reconcileModal').classList.add('show');
}

function closeReconcileModal() {
  document.getElementById('reconcileModal').classList.remove('show');
}

function updateReconcilePreview() {
  const tracked = window._reconTracked || { online: 0, cash: 0 };
  const actualOnline = parseFloat(document.getElementById('reconOnline').value);
  const actualCash   = parseFloat(document.getElementById('reconCash').value);
  const box = document.getElementById('reconcilePreview');
  const btn = document.getElementById('reconConfirmBtn');

  const rows = [];
  let anyDelta = false;

  [['Online', tracked.online, actualOnline], ['Cash', tracked.cash, actualCash]].forEach(([label, trackedVal, actualVal]) => {
    if (isNaN(actualVal)) return;
    const delta = actualVal - trackedVal;
    if (Math.abs(delta) < 0.01) return;
    anyDelta = true;
    const isShort = delta < 0; // you have less than tracked → an unlogged expense
    rows.push(`
      <div class="s-row">
        <span class="s-cat">${label} ${isShort ? 'short by' : 'has extra'}</span>
        <span class="s-amt" style="color:${isShort ? 'var(--red)' : 'var(--green)'}">${isShort ? '-' : '+'}${fmt(Math.abs(delta))}</span>
      </div>`);
  });

  if (!rows.length) {
    box.innerHTML = `<p style="font-size:11px;color:var(--muted);margin-top:8px">Matches what's already tracked — nothing to adjust.</p>`;
    btn.disabled = true;
    btn.innerHTML = `<i class="bi bi-check-circle"></i> Nothing to Adjust`;
  } else {
    box.innerHTML = `<div style="background:var(--surface2);border-radius:8px;padding:8px 12px;margin-top:8px">${rows.join('')}</div>
      <p style="font-size:10px;color:var(--muted);margin-top:6px">
        Logged as "${RECONCILE_CATEGORY}" — kept separate from your regular spending categories.
      </p>`;
    btn.disabled = false;
    btn.innerHTML = `<i class="bi bi-check-circle"></i> Adjust Balance`;
  }
}

async function confirmReconcile() {
  const tracked = window._reconTracked || { online: 0, cash: 0 };
  const actualOnline = parseFloat(document.getElementById('reconOnline').value);
  const actualCash   = parseFloat(document.getElementById('reconCash').value);
  const noteInput    = document.getElementById('reconNote').value.trim();
  const acctId       = typeof resolveAccountId === 'function' ? resolveAccountId() : 'default';

  const entries = [];
  [['Online', tracked.online, actualOnline, 'Bank Transfer'], ['Cash', tracked.cash, actualCash, 'Cash']]
    .forEach(([label, trackedVal, actualVal, paymentTag]) => {
      if (isNaN(actualVal)) return;
      const delta = actualVal - trackedVal;
      if (Math.abs(delta) < 0.01) return;
      entries.push({
        id: Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        date: new Date().toISOString().slice(0, 10),
        amount: Math.abs(delta).toFixed(2),
        category: RECONCILE_CATEGORY,
        payment: paymentTag,
        note: noteInput || `${label} balance reconciliation`,
        merchant: '',
        type: delta < 0 ? 'debit' : 'credit',
        recurring: false, recFreq: null, recEndType: null, recCount: null, recEndDate: null, reminderDay: null,
        entryOrder: Date.now() + Math.random(),
        account: acctId,
        isReconciliation: true,
      });
    });

  if (!entries.length) { closeReconcileModal(); return; }

  const data = await getAllData();
  data.push(...entries);
  await saveData(data);
  closeReconcileModal();
  showToast(`Balance reconciled — ${entries.length} adjustment${entries.length>1?'s':''} logged`, 'success');
  addLog('Balance reconciled', '⚖️');
  await renderBalance();
  if (typeof buildTagFilters === 'function') buildTagFilters();
  if (typeof buildMonthFilter === 'function') buildMonthFilter();
  if (typeof renderTable === 'function') renderTable();
  if (typeof updateTxBadge === 'function') updateTxBadge();
}

async function saveTransfer() {
  const dateEl   = document.getElementById('transferDate');
  const amtEl    = document.getElementById('transferAmount');
  const noteEl   = document.getElementById('transferNote');
  const date     = dateEl?.value;
  const amt      = parseFloat(amtEl?.value) || 0;
  const note     = noteEl?.value.trim() || '';

  if (!date)    { showToast('Select a date', 'error'); return; }
  if (amt <= 0) { showToast('Enter a valid amount', 'error'); return; }

  // Get from/to — could be accounts OR pots
  const fromAccEl = document.getElementById('transferFromAccount');
  const toAccEl   = document.getElementById('transferToAccount');
  const fromAcc   = fromAccEl?.value || 'default';
  const toAcc     = toAccEl?.value   || 'default';

  // pot direction within the same account
  const isOnlineToCash = _transferDir === 'online-to-cash';
  const fromPot = isOnlineToCash ? 'Online' : 'Cash';
  const toPot   = isOnlineToCash ? 'Cash'   : 'Online';

  const isInterAccount = fromAcc !== toAcc;

  // Warn (don't block) if the source pot doesn't currently have enough —
  // e.g. trying to move ₹250 out of Cash when Cash only has ₹100.
  if (!isInterAccount && !_forceTransfer) {
    const fromBal = await _getPotBalance(fromAcc, fromPot);
    if (fromBal - amt < 0) {
      showConfirm({
        title: `${fromPot} doesn't have enough`,
        msg: `${fromPot} currently has ${fmt(fromBal)}. Moving ${fmt(amt)} out would take it to ${fmt(fromBal - amt)}. Continue anyway?`,
        icon: '⚠️', okLabel: 'Transfer Anyway', okClass: 'btn-accent',
        onOk: () => { _forceTransfer = true; saveTransfer(); }
      });
      return;
    }
  }
  _forceTransfer = false;

  if (isInterAccount) {
    // Inter-account transfer: debit from one account, credit to the other
    const fromName = getAccountById(fromAcc)?.name || fromAcc;
    const toName   = getAccountById(toAcc)?.name   || toAcc;
    const id   = Date.now() + '_tfr';
    const data = await getAllData();
    const now  = Date.now();
    data.push({
      id: id + '_out', date, amount: amt.toFixed(2),
      category: 'Transfer', payment: 'Online',
      note: note || `To ${toName}`, merchant: `→ ${toName}`,
      type: 'debit', isTransfer: true, isInterAccountTransfer: true, transferId: id,
      account: fromAcc, recurring: false, entryOrder: now,
    });
    data.push({
      id: id + '_in', date, amount: amt.toFixed(2),
      category: 'Transfer', payment: 'Online',
      note: note || `From ${fromName}`, merchant: `← ${fromName}`,
      type: 'credit', isTransfer: true, isInterAccountTransfer: true, transferId: id,
      account: toAcc, recurring: false, entryOrder: now + 1,
    });
    await saveData(data);
    await renderBalance(); renderTable(); await renderTransferList();
    amtEl.value = ''; noteEl.value = '';
    showToast(`${fmt(amt)} transferred: ${fromName} → ${toName} ✓`, 'success');
    addLog(`Transfer ${fmt(amt)}: ${fromName}→${toName}`, '↔️');
    return;
  }

  // Same account, pot-to-pot (Online ↔ Cash)
  const id   = Date.now() + '_tfr';
  const data = await getAllData();
  const now  = Date.now();
  data.push({
    id: id + '_out', date, amount: amt.toFixed(2),
    category: 'Transfer', payment: fromPot,
    note: note || `Transfer to ${toPot}`, merchant: `→ ${toPot}`,
    type: 'debit', isTransfer: true, transferId: id,
    account: fromAcc, recurring: false, entryOrder: now,
  });
  data.push({
    id: id + '_in', date, amount: amt.toFixed(2),
    category: 'Transfer', payment: toPot,
    note: note || `Transfer from ${fromPot}`, merchant: `← ${fromPot}`,
    type: 'credit', isTransfer: true, transferId: id,
    account: fromAcc, recurring: false, entryOrder: now + 1,
  });
  await saveData(data);
  await renderBalance(); renderTable(); await renderTransferList();
  amtEl.value = ''; noteEl.value = '';
  showToast(`${fmt(amt)} transferred: ${fromPot} → ${toPot} ✓`, 'success');
  addLog(`Transfer ${fmt(amt)}: ${fromPot}→${toPot}`, '↔️');
}

async function renderTransferList() {
  const el = document.getElementById('transferList');
  if (!el) return;
  const data      = await getData();
  const transfers = data.filter(d => d.isTransfer && d.type === 'debit')
                        .sort((a, b) => (b.entryOrder||0) - (a.entryOrder||0))
                        .slice(0, 15);
  if (!transfers.length) { el.textContent = 'No transfers yet'; return; }
  el.innerHTML = transfers.map(t => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)">
      <div>
        <div style="font-size:12px;font-weight:600">${t.payment} → ${t.merchant?.replace('→ ','') || '?'}</div>
        <div style="font-size:10px;color:var(--muted)">${t.date}${t.note ? ' · ' + escHtml(t.note) : ''}</div>
      </div>
      <span style="font-family:'DM Mono',monospace;font-size:12px;color:var(--blue)">${fmt(Number(t.amount))}</span>
    </div>`).join('');
}

async function deleteTransfer(transferId) {
  // transfers are permanent — delete button removed from UI
  return;
  const data    = await getData();
  const cleaned = data.filter(d => d.transferId !== transferId);
  await saveData(cleaned);
  await renderBalance();
  renderTable();
  await renderTransferList();
  showToast('Transfer deleted', 'success');
}

// ── One-time migration: tag pre-existing inter-account transfers ──────
// Older versions didn't distinguish "self" pot transfers (Online ↔ Cash,
// same account) from real inter-account transfers (different accounts),
// so both were excluded from Income/Expense totals. This backfills the
// isInterAccountTransfer flag on legacy transfer pairs whose two legs
// belong to different accounts, so they're correctly counted going forward.
async function migrateInterAccountTransferTags() {
  const flagKey = 'fl_transfer_tags_migrated_v1';
  if (localStorage.getItem(flagKey)) return;

  const data = await getAllData();
  const byTransferId = {};
  data.forEach(d => {
    if (d.isTransfer && d.transferId) {
      (byTransferId[d.transferId] = byTransferId[d.transferId] || []).push(d);
    }
  });

  let changed = false;
  Object.values(byTransferId).forEach(legs => {
    if (legs.length !== 2) return;
    const [a, b] = legs;
    const accA = a.account || 'default';
    const accB = b.account || 'default';
    if (accA !== accB) {
      legs.forEach(leg => {
        if (!leg.isInterAccountTransfer) { leg.isInterAccountTransfer = true; changed = true; }
      });
    }
  });

  if (changed) await saveData(data);
  localStorage.setItem(flagKey, '1');
}
