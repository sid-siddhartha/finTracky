// js/monthend.js — Month-end download reminder with Option B (archive, not wipe)
'use strict';

const ME_KEY_PDF   = 'fl_me_pdf_done';   // yyyymm → '1'
const ME_KEY_CSV   = 'fl_me_csv_done';   // yyyymm → '1'
const ME_KEY_SNOOZE = 'fl_me_snooze';    // "yyyy-mm-dd:am" or "yyyy-mm-dd:pm"
const ME_KEY_ARCHIVED = 'fl_me_archived'; // last archived yyyymm

function _meYm() {
  // The month that just ended = previous month
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${prev.getFullYear()}${String(prev.getMonth()+1).padStart(2,'0')}`;
}

function _meLabel() {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return prev.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function _todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function _dayOfMonth() { return new Date().getDate(); }

// Returns the current slot: "am" (before 14:00) or "pm" (14:00+)
function _daySlot() {
  return new Date().getHours() < 14 ? 'am' : 'pm';
}

// Check whether we should show the reminder
function shouldShowMonthEndReminder() {
  // Only show on days 1–5 of the month
  const day = _dayOfMonth();
  if (day < 1 || day > 5) return false;

  const ym = _meYm();

  // Both done = never show again for this month
  const pdfDone = localStorage.getItem(ME_KEY_PDF + '_' + ym) === '1';
  const csvDone = localStorage.getItem(ME_KEY_CSV + '_' + ym) === '1';
  if (pdfDone && csvDone) return false;

  // Snoozed for this slot today? Skip
  const snooze    = localStorage.getItem(ME_KEY_SNOOZE);
  const slotKey   = _todayStr() + ':' + _daySlot();
  if (snooze === slotKey) return false;

  return true;
}

async function checkAndShowMonthEnd() {
  if (!shouldShowMonthEndReminder()) return;
  // Small delay so app fully loads first
  setTimeout(showMonthEndModal, 1500);
}

function showMonthEndModal() {
  const ym    = _meYm();
  const label = _meLabel();
  const pdfDone = localStorage.getItem(ME_KEY_PDF + '_' + ym) === '1';
  const csvDone = localStorage.getItem(ME_KEY_CSV + '_' + ym) === '1';

  const msg = document.getElementById('monthEndMsg');
  if (msg) {
    msg.innerHTML = `It's the start of a new month! Please download your <b>${label}</b> records before the 5th. After both files are downloaded, old transactions will be archived and your balance will carry forward.`;
  }

  // Show tick marks if already downloaded this session
  const pdfTick = document.getElementById('monthEndPdfTick');
  const csvTick = document.getElementById('monthEndCsvTick');
  if (pdfTick) pdfTick.style.display = pdfDone ? 'inline' : 'none';
  if (csvTick) csvTick.style.display = csvDone ? 'inline' : 'none';

  _updateMonthEndStatus();
  document.getElementById('monthEndModal').classList.add('show');
}

function _updateMonthEndStatus() {
  const ym = _meYm();
  const pdfDone = localStorage.getItem(ME_KEY_PDF + '_' + ym) === '1';
  const csvDone = localStorage.getItem(ME_KEY_CSV + '_' + ym) === '1';
  const el = document.getElementById('monthEndStatus');
  if (!el) return;

  if (pdfDone && csvDone) {
    el.innerHTML = '<span style="color:var(--green)">✅ Both files downloaded! Archiving previous month…</span>';
    setTimeout(() => archivePreviousMonth(ym), 1000);
  } else {
    const missing = [];
    if (!pdfDone) missing.push('PDF');
    if (!csvDone) missing.push('CSV');
    el.innerHTML = `<span style="color:var(--orange)">Still needed: ${missing.join(' & ')}</span>`;
  }
}

async function monthEndDownloadPdf() {
  // Trigger the existing print/PDF flow
  await printReport();
  const ym = _meYm();
  localStorage.setItem(ME_KEY_PDF + '_' + ym, '1');
  const tick = document.getElementById('monthEndPdfTick');
  if (tick) tick.style.display = 'inline';
  _updateMonthEndStatus();
}

async function monthEndDownloadCsv() {
  // Trigger the existing CSV export
  exportCSV();
  const ym = _meYm();
  localStorage.setItem(ME_KEY_CSV + '_' + ym, '1');
  const tick = document.getElementById('monthEndCsvTick');
  if (tick) tick.style.display = 'inline';
  _updateMonthEndStatus();
}

function closeMonthEndModal() {
  document.getElementById('monthEndModal').classList.remove('show');
  // Snooze for the current time slot (morning or afternoon)
  // Next slot (or next day if pm) will show again
  const nextSlot = _daySlot() === 'am' ? _todayStr() + ':am' : _todayStr() + ':pm';
  localStorage.setItem(ME_KEY_SNOOZE, nextSlot);
}

// ── Archive previous month (Option B) ───────────────
// Marks old transactions as archived=true, recalculates opening balance
// Stats can still read archived transactions for history
async function archivePreviousMonth(ym) {
  const alreadyDone = localStorage.getItem(ME_KEY_ARCHIVED) === ym;
  if (alreadyDone) { closeMonthEndModal(); return; }

  // Use the FULL dataset (all accounts) for marking + saving, so archiving
  // never silently drops transactions belonging to a non-active account.
  const allData = await getAllData();
  const activeId = typeof getActiveAccountId === 'function' ? getActiveAccountId() : 'all';
  // Scope used only for the balance-carry-forward math below, matching
  // whatever account renderBalance() is currently showing.
  const scoped = activeId === 'all' ? allData : allData.filter(d => (d.account || 'default') === activeId);

  const [yr, mo] = [parseInt(ym.slice(0,4)), parseInt(ym.slice(4,6))];

  // Mark transactions from the archived month (across ALL accounts)
  let archiveCount = 0;
  const updated = allData.map(d => {
    const dp = new Date(d.date + 'T00:00:00');
    if (dp.getFullYear() === yr && dp.getMonth()+1 === mo && !d.archived) {
      archiveCount++;
      return { ...d, archived: true };
    }
    return d;
  });

  if (archiveCount === 0) {
    localStorage.setItem(ME_KEY_ARCHIVED, ym);
    showToast('No transactions to archive for that month', 'info');
    closeMonthEndModal(); return;
  }

  // New opening balance = exactly what Online Left / Cash Left show right
  // now (opening balance + every not-yet-archived transaction to date),
  // computed the same cash/online-aware way renderBalance() does it, so
  // the visible pots don't change — only their source (OB vs transactions) does.
  const ob = await getOpeningBalance();
  const obOnline = ob ? Number(ob.online !== undefined ? ob.online : 0) : 0;
  const obCash   = ob ? Number(ob.cash   !== undefined ? ob.cash   : 0) : 0;

  let onlineIncome = 0, onlineExpense = 0, cashIncome = 0, cashExpense = 0;
  let onlineTransferNet = 0, cashTransferNet = 0, totalReimb = 0;
  scoped.forEach(d => {
    if (d.archived) return; // already folded into a previous opening balance
    const a    = Number(d.amount);
    const cash = typeof isCashPayment === 'function' ? isCashPayment(d.payment) : /^cash/i.test(d.payment || '');

    if (d.isTransfer && !d.isInterAccountTransfer) {
      if (d.type === 'credit') { if (cash) cashTransferNet += a; else onlineTransferNet += a; }
      else                     { if (cash) cashTransferNet -= a; else onlineTransferNet -= a; }
      return;
    }
    if (d.type === 'credit') {
      if (cash) cashIncome += a; else onlineIncome += a;
    } else {
      if (d.creditCardId) return; // credit card purchase — not real Online/Cash spend until the bill is paid (mirrors renderBalance())
      if (cash) cashExpense += a; else onlineExpense += a;
      if (d.isGroup && d.reimbursedTotal) totalReimb += Number(d.reimbursedTotal);
    }
  });

  const onlineLeft = obOnline + onlineIncome - onlineExpense + totalReimb + onlineTransferNet;
  const cashLeft   = obCash   + cashIncome   - cashExpense   + cashTransferNet;

  const newOb = {
    online: Math.max(onlineLeft, 0),
    cash:   Math.max(cashLeft, 0),
    date:   new Date().toISOString().slice(0, 10),
    note:   `Carry-forward from ${_meLabel()}`,
  };

  await saveData(updated);
  await saveOpeningBalance(newOb);
  localStorage.setItem(ME_KEY_ARCHIVED, ym);

  showToast(`${archiveCount} transactions archived. Opening balance updated.`, 'success');
  await renderBalance();
  renderTable();
  renderBudget();

  setTimeout(closeMonthEndModal, 2000);
}

// Persistent reminder badge on security tab if still pending
function updateMonthEndBadge() {
  if (!shouldShowMonthEndReminder()) return;
  const ym = _meYm();
  const pdfDone = localStorage.getItem(ME_KEY_PDF + '_' + ym) === '1';
  const csvDone = localStorage.getItem(ME_KEY_CSV + '_' + ym) === '1';
  if (pdfDone && csvDone) return;

  // Show a small reminder banner under the header
  const existing = document.getElementById('meReminderBar');
  if (existing) return; // already shown

  const bar = document.createElement('div');
  bar.id = 'meReminderBar';
  bar.style.cssText = 'background:rgba(250,204,21,.12);border-bottom:1px solid rgba(250,204,21,.3);padding:7px 16px;font-size:11px;color:var(--accent);display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer';
  bar.innerHTML = `<span><i class="bi bi-exclamation-triangle-fill"></i> Month-end download pending — deadline 5th</span>
    <button onclick="showMonthEndModal()" style="background:var(--accent);color:#000;border:none;border-radius:5px;padding:3px 10px;font-size:11px;font-weight:700;cursor:pointer">Download Now</button>`;
  const header = document.querySelector('.app-header');
  if (header) header.insertAdjacentElement('afterend', bar);
}
