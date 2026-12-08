// js/stats.js — Stats: all-time view + per-month pie chart & summary
'use strict';

// Build month filter — uses dropdown bubble, not horizontal pills
async function buildStatsMonthFilter() {
  const data   = await getData();
  const months = [...new Set(data.map(d => {
    const dp = new Date(d.date + 'T00:00:00'); if (isNaN(dp)) return null;
    return `${dp.getFullYear()}-${String(dp.getMonth() + 1).padStart(2, '0')}`;
  }).filter(Boolean))].sort().reverse();

  const sel = document.getElementById('statsMonthFilter');
  // Preserve current selection BEFORE rebuilding
  const cur = sel.value || 'all';

  sel.innerHTML = '<option value="all">All Time</option>';
  months.forEach(m => {
    const [y, mo] = m.split('-');
    const op = document.createElement('option');
    op.value = m;
    op.textContent = new Date(y, mo - 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    sel.appendChild(op);
  });
  // Restore
  if (cur && months.includes(cur)) sel.value = cur;
  else sel.value = 'all';

  // Update picker button label
  _syncStatsMonthBtnLabel(sel.value, months);
}

function _syncStatsMonthBtnLabel(val, months) {
  const btn = document.getElementById('statsMonthPickerVal');
  if (!btn) return;
  if (!val || val === 'all') { btn.textContent = 'All Time'; return; }
  const [y, mo] = val.split('-');
  btn.textContent = new Date(y, mo - 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function openStatsMonthPicker() {
  const sel = document.getElementById('statsMonthFilter');
  const body = document.getElementById('statsMonthPickerBody');
  if (!body) return;

  const options = Array.from(sel.options);
  const current = sel.value;

  body.innerHTML = options.map(op => `
    <div onclick="selectStatsMonth('${op.value}')"
         style="padding:12px 16px;font-size:14px;border-bottom:1px solid var(--border);
                color:${op.value===current?'var(--accent)':'var(--text)'};
                font-weight:${op.value===current?700:400};
                background:${op.value===current?'rgba(240,192,20,.08)':'transparent'};
                cursor:pointer;display:flex;align-items:center;justify-content:space-between">
      ${op.textContent}
      ${op.value===current?'<i class="bi bi-check2" style="color:var(--accent)"></i>':''}
    </div>`).join('');

  document.getElementById('statsMonthPickerOverlay').classList.add('show');
}

function closeStatsMonthPicker() {
  document.getElementById('statsMonthPickerOverlay').classList.remove('show');
}

function selectStatsMonth(val) {
  closeStatsMonthPicker();
  const sel = document.getElementById('statsMonthFilter');
  sel.value = val;
  renderStats();
}

async function renderStats() {
  await buildStatsMonthFilter();

  const allData  = await getData();
  const monthSel = document.getElementById('statsMonthFilter').value;

  // Apply date range filter
  const data = monthSel === 'all' ? allData : allData.filter(d => {
    const dp = new Date(d.date + 'T00:00:00'); if (isNaN(dp)) return false;
    return `${dp.getFullYear()}-${String(dp.getMonth() + 1).padStart(2, '0')}` === monthSel;
  });

  // Update filter label
  const rangeLabel = document.getElementById('statsRangeLabel');
  rangeLabel.textContent = monthSel === 'all'
    ? 'Showing: All Time'
    : 'Showing: ' + new Date(monthSel.split('-')[0], monthSel.split('-')[1] - 1)
        .toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  let credit = 0, debit = 0, reimbursed = 0;
  const catTotals = {}, dayCounts = {}, mTotals = {}, mTx = {};

  data.forEach(d => {
    if (d.isTransfer && !d.isInterAccountTransfer) return; // self pot-transfer, not real income/expense
    const a = Number(d.amount);
    if (d.type === 'credit') {
      credit += a;
    } else {
      debit += a;
      if (d.isGroup && d.reimbursedTotal) reimbursed += d.reimbursedTotal;
      const top = d.category.split(' › ')[0];
      catTotals[top]    = (catTotals[top] || 0) + a;
      dayCounts[d.date] = (dayCounts[d.date] || 0) + a;
      if (d.merchant) {
        // Case-insensitive grouping — "Apple" and "apple" are the same merchant
        const mKey = d.merchant.trim().toLowerCase();
        mTotals[mKey] = (mTotals[mKey] || 0) + a;
        if (!mTx[mKey]) { mTx[mKey] = []; mTx[mKey]._label = d.merchant.trim(); }
        mTx[mKey].push(d);
      }
    }
  });

  const effDebit = debit - reimbursed;
  let topCat = '—', topCatAmt = 0;
  Object.entries(catTotals).forEach(([c, v]) => { if (v > topCatAmt) { topCatAmt = v; topCat = c; } });
  let bigDay = '—', bigDayAmt = 0;
  Object.entries(dayCounts).forEach(([d, v]) => { if (v > bigDayAmt) { bigDayAmt = v; bigDay = d; } });
  const recTotal = data.filter(d => d.recurring && d.type === 'debit').reduce((a, d) => a + Number(d.amount), 0);
  const days     = new Set(data.filter(d => d.type === 'debit').map(d => d.date)).size;
  const savings  = credit > 0 ? ((credit - effDebit) / credit * 100) : 0;
  const bigDayFmt = bigDay !== '—'
    ? new Date(bigDay + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
    : '—';
  const pendingReim = data
    .filter(d => d.isGroup && d.persons && d.persons.some(p => !p.reimbursed))
    .reduce((s, d) => s + d.persons.filter(p => !p.reimbursed).reduce((ss, p) => ss + p.share, 0), 0);

  // ── Income / Expense summary at top ──
  const incomeEl = document.getElementById('statsSummaryIncome');
  const ob       = await getOpeningBalance();
  const obOnline = ob ? Number(ob.online !== undefined ? ob.online : (ob.amount || 0)) : 0;
  const obCash   = ob ? Number(ob.cash   !== undefined ? ob.cash   : 0) : 0;
  const obTotal  = obOnline + obCash;
  const trueNet  = obTotal + credit - effDebit;
  const savWithOB = (obTotal + credit) > 0 ? (trueNet / (obTotal + credit) * 100) : savings;

  if (incomeEl) {
    // Trend granularity adapts to the active filter:
    // - "All Time" → last 6 months, one bar per month
    // - a specific month → that month broken into weeks (Wk1..Wk5), one bar per week
    const isAllTime = monthSel === 'all';
    const catTrend = {}; // { catName: {periodKey: amount} }
    let trendPeriods = [];

    if (isAllTime) {
      const tn = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(tn.getFullYear(), tn.getMonth() - i, 1);
        trendPeriods.push({ key: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`, label: d.toLocaleDateString('en-IN',{month:'short'}) });
      }
      allData.forEach(d => {
        if (d.type !== 'debit') return;
        if (d.isTransfer && !d.isInterAccountTransfer) return;
        const dp = new Date(d.date + 'T00:00:00'); if (isNaN(dp)) return;
        const pk = `${dp.getFullYear()}-${String(dp.getMonth()+1).padStart(2,'0')}`;
        const top = d.category.split(' › ')[0];
        if (!catTrend[top]) catTrend[top] = {};
        catTrend[top][pk] = (catTrend[top][pk] || 0) + Number(d.amount);
      });
    } else {
      const [yy, mm] = monthSel.split('-').map(Number);
      const daysInMonth = new Date(yy, mm, 0).getDate();
      const weekCount = Math.ceil(daysInMonth / 7);
      for (let w = 0; w < weekCount; w++) {
        const startDay = w * 7 + 1;
        const endDay   = Math.min(startDay + 6, daysInMonth);
        trendPeriods.push({ key: `w${w}`, label: `Wk${w+1}`, startDay, endDay });
      }
      data.forEach(d => { // `data` here is already filtered to monthSel
        if (d.type !== 'debit') return;
        if (d.isTransfer && !d.isInterAccountTransfer) return;
        const dp = new Date(d.date + 'T00:00:00'); if (isNaN(dp)) return;
        const w = Math.min(Math.floor((dp.getDate() - 1) / 7), weekCount - 1);
        const pk = `w${w}`;
        const top = d.category.split(' › ')[0];
        if (!catTrend[top]) catTrend[top] = {};
        catTrend[top][pk] = (catTrend[top][pk] || 0) + Number(d.amount);
      });
    }
    window._catTrend = { mode: isAllTime ? 'month' : 'week', periods: trendPeriods, byCat: catTrend };

    // Build category breakdown rows for income and expense
    function catRows(catObj, total, colorVar, trendable) {
      return Object.entries(catObj).sort((a,b) => b[1]-a[1]).map(([cat, amt], i) => {
        const pct = total > 0 ? ((amt/total)*100).toFixed(1) : 0;
        const bw  = total > 0 ? ((amt/total)*100).toFixed(0) : 0;
        const safeCat = cat.replace(/\\/g,'\\\\').replace(/'/g,"\\'");
        const drillId = `ctd_${trendable ? 'e' : 'i'}${i}`;
        return `<div class="s-row"${trendable ? ` onclick="toggleCatTrend('${drillId}','${safeCat}')" style="cursor:pointer"` : ''}>
          <span class="s-cat">${cat}${trendable ? ' <i class="bi bi-graph-up" style="font-size:9px;color:var(--muted)"></i>' : ''}</span>
          <span class="s-amt" style="color:${colorVar}">${fmt(amt)} <small style="color:var(--muted);font-size:9px">${pct}%</small></span>
        </div>
        <div class="s-bar" style="width:${bw}%;background:${colorVar};opacity:.3"></div>
        ${trendable ? `<div class="merch-drill" id="${drillId}"></div>` : ''}`;
      }).join('');
    }

    incomeEl.innerHTML = `
      <div class="sum-grid" style="margin-bottom:12px">
        <div>
          <div class="sum-ttl green">Total Income — ${fmt(credit)}</div>
          ${credit ? catRows(Object.fromEntries(
            data.filter(d=>d.type==='credit').reduce((m,d)=>{
              const k=d.category; m.set(k,(m.get(k)||0)+Number(d.amount)); return m;
            }, new Map())
          ), credit, 'var(--green)') : '<p style="font-size:11px;color:var(--muted);padding:7px 0">No income data</p>'}
        </div>
        <div>
          <div class="sum-ttl red">Total Expense — ${fmt(debit)}</div>
          ${debit ? catRows(catTotals, debit, 'var(--red)', true) : '<p style="font-size:11px;color:var(--muted);padding:7px 0">No expense data</p>'}
          ${reimbursed > 0 ? `<div style="font-size:10px;color:var(--teal);margin-top:6px;padding-top:6px;border-top:1px solid var(--border)"><i class="bi bi-arrow-return-left"></i> ${fmt(reimbursed)} reimbursed — net expense ${fmt(effDebit)}</div>` : ''}
        </div>
      </div>
      <div class="s-row" style="border-top:1px solid var(--border);padding-top:10px">
        <span style="font-weight:700">Net Balance</span>
        <span class="s-amt" style="font-size:15px;color:${trueNet>=0?'var(--accent)':'var(--red)'}">${fmt(trueNet)}</span>
      </div>
      ${obTotal > 0 ? `<div style="font-size:10px;color:var(--muted);margin-top:3px">Opening balance: ${fmt(obTotal)} included</div>` : ''}
      <div class="s-row" style="margin-top:4px">
        <span style="color:var(--muted);font-size:11px">Savings Rate</span>
        <span style="font-size:11px;color:${savWithOB>=0?'var(--green)':'var(--red)'}">${savWithOB.toFixed(1)}%</span>
      </div>`;
  }

  document.getElementById('statsGrid').innerHTML = [
    { val: `${days > 0 ? fmt(effDebit / days) : fmt(0)}`, lbl: 'Daily Avg Expense',  color: 'var(--purple)' },
    { val: `${savWithOB.toFixed(1)}%`,                    lbl: 'Savings Rate',        color: savWithOB >= 0 ? 'var(--green)' : 'var(--red)' },
    { val: `${fmt(recTotal)}`,                            lbl: 'Recurring Spend',     color: 'var(--purple)' },
    { val: topCat,                                        lbl: 'Top Category',        color: 'var(--orange)' },
    { val: bigDayFmt,                                     lbl: 'Highest Spend Day',   color: 'var(--red)'    },
    { val: `${fmt(pendingReim)}`,                         lbl: 'Pending Reimb.',      color: 'var(--teal)'   },
  ].map(s => `<div class="stat-card"><div class="stat-val" style="color:${s.color}">${s.val}</div><div class="stat-lbl">${s.lbl}</div></div>`).join('');

  renderMonthChart(allData); // chart always shows last 6 months regardless of filter
  renderCalendar(allData);   // pass data directly — avoids a second async IDB fetch

  // Top merchants with inline drill-down
  const topM = Object.entries(mTotals).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const mEl  = document.getElementById('merchantStats');
  if (!topM.length) {
    mEl.innerHTML = '<p style="font-size:11px;color:var(--muted)">No merchant data yet</p>';
  } else {
    mEl.innerHTML = topM.map(([mKey, v], i) => {
      const label = (mTx[mKey]?._label) || mKey;
      const safeKey = mKey.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      return `<div class="merch-row" onclick="toggleMerchDrill('md${i}','${safeKey}')">
         <span style="color:var(--text2)">${label} <i class="bi bi-chevron-down" style="font-size:9px;color:var(--muted)"></i></span>
         <span style="font-family:'DM Mono',monospace;color:var(--red)">${fmt(v)}</span>
       </div>
       <div class="merch-drill" id="md${i}"></div>`;
    }).join('');
  }

  window._mTx = mTx;
  // summaryForStats removed from stats view (data shown via statsSummaryIncome)
  // buildSummaryHTML still used by printReport for PDF generation
}

function toggleCatTrend(elId, catName) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (el.classList.contains('open')) { el.classList.remove('open'); el.innerHTML = ''; return; }
  el.classList.add('open');
  const trend = window._catTrend || { mode: 'month', periods: [], byCat: {} };
  const byPeriod = trend.byCat[catName] || {};
  const maxVal = Math.max(...trend.periods.map(p => byPeriod[p.key] || 0), 1);
  const bars = trend.periods.map(p => {
    const v = byPeriod[p.key] || 0;
    const h = Math.round((v / maxVal) * 48);
    const title = trend.mode === 'week' ? `${p.label} (day ${p.startDay}-${p.endDay}): ${fmt(v)}` : `${p.label}: ${fmt(v)}`;
    return `<div class="bar-col">
      <div class="bar-stack" style="height:${Math.max(h,3)}px">
        <div class="bar-exp" style="height:${Math.max(h,3)}px" title="${title}"></div>
      </div>
      <div class="bar-lbl">${p.label}</div>
    </div>`;
  }).join('');
  const heading = trend.mode === 'week' ? 'This month by week' : '6-month trend';
  el.innerHTML =
    `<div style="font-size:10px;color:var(--muted);margin-bottom:6px">${heading} · <b>${catName}</b></div>
     <div class="bar-chart" style="height:60px;gap:6px">${bars}</div>`;
}

function toggleMerchDrill(elId, merchantKey) {
  const el = document.getElementById(elId);
  if (el.classList.contains('open')) { el.classList.remove('open'); el.innerHTML = ''; return; }
  el.classList.add('open');
  const txs = (window._mTx || {})[merchantKey] || [];
  const label = txs._label || merchantKey;
  if (!txs.length) { el.innerHTML = '<p style="color:var(--muted)">No data</p>'; return; }
  const total = txs.reduce((s, d) => s + Number(d.amount), 0);
  el.innerHTML =
    `<div style="font-size:10px;color:var(--muted);margin-bottom:4px">${txs.length} transaction${txs.length !== 1 ? 's' : ''} · <b>${label}</b> · Total: ${fmt(total)}</div>` +
    txs.slice(0, 8).map(d =>
      `<div class="merch-drill-row">
         <span>${new Date(d.date + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })}</span>
         <span>${d.category}</span>
         <span style="font-family:'DM Mono',monospace;color:var(--red)">${fmt(d.amount)}</span>
       </div>`
    ).join('') +
    (txs.length > 8 ? `<div style="font-size:10px;color:var(--muted);margin-top:3px">+${txs.length - 8} more</div>` : '');
}

function renderMonthChart(data) {
  const months = [], now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString('en-IN', { month: 'short' }) });
  }
  const inc = {}, exp = {};
  data.forEach(d => {
    if (d.isTransfer && !d.isInterAccountTransfer) return; // self pot-transfer, not real income/expense
    const dp = new Date(d.date + 'T00:00:00'); if (isNaN(dp)) return;
    const k  = `${dp.getFullYear()}-${String(dp.getMonth() + 1).padStart(2, '0')}`;
    if (d.type === 'credit') inc[k] = (inc[k] || 0) + Number(d.amount);
    else                     exp[k] = (exp[k] || 0) + Number(d.amount);
  });
  const maxVal = Math.max(...months.map(m => Math.max(inc[m.key] || 0, exp[m.key] || 0)), 1);
  document.getElementById('monthChart').innerHTML = months.map(m => {
    const iv = inc[m.key] || 0, ev = exp[m.key] || 0;
    const ih = Math.round((iv / maxVal) * 72), eh = Math.round((ev / maxVal) * 72);
    return `
      <div class="bar-col">
        <div class="bar-stack" style="height:${Math.max(ih, eh, 4)}px">
          ${ih ? `<div class="bar-inc" style="height:${ih}px" title="Income ${fmt(iv)}"></div>`   : ''}
          ${eh ? `<div class="bar-exp" style="height:${eh}px" title="Expense ${fmt(ev)}"></div>` : ''}
        </div>
        <div class="bar-lbl">${m.label}</div>
      </div>`;
  }).join('');
}

function buildSummaryHTML(rawData) {
  const data = rawData || [];
  let credit = 0, debit = 0; const cc = {}, dc = {};
  data.forEach(d => {
    if (d.isTransfer && !d.isInterAccountTransfer) return; // self pot-transfer, not real income/expense
    if (d.type === 'credit') { credit += Number(d.amount); cc[d.category] = (cc[d.category] || 0) + Number(d.amount); }
    else                     { debit  += Number(d.amount); dc[d.category] = (dc[d.category] || 0) + Number(d.amount); }
  });

  function section(label, total, catObj, cls, barColor) {
    if (!total) return `<div><div class="sum-ttl ${cls}">${label} — ${S()}0</div><p style="font-size:11px;color:var(--muted);padding:7px 0">No data</p></div>`;
    const sorted = Object.entries(catObj).sort((a, b) => b[1] - a[1]);
    const max    = sorted[0][1] || 1;
    let h = `<div><div class="sum-ttl ${cls}">${label} — ${fmt(total)}</div>`;
    sorted.forEach(([cat, amt]) => {
      const pct = ((amt / total) * 100).toFixed(1);
      const bw  = ((amt / max) * 100).toFixed(0);
      h += `<div class="s-row">
              <span class="s-cat">${cat}</span>
              <span class="s-amt" style="color:${cls === 'green' ? 'var(--green)' : 'var(--red)'}">
                ${fmt(amt)}
                <small style="color:var(--muted);font-size:9px" title="${pct}% of total">&nbsp;${pct}%</small>
              </span>
            </div>
            <div class="s-bar" style="width:${bw}%;background:${barColor};opacity:.35"></div>`;
    });
    return h + '</div>';
  }

  const net = credit - debit; // display net from transactions (OB shown separately)
  return `
    <div class="sum-grid">
      ${section('Total Income',  credit, cc, 'green', 'var(--green)')}
      ${section('Total Expense', debit,  dc, 'red',   'var(--red)')}
    </div>
    <div class="s-row" style="border-top:1px solid var(--border);padding-top:11px;margin-top:3px">
      <span style="font-weight:600">Net Balance</span>
      <span class="s-amt" style="font-size:15px;color:${net >= 0 ? 'var(--accent)' : 'var(--red)'}">
        ${fmt(net)}
      </span>
    </div>
    <div class="s-row">
      <span style="color:var(--muted);font-size:11px">Savings Rate</span>
      <span style="color:var(--muted);font-size:11px">${credit > 0 ? ((credit - debit) / credit * 100).toFixed(1) : 0}%</span>
    </div>`;
}


function setStatsPillMonth(el) {
  // Set hidden select value FIRST so renderStats reads the correct month
  const val = el.dataset.val;
  document.getElementById('statsMonthFilter').value = val;
  // Then update pill highlight
  document.querySelectorAll('#statsMonthPills .filter-pill').forEach(p => p.classList.remove('active'));
  el.classList.add('active');
  renderStats();
}

// ── Transaction Calendar ─────────────────────────────────────────
let _calYear  = new Date().getFullYear();
let _calMonth = new Date().getMonth(); // 0-based
let _calData  = null; // cached for drill-down

function shiftCalMonth(delta) {
  _calMonth += delta;
  if (_calMonth > 11) { _calMonth = 0; _calYear++; }
  if (_calMonth < 0)  { _calMonth = 11; _calYear--; }
  // Re-fetch when navigating so we always have all data
  renderCalendar();
}

// Accept pre-fetched data (from renderStats) or fetch independently (month nav)
async function renderCalendar(preloadedData) {
  if (!preloadedData) {
    // Called from shiftCalMonth or standalone — fetch fresh
    _calYear  = _calYear  || new Date().getFullYear();
    _calMonth = (_calMonth !== undefined && _calMonth !== null) ? _calMonth : new Date().getMonth();
    _calData  = await getData();
  } else {
    // Called from renderStats with already-loaded data — use it directly, no second fetch
    _calYear  = new Date().getFullYear();
    _calMonth = new Date().getMonth();
    _calData  = preloadedData;
  }
  _renderCalendar();
}

function _renderCalendar() {
  const data = _calData || [];
  const cal  = document.getElementById('statsCalendar');
  const lbl  = document.getElementById('calMonthLabel');
  const drill = document.getElementById('calDayDrill');
  if (!cal) return;

  if (drill) { drill.style.display = 'none'; drill.innerHTML = ''; }

  const monthStr = new Date(_calYear, _calMonth, 1)
    .toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  if (lbl) lbl.textContent = monthStr;

  // Build day-indexed totals for this month
  const ym     = `${_calYear}-${String(_calMonth + 1).padStart(2, '0')}`;
  const dayInc = {}, dayExp = {};
  data.forEach(d => {
    if (!d.date.startsWith(ym)) return;
    // Calendar shows ALL financial activity — including same-account transfers —
    // so every day that had any money movement is visible, even if they net to 0.
    const day = parseInt(d.date.slice(8), 10);
    if (d.type === 'credit') dayInc[day] = (dayInc[day] || 0) + Number(d.amount);
    else                     dayExp[day] = (dayExp[day] || 0) + Number(d.amount);
  });

  const firstDay = new Date(_calYear, _calMonth, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(_calYear, _calMonth + 1, 0).getDate();
  const today = new Date();
  const isCurrentMonth = today.getFullYear() === _calYear && today.getMonth() === _calMonth;

  // Header
  const hdr = ['Su','Mo','Tu','We','Th','Fr','Sa'];
  let html = `<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center">`;
  hdr.forEach(h => {
    html += `<div style="font-size:9px;font-weight:700;color:var(--muted);padding:2px 0">${h}</div>`;
  });

  // Empty cells before first day
  for (let i = 0; i < firstDay; i++) {
    html += `<div></div>`;
  }

  const S = typeof window.S === 'function' ? window.S() : '₹';
  for (let d = 1; d <= daysInMonth; d++) {
    const inc   = dayInc[d] || 0;
    const exp   = dayExp[d] || 0;
    const hasAny = inc > 0 || exp > 0;
    const isToday = isCurrentMonth && today.getDate() === d;

    // Format compact: e.g. 1.2k or 500
    function compact(n) {
      if (!n) return '';
      return n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : Math.round(n).toString();
    }

    html += `
      <div onclick="showCalDayDrill(${d})"
           style="border-radius:7px;padding:3px 2px;cursor:${hasAny?'pointer':'default'};
                  border:${isToday?'1.5px solid var(--accent)':'1px solid transparent'};
                  background:${hasAny?'var(--surface2)':'transparent'};
                  transition:background .1s">
        <div style="font-size:10px;font-weight:${isToday?700:400};color:${isToday?'var(--accent)':'var(--text2)'};margin-bottom:2px">${d}</div>
        ${inc > 0 ? `<div style="font-size:8px;color:var(--green);font-family:'DM Mono',monospace;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${compact(inc)}</div>` : '<div style="height:12px"></div>'}
        ${exp > 0 ? `<div style="font-size:8px;color:var(--red);font-family:'DM Mono',monospace;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${compact(exp)}</div>` : ''}
      </div>`;
  }
  html += `</div>`;

  // Legend
  html += `<div style="display:flex;gap:14px;margin-top:7px;font-size:10px;color:var(--muted)">
    <span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:var(--green);margin-right:4px;opacity:.8"></span>Income</span>
    <span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:var(--red);margin-right:4px;opacity:.8"></span>Expense</span>
  </div>`;

  cal.innerHTML = html;
  cal._dayInc = dayInc;
  cal._dayExp = dayExp;
}

function showCalDayDrill(day) {
  const drill = document.getElementById('calDayDrill');
  const cal   = document.getElementById('statsCalendar');
  if (!drill || !cal) return;

  const inc = (cal._dayInc || {})[day] || 0;
  const exp = (cal._dayExp || {})[day] || 0;
  if (!inc && !exp) { drill.style.display = 'none'; return; }

  const dateStr = `${_calYear}-${String(_calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const fmtDate = new Date(dateStr + 'T00:00:00')
    .toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short', year:'numeric' });

  const txs = (_calData || []).filter(d => d.date === dateStr).sort((a, b) => (b.entryOrder || 0) - (a.entryOrder || 0));

  let html = `<div style="font-weight:700;font-size:12px;margin-bottom:7px">${fmtDate}</div>`;
  if (inc) html += `<div style="font-size:11px;color:var(--green);margin-bottom:3px">↑ Income: ${fmt(inc)}</div>`;
  if (exp) html += `<div style="font-size:11px;color:var(--red);margin-bottom:7px">↓ Expense: ${fmt(exp)}</div>`;

  txs.forEach(d => {
    const sign  = d.type === 'credit' ? '+' : '-';
    const color = d.type === 'credit' ? 'var(--green)' : 'var(--red)';
    const who   = d.merchant ? ` · ${d.merchant}` : '';
    html += `
      <div style="display:flex;justify-content:space-between;align-items:center;
                  padding:5px 0;border-bottom:1px solid var(--border);font-size:11px">
        <div>
          <span style="color:var(--text2)">${d.category}</span>
          <span style="color:var(--muted);font-size:9px">${who}</span>
        </div>
        <span style="font-family:'DM Mono',monospace;color:${color}">${sign}${fmt(Number(d.amount))}</span>
      </div>`;
  });

  html += `<div style="font-size:10px;color:var(--blue);text-align:right;margin-top:7px;cursor:pointer"
                onclick="document.getElementById('calDayDrill').style.display='none'">
             Close ✕
           </div>`;

  drill.innerHTML = html;
  drill.style.display = 'block';
  drill.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
