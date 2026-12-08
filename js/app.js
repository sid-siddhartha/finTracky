// js/app.js — App init, tabs, print, toast, service worker, update banner
'use strict';

// ── Login Load Bar ───────────────────────────────────
// Slim progress bar shown while unlocking & initializing, tied to real
// startup steps (not a fake animation) so it genuinely reflects whether
// things are loading correctly.
function _showLoadBar() {
  const bar = document.getElementById('appLoadBar');
  if (!bar) return;
  bar.style.display = 'block';
  bar.classList.remove('done');
  _setLoadProgress(8);
}
function _setLoadProgress(pct) {
  const fill = document.getElementById('appLoadBarFill');
  if (fill) fill.style.width = Math.max(0, Math.min(pct, 100)) + '%';
}
function _hideLoadBar() {
  _setLoadProgress(100);
  const bar = document.getElementById('appLoadBar');
  if (!bar) return;
  setTimeout(() => {
    bar.classList.add('done');
    setTimeout(() => { bar.style.display = 'none'; _setLoadProgress(0); }, 350);
  }, 200);
}

// ── Custom confirm dialog (replaces browser confirm()) ─
function showConfirm({ title = 'Are you sure?', msg = '', icon = '⚠️', okLabel = 'Confirm', okClass = 'btn-danger', onOk }) {
  const d     = document.getElementById('confirmDialog');
  const iEl   = document.getElementById('confirmDialogIcon');
  const tEl   = document.getElementById('confirmDialogTitle');
  const mEl   = document.getElementById('confirmDialogMsg');
  const okBtn = document.getElementById('confirmDialogOk');
  const caBtn = document.getElementById('confirmDialogCancel');
  if (!d) { if (typeof onOk === 'function') onOk(); return; }

  iEl.textContent     = icon;
  tEl.textContent     = title;
  mEl.textContent     = msg;
  okBtn.textContent   = okLabel;
  okBtn.className     = `btn ${okClass}`;
  d.classList.add('show');

  const close = () => { d.classList.remove('show'); okBtn.onclick = null; caBtn.onclick = null; };
  okBtn.onclick = () => { close(); if (typeof onOk === 'function') onOk(); };
  caBtn.onclick = close;
}

// In-app replacement for native window.prompt() — same visual language as
// showConfirm(), returns a Promise that resolves with the entered text (or
// null if cancelled), so existing `const x = prompt(...)` call sites can
// switch to `const x = await showPromptDialog(...)` with minimal changes.
function showPromptDialog({ title = 'Enter a value', msg = '', icon = '✏️', placeholder = '', okLabel = 'Continue', inputType = 'text' } = {}) {
  return new Promise(resolve => {
    const d      = document.getElementById('promptDialog');
    const iEl    = document.getElementById('promptDialogIcon');
    const tEl    = document.getElementById('promptDialogTitle');
    const mEl    = document.getElementById('promptDialogMsg');
    const inpEl  = document.getElementById('promptDialogInput');
    const okBtn  = document.getElementById('promptDialogOk');
    const caBtn  = document.getElementById('promptDialogCancel');
    if (!d) { resolve(null); return; }

    iEl.textContent   = icon;
    tEl.textContent   = title;
    mEl.textContent   = msg;
    mEl.style.display = msg ? 'block' : 'none';
    inpEl.type        = inputType;
    inpEl.placeholder = placeholder;
    inpEl.value       = '';
    okBtn.textContent = okLabel;
    d.classList.add('show');
    setTimeout(() => inpEl.focus(), 50);

    const close = (val) => {
      d.classList.remove('show');
      okBtn.onclick = null; caBtn.onclick = null; inpEl.onkeydown = null;
      resolve(val);
    };
    okBtn.onclick   = () => close(inpEl.value.trim() || null);
    caBtn.onclick   = () => close(null);
    inpEl.onkeydown = (e) => { if (e.key === 'Enter') close(inpEl.value.trim() || null); };
  });
}

// ── Toast ─────────────────────────────────────────────
let toastTimer;
function showToast(msg, type='success') {
  const toast=document.getElementById('toast'), icon=toast.querySelector('i');
  document.getElementById('toastMsg').textContent = msg;
  icon.className = {success:'bi bi-check-circle-fill',error:'bi bi-exclamation-circle-fill',warn:'bi bi-exclamation-triangle-fill',info:'bi bi-info-circle-fill'}[type]||'bi bi-check-circle-fill';
  toast.className='toast '+type+' show';
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.classList.remove('show'),3500);
}

// Mirror balance pots into the Balance tab (the -B suffixed elements)
function renderBalanceMirror() {
  const pairs = [
    ['balNet','balNetB'], ['balOnline','balOnlineB'], ['balCash','balCashB'],
    ['balCredit','balCreditB'], ['balDebit','balDebitB'], ['balReim','balReimB'], ['balAvg','balAvgB'], ['balCommit','balCommitB'], ['balSpend','balSpendB'], ['balDaily','balDailyB'],
  ];
  pairs.forEach(([srcId, dstId]) => {
    const s = document.getElementById(srcId);
    const d = document.getElementById(dstId);
    if (!s || !d) return;
    d.textContent = s.textContent;
    d.style.color = s.style.color || '';
    d.setAttribute('data-hidden', s.getAttribute('data-hidden') || '0');
  });
  const ob  = document.getElementById('obBadge');
  const obB = document.getElementById('obBadgeB');
  if (ob && obB) {
    obB.textContent  = ob.textContent;
    obB.style.display = ob.style.display || '';
    obB.style.color   = ob.style.color || '';
  }
  const al  = document.getElementById('accountBalanceList');
  const alB = document.getElementById('accountBalanceListB');
  if (al && alB) alB.innerHTML = al.innerHTML;
}

// ── Welcome screen ────────────────────────────────────
function showWelcomeIfNew() {
  if (!hasPinSet()) {
    const ws = document.getElementById('welcomeScreen');
    const ls = document.getElementById('lockScreen');
    if (ws) ws.style.display = 'flex';
    if (ls) ls.style.display = 'none';
  }
}
function showSetupFromWelcome() {
  const ws = document.getElementById('welcomeScreen');
  if (ws) ws.style.display = 'none';
  // Show the lock screen behind setup so the user sees it after PIN is set
  const ls = document.getElementById('lockScreen');
  if (ls) ls.style.display = 'flex';
  showSetup('first');
}

// ── Tabs ──────────────────────────────────────────────
function switchTab(name, btn) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.bnav-btn').forEach(b => b.classList.remove('active'));

  const panel = document.getElementById(name + 'Tab');
  if (panel) panel.classList.add('active');

  const bnavMap = {
    entries:      'bnavEntry',
    transactions: 'bnavTransactions',
    balance:      'bnavBalance',
    stats:        'bnavStats',
    security:     null,
  };
  const bnavId = bnavMap[name];
  if (bnavId) { const bb = document.getElementById(bnavId); if (bb) bb.classList.add('active'); }

  if (name === 'stats')        { renderStats(); if (typeof renderNetWorth === 'function') renderNetWorth();
  if (typeof renderCreditCards === 'function') renderCreditCards(); }
  if (name === 'balance')      {
    if (typeof renderNetWorth === 'function') renderNetWorth();
  if (typeof renderCreditCards === 'function') renderCreditCards();
    setTimeout(() => window._refreshPotStripFades && window._refreshPotStripFades(), 50);
  }
  if (name === 'security')     {
    if (typeof updatePwaInstallUI === 'function') updatePwaInstallUI();
    if (typeof initNotifUI === 'function') initNotifUI();
    if (typeof syncBiometricSettingUI === 'function') syncBiometricSettingUI();
  }
  if (name === 'transactions') { buildTagFilters(); buildMonthFilter(); renderTable(); renderSettleUp(); }
}

function switchSubTab(which, btn) {
  btn.parentElement.querySelectorAll('.sub-tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  const txPanel       = document.getElementById('subPanelTx');
  const splitPanel    = document.getElementById('subPanelSplits');
  const transferPanel = document.getElementById('subPanelTransfer');
  if (txPanel)       txPanel.style.display       = which === 'tx'       ? 'block' : 'none';
  if (splitPanel)    splitPanel.style.display    = which === 'splits'   ? 'block' : 'none';
  if (transferPanel) transferPanel.style.display = which === 'transfer' ? 'block' : 'none';
  if (which === 'splits')   renderSettleUp();
  if (which === 'transfer') initTransferTab();
}

// ── Print ─────────────────────────────────────────────
async function printReport() {
  showToast('Building export for all banks…', 'info');

  const accounts     = typeof getAccounts === 'function' ? getAccounts() : [{ id: 'default', name: 'Personal' }];
  const allData      = await getAllData();
  const dateSlug     = new Date().toISOString().slice(0, 10);

  if (typeof JSZip === 'undefined') {
    showToast('JSZip not loaded — check internet connection', 'error');
    return;
  }

  const zip     = new JSZip();
  const profile = await getUserProfile();
  const userName = profile?.name || 'FinTracky User';
  const today   = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
  let   exported = 0;

  for (const bank of accounts) {
    // Filter transactions belonging to this account
    const data = allData.filter(d => (d.account || 'default') === bank.id);
    let ob;
    try {
      ob = await _readObForAccount(bank.id);
    } catch (e) {
      console.warn('Export: could not read OB for', bank.name, e);
      ob = null;
    }

    if (!data.length && !(ob && (Number(ob.online||ob.amount||0) || Number(ob.cash||0)))) continue;

    const obOnline = ob ? Number(ob.online !== undefined ? ob.online : (ob.amount || 0)) : 0;
    const obCash   = ob ? Number(ob.cash   !== undefined ? ob.cash   : 0) : 0;
    const obTotal  = obOnline + obCash;

    let credit = 0, debit = 0;
    const catTotals = {}, incTotals = {};
    data.forEach(d => {
      if (d.isTransfer && !d.isInterAccountTransfer) return; // self pot-transfer, not real income/expense
      const a = Number(d.amount);
      if (d.type === 'credit') { credit += a; incTotals[d.category] = (incTotals[d.category]||0) + a; }
      else { debit += a; const top = d.category.split(' › ')[0]; catTotals[top] = (catTotals[top]||0) + a; }
    });
    const netBal  = obTotal + credit - debit;
    const savings = (obTotal + credit) > 0 ? ((netBal / (obTotal + credit)) * 100).toFixed(1) : '0.0';

    const sortedData = [...data].sort((a, b) => (b.entryOrder || 0) - (a.entryOrder || 0));

    const catTableHTML = (totals) => {
      if (!Object.keys(totals).length) return '<tr><td colspan="3" style="color:#888">No data</td></tr>';
      const total = Object.values(totals).reduce((s,v)=>s+v,0);
      return Object.entries(totals).sort((a,b)=>b[1]-a[1]).map(([cat,amt]) =>
        `<tr><td>${escHtml(cat)}</td><td style="text-align:right;font-family:monospace">${fmt(amt)}</td><td style="text-align:right;color:#888">${((amt/total)*100).toFixed(1)}%</td></tr>`
      ).join('');
    };

    const txRowsHTML = () =>
      sortedData.slice(0,500).map(d =>
        `<tr>
          <td>${d.date}</td>
          <td style="color:${d.type==='credit'?'#22c55e':'#ef4444'};text-align:right;font-family:monospace">${d.type==='credit'?'+':'-'}${fmt(Number(d.amount))}</td>
          <td>${escHtml(d.merchant||'—')}</td>
          <td>${escHtml(d.category)}</td>
          <td>${escHtml(d.payment||'—')}</td>
          <td style="color:#888">${escHtml(d.note||'')}</td>
        </tr>`
      ).join('') + (data.length>500?`<tr><td colspan="6" style="color:#888;text-align:center">…and ${data.length-500} more</td></tr>`:'');

    // ── Group splits: per-transaction breakdown + outstanding-by-person summary ──
    const splitRecords = data.filter(d => d.isGroup && Array.isArray(d.persons) && d.persons.length);
    const STATUS_LABEL = { pending:'Pending', partial:'Partial', received:'Received', waived:'Waived', cancelled:'Cancelled' };

    const splitDetailHTML = () => {
      if (!splitRecords.length) return '';
      const rows = splitRecords.flatMap(d => d.persons.map(p => {
        const status = p.status || (p.reimbursed ? 'received' : 'pending');
        const noteBits = [];
        if (p.nettedWith) {
          if ((p.nettedDiff||0) < 0.01) noteBits.push('Netted with ' + p.nettedWith + ' — exactly even');
          else if (p.netDirection === 'i_pay') noteBits.push('Netted with ' + p.nettedWith + ' — you owe extra ' + fmt(p.nettedDiff||0));
          else noteBits.push('Netted with ' + p.nettedWith + ' — they paid extra ' + fmt(p.nettedDiff||0));
        }
        if (p.partialWaived > 0) noteBits.push('Waived ' + fmt(p.partialWaived));
        return `<tr>
          <td>${d.date}</td>
          <td>${escHtml(d.merchant||d.category)}</td>
          <td>${escHtml(p.name)}</td>
          <td style="text-align:right;font-family:monospace">${fmt(p.share)}</td>
          <td>${STATUS_LABEL[status]||status}</td>
          <td style="color:#888">${escHtml(noteBits.join('; '))}</td>
        </tr>`;
      })).join('');
      return `<h2>Group Split Details</h2>
<table><thead><tr><th>Date</th><th>Expense</th><th>Person</th><th>Share</th><th>Status</th><th>Notes</th></tr></thead>
<tbody>${rows}</tbody></table>`;
    };

    const splitSummaryHTML = () => {
      if (!splitRecords.length) return '';
      const byPerson = {};
      splitRecords.forEach(d => d.persons.forEach(p => {
        if (!byPerson[p.name]) byPerson[p.name] = { theyOweYou: 0, youOweThem: 0 };
        const status = p.status || (p.reimbursed ? 'received' : 'pending');
        if (status === 'pending' || status === 'partial') {
          byPerson[p.name].theyOweYou += Math.max(p.share - (p.partialReceived||0) - (p.partialWaived||0), 0);
        }
        if (p.netDirection === 'i_pay') byPerson[p.name].youOweThem += (p.nettedDiff || 0);
      }));
      const rows = Object.entries(byPerson)
        .filter(([,v]) => v.theyOweYou > 0.01 || v.youOweThem > 0.01)
        .sort((a,b) => (b[1].theyOweYou - b[1].youOweThem) - (a[1].theyOweYou - a[1].youOweThem))
        .map(([name, v]) => {
          const net = v.theyOweYou - v.youOweThem;
          return `<tr>
            <td>${escHtml(name)}</td>
            <td style="text-align:right;font-family:monospace;color:#22c55e">${v.theyOweYou > 0.01 ? fmt(v.theyOweYou) : '—'}</td>
            <td style="text-align:right;font-family:monospace;color:#ef4444">${v.youOweThem > 0.01 ? fmt(v.youOweThem) : '—'}</td>
            <td style="text-align:right;font-family:monospace;font-weight:700;color:${net>=0?'#22c55e':'#ef4444'}">${net>=0?'+':''}${fmt(net)}</td>
          </tr>`;
        }).join('');
      if (!rows) return '';
      return `<h2>Outstanding Balances with People</h2>
<table><thead><tr><th>Person</th><th>They owe you</th><th>You owe them</th><th>Net</th></tr></thead>
<tbody>${rows}</tbody></table>`;
    };

    const htmlReport = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<title>FinTracky — ${escHtml(bank.name)} — ${today}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,sans-serif;background:#fff;color:#111;font-size:13px;padding:24px}
h1{font-size:22px;margin-bottom:4px}.sub{color:#888;font-size:12px;margin-bottom:24px}
h2{font-size:14px;font-weight:700;border-bottom:2px solid #f0c014;padding-bottom:4px;margin:20px 0 10px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px}
.card{background:#f9f9f9;border:1px solid #eee;border-radius:8px;padding:12px}
.label{font-size:10px;color:#888;text-transform:uppercase;letter-spacing:.05em}
.val{font-size:18px;font-weight:700;margin-top:2px}
table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:16px}
th{background:#f0f0f0;padding:5px 8px;text-align:left;font-weight:600;border:1px solid #e5e5e5}
td{padding:4px 8px;border:1px solid #e5e5e5;vertical-align:top}
tr:nth-child(even) td{background:#fafafa}
@media print{body{padding:12px}}
</style></head><body>
<h1>FinTracky — ${escHtml(bank.name)}</h1>
<div class="sub">${escHtml(userName)} · Generated: ${today}</div>
<h2>Summary</h2>
<div class="grid">
  <div class="card"><div class="label">Opening Balance</div><div class="val">${fmt(obTotal)}</div></div>
  <div class="card"><div class="label">Total Income</div><div class="val" style="color:#22c55e">${fmt(credit)}</div></div>
  <div class="card"><div class="label">Total Expense</div><div class="val" style="color:#ef4444">${fmt(debit)}</div></div>
  <div class="card"><div class="label">Net Balance</div><div class="val" style="color:${netBal>=0?'#f0c014':'#ef4444'}">${fmt(netBal)}</div></div>
  <div class="card"><div class="label">Savings Rate</div><div class="val" style="color:${Number(savings)>=0?'#22c55e':'#ef4444'}">${savings}%</div></div>
  <div class="card"><div class="label">Transactions</div><div class="val">${data.length}</div></div>
</div>
<h2>Income by Category</h2>
<table><thead><tr><th>Category</th><th>Amount</th><th>%</th></tr></thead><tbody>${catTableHTML(incTotals)}</tbody></table>
<h2>Expenses by Category</h2>
<table><thead><tr><th>Category</th><th>Amount</th><th>%</th></tr></thead><tbody>${catTableHTML(catTotals)}</tbody></table>
${splitSummaryHTML()}
${splitDetailHTML()}
<h2>All Transactions (latest first, up to 500)</h2>
<table><thead><tr><th>Date</th><th>Amount</th><th>Payee/Payer</th><th>Category</th><th>Payment</th><th>Note</th></tr></thead>
<tbody>${txRowsHTML()}</tbody></table>
</body></html>`;

    const csvHdr  = ['Date','Amount','Type','Payee/Payer','Category','Payment','Note','Recurring','Group'];
    const csvRows = sortedData.map(d => [
      d.date, d.amount, d.type==='credit'?'Income':'Expense',
      '"'+(d.merchant||'').replace(/"/g,'""')+'"',
      '"'+(d.category||'')+'"',
      '"'+(d.payment||'')+'"',
      '"'+(d.note||'').replace(/"/g,'""')+'"',
      d.recurring?'Yes':'No', d.isGroup?'Yes':'No',
    ]);
    const csvContent = [csvHdr, ...csvRows].map(r=>r.join(',')).join('\n');

    const safeName = bank.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    zip.file(safeName + '_' + dateSlug + '.html', htmlReport);
    zip.file(safeName + '_' + dateSlug + '.csv',  csvContent);

    if (splitRecords.length) {
      const splitHdr  = ['Date','Expense','Person','Share','Status','Received Via','Notes'];
      const splitRows = splitRecords.flatMap(d => d.persons.map(p => {
        const status = p.status || (p.reimbursed ? 'received' : 'pending');
        const noteBits = [];
        if (p.nettedWith) {
          if ((p.nettedDiff||0) < 0.01) noteBits.push('Netted with ' + p.nettedWith + ' - exactly even');
          else if (p.netDirection === 'i_pay') noteBits.push('Netted with ' + p.nettedWith + ' - you owe extra ' + fmt(p.nettedDiff||0));
          else noteBits.push('Netted with ' + p.nettedWith + ' - they paid extra ' + fmt(p.nettedDiff||0));
        }
        if (p.partialWaived > 0) noteBits.push('Waived ' + fmt(p.partialWaived));
        return [
          d.date, '"'+(d.merchant||d.category||'').replace(/"/g,'""')+'"',
          '"'+p.name.replace(/"/g,'""')+'"', p.share,
          STATUS_LABEL[status]||status, p.receivedVia||'',
          '"'+noteBits.join('; ').replace(/"/g,'""')+'"',
        ];
      }));
      zip.file(safeName + '_' + dateSlug + '_splits.csv', [splitHdr, ...splitRows].map(r=>r.join(',')).join('\n'));
    }

    exported++;
  }

  if (exported === 0) {
    showToast('No data to export across any bank', 'warn');
    return;
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'FinTracky_Export_' + dateSlug + '.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 15000);
  showToast(`Export ready — ${exported} bank${exported > 1 ? 's' : ''} included ✓`, 'success');
}

// ── Eye toggle state & helpers ────────────────────────
const POT_IDS = [
  'balNet','balOnline','balCash','balCredit','balDebit','balReim','balAvg','balCommit','balSpend','balDaily',
  // Balance tab mirror elements
  'balNetB','balOnlineB','balCashB','balCreditB','balDebitB','balReimB','balAvgB','balCommitB','balSpendB','balDailyB',
];
let _amountsHidden = false;

function _setElHidden(id, hide) {
  const el = document.getElementById(id);
  if (!el) return;
  if (hide) {
    if (el.getAttribute('data-hidden') !== '1') el.setAttribute('data-real', el.textContent);
    el.setAttribute('data-hidden','1');
    el.textContent = '••••';
  } else {
    el.setAttribute('data-hidden','0');
    const real = el.getAttribute('data-real');
    if (real) el.textContent = real;
  }
}

function _syncMasterIcon() {
  const EYE_OPEN  = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_SLASH = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
  const lbl   = _amountsHidden ? 'SHOW ALL' : 'HIDE ALL';
  const icon  = _amountsHidden ? EYE_SLASH  : EYE_OPEN;
  const title = _amountsHidden ? 'Show all amounts (PIN required)' : 'Hide all amounts';
  ['masterToggleBtn', 'masterToggleBtnMobile'].forEach(btnId => {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    const spanId = btnId === 'masterToggleBtn' ? 'masterToggleLabel' : 'masterToggleLabelMobile';
    btn.innerHTML = icon + '<span id="' + spanId + '">' + lbl + '</span>';
    btn.title     = title;
    btn.classList.toggle('hidden-mode', _amountsHidden);
  });
}


async function masterToggleWithPin() {
  if (!_amountsHidden) {
    _amountsHidden = true;
    localStorage.setItem('fl_amounts_hidden','1');
    POT_IDS.forEach(id => _setElHidden(id, true));
    _setObHidden(true);
    if (typeof _hideAccountAmounts === 'function') _hideAccountAmounts(true);
    _syncMasterIcon();
  } else {
    document.getElementById('pinRevealModal').classList.add('show');
    setTimeout(() => document.getElementById('pinRevealInput').focus(), 100);
  }
}

function closePinRevealModal() {
  document.getElementById('pinRevealModal').classList.remove('show');
  document.getElementById('pinRevealInput').value = '';
  document.getElementById('pinRevealHint').textContent = '';
}

async function confirmPinReveal() {
  const pin = document.getElementById('pinRevealInput').value.trim();
  if (!pin) { document.getElementById('pinRevealHint').textContent = 'Enter your PIN'; return; }
  const ok = await verifyPin(pin);
  if (ok) {
    _amountsHidden = false;
    localStorage.setItem('fl_amounts_hidden','0');
    POT_IDS.forEach(id => _setElHidden(id, false));
    _setObHidden(false);
    if (typeof _hideAccountAmounts === 'function') _hideAccountAmounts(false);
    _syncMasterIcon();
    closePinRevealModal();
  } else {
    document.getElementById('pinRevealHint').textContent = 'Incorrect PIN — try again';
    document.getElementById('pinRevealInput').value = '';
  }
}

// togglePotAmount removed — use masterToggleWithPin() instead
function togglePotAmount(id) { /* deprecated — use master toggle */ }

function _setObHidden(hide) {
  ['obBadge', 'obBadgeB'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (hide) {
      if (el.getAttribute('data-hidden') !== '1') el.setAttribute('data-real-ob', el.textContent);
      el.setAttribute('data-hidden', '1');
      el.textContent = '••••';
    } else {
      el.setAttribute('data-hidden', '0');
      const real = el.getAttribute('data-real-ob');
      if (real) el.textContent = real;
    }
  });
}

function applyHiddenState() {
  const saved = localStorage.getItem('fl_amounts_hidden') === '1';
  _amountsHidden = saved;
  _syncMasterIcon();
}

function reapplyHidden() {
  if (_amountsHidden) {
    POT_IDS.forEach(id => _setElHidden(id, true));
    _setObHidden(true);
    if (typeof _hideAccountAmounts === 'function') _hideAccountAmounts(true);
  }
}

// ── Unsaved entry warning ─────────────────────────────
window.addEventListener('beforeunload', e => {
  const amt = document.getElementById('amount');
  if (amt && amt.value && Number(amt.value) > 0) {
    e.preventDefault(); e.returnValue='You have an unsaved entry.';
  }
});

// ── Service Worker ────────────────────────────────────
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch(() => {});

  // If a NEW service worker takes control while this tab is already open
  // (i.e. a fresh deploy landed behind an already-open tab), the tab keeps
  // running whatever JS was loaded into memory at page-load time — a plain
  // reload of an already-loaded page does NOT pick up new code on its own.
  // That gap is exactly how an already-fixed bug can silently reappear:
  // testing a "new" deploy in a tab that's actually still running old code.
  // Force a one-time reload the moment a new version activates, so what's
  // running always matches what's deployed.
  let _swRefreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (_swRefreshing) return;
    _swRefreshing = true;
    window.location.reload();
  });
}

// ── Init ──────────────────────────────────────────────
async function initApp() {
  const now = new Date();
  const hd = document.getElementById('headerDate');
  if (hd) hd.textContent = now.toLocaleDateString('en-IN',{weekday:'long',year:'numeric',month:'long',day:'numeric'});
  const ed = document.getElementById('entryDate');
  if (ed) ed.value = now.toISOString().slice(0,10);
  const cpl = document.getElementById('chgPinLink');
  if (cpl) cpl.style.display = hasPinSet() ? 'inline' : 'none';
  // Remove stale old currency keys
  localStorage.removeItem('fl_base_currency');
  localStorage.removeItem('fl_display_currency');
  applyTheme();
  updateCsym();
  applyHiddenState();
  _setLoadProgress(20);
  if (typeof migrateInterAccountTransferTags === 'function') await migrateInterAccountTransferTags();
  _setLoadProgress(32);
  await renderBalance();
  _setLoadProgress(50);
  reapplyHidden();
  buildTagFilters(); buildMonthFilter(); renderTable(); updateTxBadge();
  await renderDueAlerts();
  _setLoadProgress(60);
  setType('expense');
  STATE.merchantCache = [];
  // Show user name
  const profile = await getUserProfile();
  if (profile && profile.name) {
    const nameEl = document.getElementById('headerUserName');
    if (nameEl) nameEl.textContent = profile.name;
  }
  _setLoadProgress(68);
  // Unified account model: apply startup account preference, migrate old data
  if (typeof applyStartupAccount === 'function') applyStartupAccount();
  if (typeof migrateMultiBankData === 'function') await migrateMultiBankData();
  _setLoadProgress(80);
  // Render per-account balance list
  if (typeof renderAccountBalances === 'function') await renderAccountBalances();
  if (typeof renderBalanceMirror === 'function') renderBalanceMirror(); // keep mobile Balance tab in sync
  // Populate account picker in form
  if (typeof _renderAccountPicker === 'function') _renderAccountPicker();
  _setLoadProgress(88);
  // Update notification download reminder badge — persist across bank switches
  _syncNotifDownloadBadge();
  // Month-end reminder check
  if (typeof checkAndShowMonthEnd === 'function') {
    await checkAndShowMonthEnd();
    updateMonthEndBadge();
  }
  // Auto-add due recurring transactions (silent, no prompt needed)
  if (typeof autoAddRecurring === 'function') await autoAddRecurring();
  // Bill due-date push notifications
  if (typeof initBillReminders === 'function') initBillReminders();
  // Net worth
  if (typeof renderNetWorth === 'function') renderNetWorth();
  if (typeof renderCreditCards === 'function') renderCreditCards();
  _setLoadProgress(95);

  // Default to Balance tab as the home screen
  switchTab('balance', document.getElementById('bnavBalance'));
  // Check split follow-up reminders (in-app dialog)
  setTimeout(checkSplitFollowUps, 1200);
  // Show OB prompt only if no opening balance AND no transactions yet
  const ob      = await getOpeningBalance();
  const txData  = await getData();
  const hasOB   = ob && (Number(ob.online || 0) + Number(ob.cash || 0)) > 0;
  const hasTx   = txData.some(d => !d.isTransfer);
  if (!hasOB && !hasTx) {
    setTimeout(() => {
      const modal = document.getElementById('obPromptModal');
      if (modal) modal.classList.add('show');
    }, 900);
  }
  _setLoadProgress(100);

  // Handle Share Target: prefill amount when opened via "Share to FinTracky"
  // from another app (separate from the old long-press shortcuts, which have
  // been removed since most launchers weren't surfacing them)
  const qs = new URLSearchParams(location.search);
  const sharedText = qs.get('shared_text') || qs.get('text') || '';
  if (sharedText) {
    switchTab('entries', document.getElementById('bnavEntry'));
    const amtMatch = sharedText.match(/[\d,]+(?:\.\d+)?/);
    if (amtMatch) {
      const inp = document.getElementById('amount');
      if (inp) inp.value = amtMatch[0].replace(/,/g, '');
    }
    history.replaceState({}, '', '/');
  }
}

// Sync the notification/download reminder badge across bank switches
function _syncNotifDownloadBadge() {
  // The me-reminder bar is tied to the current bank's month-end status — no extra work needed
  // but we ensure the notif toggle reflects current state
  if (typeof initNotifUI === 'function') initNotifUI();
}

async function checkSplitFollowUps() {
  const now  = new Date();
  const data = await getData();
  const due  = [];
  data.filter(d => d.isGroup && d.persons).forEach(rec => {
    rec.persons.forEach((p, idx) => {
      if (!p.followUpDate) return;
      if (p.status === 'received' || p.status === 'waived' || p.status === 'cancelled') return;
      // Support both "YYYY-MM-DD" and "YYYY-MM-DDTHH:MM" formats
      const due_dt = new Date(p.followUpDate);
      const cmp    = isNaN(due_dt) ? p.followUpDate <= now.toISOString().slice(0,10) : due_dt <= now;
      if (cmp) due.push({ rec, idx, p });
    });
  });
  if (!due.length) return;
  // Show in-app reminder dialog
  showFollowUpReminderDialog(due);
}

function showFollowUpReminderDialog(due) {
  const modal = document.getElementById('followUpReminderModal');
  const body  = document.getElementById('followUpReminderBody');
  if (!modal || !body) return;

  body.innerHTML = due.map(({ rec, p }) => {
    const place = rec.merchant || rec.category;
    const date  = new Date(rec.date + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    return `<div style="padding:9px 0;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
      <div>
        <div style="font-weight:600;font-size:13px">${p.name}</div>
        <div style="font-size:10px;color:var(--muted)">${place} · ${date}</div>
      </div>
      <div style="font-family:'DM Mono',monospace;color:var(--orange);font-size:13px">${fmt(p.share)}</div>
    </div>`;
  }).join('');

  modal.classList.add('show');
}


// ── PWA Install ───────────────────────────────────────
let _pwaPrompt = null;

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  _pwaPrompt = e;
  const btn = document.getElementById('installPwaBtn');
  const note = document.getElementById('pwaManualNote');
  if (btn)  btn.style.display  = 'block';
  if (note) note.style.display = 'none';
});

window.addEventListener('appinstalled', () => {
  _pwaPrompt = null;
  const btn  = document.getElementById('installPwaBtn');
  const note = document.getElementById('pwaInstalledNote');
  const manual = document.getElementById('pwaManualNote');
  if (btn)    btn.style.display    = 'none';
  if (note)   note.style.display   = 'block';
  if (manual) manual.style.display = 'none';
  showToast('FinTracky installed! ✓', 'success');
});

async function installPWA() {
  if (_pwaPrompt) {
    _pwaPrompt.prompt();
    const { outcome } = await _pwaPrompt.userChoice;
    _pwaPrompt = null;
    if (outcome === 'accepted') showToast('Installing FinTracky…', 'success');
  } else {
    // iOS or already installed
    const btn    = document.getElementById('installPwaBtn');
    const manual = document.getElementById('pwaManualNote');
    if (btn)    btn.style.display    = 'none';
    if (manual) manual.style.display = 'block';
  }
}

// Update PWA install UI when security tab opened
function updatePwaInstallUI() {
  const btn     = document.getElementById('installPwaBtn');
  const installed = document.getElementById('pwaInstalledNote');
  const manual  = document.getElementById('pwaManualNote');
  if (!btn) return;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  if (isStandalone) {
    btn.style.display       = 'none';
    installed.style.display = 'block';
    manual.style.display    = 'none';
  } else if (_pwaPrompt) {
    btn.style.display       = 'block';
    installed.style.display = 'none';
    manual.style.display    = 'none';
  } else {
    btn.style.display       = 'none';
    installed.style.display = 'none';
    manual.style.display    = 'block';
  }
}

// ── Boot ──────────────────────────────────────────────

// ── Screen Orientation Lock ───────────────────────────
async function lockPortrait() {
  try {
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('portrait');
    }
  } catch (e) {
    // Not supported or not in fullscreen — CSS fallback handles it
  }
  // Show close button when running as installed PWA
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || 
                       window.navigator.standalone === true;
  const pwaBar = document.getElementById('lockPwaBar');
  if (pwaBar) pwaBar.style.display = isStandalone ? 'block' : 'none';
}

(function boot() {
  lockPortrait();
  applyTheme();
  registerSW();

  // Pot-strip edge fade: hide the "more to scroll" hint once the user has
  // reached the end (or if the strip doesn't overflow at all).
  function _updatePotStripFade(el) {
    if (!el) return;
    const atEnd = el.scrollWidth - el.scrollLeft <= el.clientWidth + 2;
    el.classList.toggle('at-end', atEnd);
  }
  document.addEventListener('scroll', e => {
    if (e.target.classList && e.target.classList.contains('pot-strip')) _updatePotStripFade(e.target);
  }, true);
  window._refreshPotStripFades = () => {
    document.querySelectorAll('.pot-strip').forEach(_updatePotStripFade);
  };
  window.addEventListener('resize', window._refreshPotStripFades);
  setTimeout(window._refreshPotStripFades, 500); // after first render settles

  if (!hasPinSet()) {
    // New user — boot bar will call showWelcomeIfNew() when ready
    // Do NOT call showSetup() here — welcome screen is the gate
    return;
  }

  // Returning user — personalise PIN screen sub-text
  getUserProfile().then(profile => {
    if (profile?.name) {
      const lockSub = document.getElementById('lockSub');
      if (lockSub) lockSub.textContent = 'Welcome back, ' + profile.name + '! Enter your PIN';
    }
  }).catch(() => {});
})();
