// js/networth.js — Net Worth Tracker
// Encrypted in IDB (same model as transactions), with:
//   - Manual assets & liabilities
//   - Auto-linked loan liabilities from EMI entries
//   - Monthly snapshots for trend tracking
'use strict';

// Storage keys are per-account (matching Opening Balance's pattern) — each
// bank/account tracks its own assets & liabilities, not one shared total.
// Uses the same shared resolver as everywhere else so "the active account
// is 'all'" resolves identically across the whole app.
function _nwKey() {
  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId() : 'default';
  return 'fl_networth_' + acctId;
}
function _nwSnapshotKey() {
  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId() : 'default';
  return 'fl_nw_snapshots_' + acctId;
}

// ── Storage (encrypted IDB) ──────────────────────────
async function _nwLoad() {
  try {
    let raw = await IDB.get(_nwKey());
    if (!raw && _nwKey() === 'fl_networth_default') {
      // Migrate from the old single shared key, so existing users don't
      // lose data they already entered before this became per-account.
      raw = await IDB.get('fl_networth');
      if (raw) await IDB.set(_nwKey(), raw);
    }
    if (!raw || !STATE.cryptoKey) return { assets: [], liabilities: [] };
    const { iv, ct } = raw;
    return JSON.parse(await CR.decrypt(iv, ct, STATE.cryptoKey));
  } catch { return { assets: [], liabilities: [] }; }
}

async function _nwSave(nw) {
  if (!STATE.cryptoKey) return;
  const enc = await CR.encrypt(JSON.stringify(nw), STATE.cryptoKey);
  await IDB.set(_nwKey(), enc);
}

async function _snapshotsLoad() {
  try {
    let raw = await IDB.get(_nwSnapshotKey());
    if (!raw && _nwSnapshotKey() === 'fl_nw_snapshots_default') {
      raw = await IDB.get('fl_nw_snapshots');
      if (raw) await IDB.set(_nwSnapshotKey(), raw);
    }
    if (!raw || !STATE.cryptoKey) return [];
    const { iv, ct } = raw;
    return JSON.parse(await CR.decrypt(iv, ct, STATE.cryptoKey));
  } catch { return []; }
}

async function _snapshotsSave(snaps) {
  if (!STATE.cryptoKey) return;
  const enc = await CR.encrypt(JSON.stringify(snaps), STATE.cryptoKey);
  await IDB.set(_nwSnapshotKey(), enc);
}

// ── Auto-link: calculate loan outstanding from EMI entries ──
async function _calcLinkedLiabilities() {
  const data = await getData(); // current account only — matches the rest of Net Worth being per-account
  const emiEntries = data.filter(d =>
    d.type === 'debit' &&
    d.category && d.category.toLowerCase().includes('emi')
  );

  // Group by the specific loan (its category sub-level, e.g. "Car Loan" vs
  // "Home Loan") rather than merchant/note — those are usually left blank
  // for EMI entries, which previously merged every loan into one generic
  // "Loan EMI" bucket regardless of which loan it actually was.
  const loanMap = {};
  emiEntries.forEach(d => {
    const catParts = (d.category || '').split(' › ').map(s => s.trim()).filter(Boolean);
    const name = catParts[1] || d.merchant || d.note || catParts[0] || 'Loan EMI';
    if (!loanMap[name]) loanMap[name] = { total: 0, count: 0, lastDate: '' };
    loanMap[name].total += Number(d.amount);
    loanMap[name].count++;
    if (d.date > loanMap[name].lastDate) loanMap[name].lastDate = d.date;
  });

  return Object.entries(loanMap).map(([name, info]) => ({
    name,
    paidSoFar: info.total,
    count:     info.count,
    lastDate:  info.lastDate,
    linked:    true, // auto-linked — not editable directly
  }));
}

// ── Monthly snapshot ──────────────────────────────────
async function takeNwSnapshot() {
  const nw       = await _nwLoad();
  const linked   = await _calcLinkedLiabilities();
  const todayKey = new Date().toISOString().slice(0, 7); // YYYY-MM

  const totalA  = nw.assets.reduce((s, i) => s + Number(i.value || 0), 0);
  const totalML = nw.liabilities.reduce((s, i) => s + Number(i.value || 0), 0);
  const totalLL = linked.reduce((s, i) => s + Number(i.paidSoFar || 0), 0); // paid = already spent
  // Net = assets - (manual liabilities). Linked EMIs are money already paid out, not outstanding debt.
  const netWorth = totalA - totalML;

  const snaps = await _snapshotsLoad();
  const existing = snaps.findIndex(s => s.month === todayKey);
  const snap = { month: todayKey, net: netWorth, assets: totalA, liabilities: totalML };
  if (existing >= 0) snaps[existing] = snap; else snaps.push(snap);
  snaps.sort((a, b) => a.month.localeCompare(b.month));
  await _snapshotsSave(snaps);
}

// ── Render ────────────────────────────────────────────
async function renderNetWorth() {
  const panel = document.getElementById('netWorthPanel');
  if (!panel) return;

  const [nw, linked, snaps] = await Promise.all([
    _nwLoad(), _calcLinkedLiabilities(), _snapshotsLoad()
  ]);

  const totalA  = nw.assets.reduce((s, i) => s + Number(i.value || 0), 0);
  const totalL  = nw.liabilities.reduce((s, i) => s + Number(i.value || 0), 0);
  const net     = totalA - totalL;
  const sign    = net >= 0 ? '+' : '';
  const netCol  = net >= 0 ? 'var(--green)' : 'var(--red)';

  // Trend: last net vs current net
  let trendHtml = '';
  if (snaps.length >= 2) {
    const prev = snaps[snaps.length - 2].net;
    const diff = net - prev;
    const col  = diff >= 0 ? 'nw-trend-up' : 'nw-trend-down';
    const arr  = diff >= 0 ? '↑' : '↓';
    trendHtml  = `<div class="nw-trend ${col}">${arr} ${fmt(Math.abs(diff))} vs last month</div>`;
  }

  // Snapshot mini chart (last 6 months)
  let chartHtml = '';
  if (snaps.length >= 2) {
    const recent = snaps.slice(-6);
    const maxAbs = Math.max(...recent.map(s => Math.abs(s.net)), 1);
    chartHtml = `
      <div class="nw-chart-block">
        <div class="nw-chart-label">Net Worth Trend</div>
        <div class="nw-chart">
          ${recent.map(s => {
            const h    = Math.round((Math.abs(s.net) / maxAbs) * 44) + 4;
            const col  = s.net >= 0 ? 'nw-bar-pos' : 'nw-bar-neg';
            const lbl  = s.month.slice(5); // MM
            return `<div class="nw-chart-col">
              <div class="nw-chart-bar ${col}" style="height:${h}px"></div>
              <div class="nw-chart-lbl">${lbl}</div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
  }

  // Linked EMI section
  const linkedHtml = linked.length ? `
    <div class="nw-linked-block">
      <div class="nw-section-hdr nw-hdr-blue">Auto-linked EMIs <span class="nw-hdr-note">(paid so far)</span></div>
      ${linked.map(l => `
        <div class="nw-row">
          <span class="nw-row-name">${l.name} <span class="nw-row-count">(${l.count} payments)</span></span>
          <span class="nw-row-amt nw-amt-blue">${fmt(l.paidSoFar)}</span>
        </div>`).join('')}
    </div>` : '';

  panel.innerHTML = `
    <div class="nw-header">
      <div class="card-title" style="margin:0"><i class="bi bi-bank2"></i> Net Worth</div>
      <button class="nw-edit-btn" onclick="openNwEditor()">
        <i class="bi bi-pencil-fill"></i> Edit
      </button>
    </div>
    <div class="nw-hero">
      <div class="nw-hero-label">NET WORTH</div>
      <div class="nw-hero-amount ${net >= 0 ? 'nw-amt-pos' : 'nw-amt-neg'}">${sign}${fmt(net)}</div>
      ${trendHtml}
    </div>
    <div class="nw-split-grid">
      <div class="nw-split-card nw-split-asset">
        <div class="nw-split-label">ASSETS</div>
        <div class="nw-split-val">${fmt(totalA)}</div>
      </div>
      <div class="nw-split-card nw-split-liab">
        <div class="nw-split-label">LIABILITIES</div>
        <div class="nw-split-val">${fmt(totalL)}</div>
      </div>
    </div>
    ${chartHtml}
    ${_nwBreakdown('Assets', nw.assets, 'asset')}
    ${_nwBreakdown('Liabilities', nw.liabilities, 'liability')}
    ${linkedHtml}
    ${!nw.assets.length && !nw.liabilities.length
      ? `<div class="nw-empty-hint">Tap <b>Edit</b> to add your assets &amp; liabilities</div>` : ''}
  `;
}

function _nwBreakdown(title, items, kind) {
  if (!items.length) return '';
  const hdrCls = kind === 'asset' ? 'nw-hdr-green' : 'nw-hdr-red';
  const amtCls = kind === 'asset' ? 'nw-amt-green' : 'nw-amt-red';
  return `
    <div class="nw-breakdown-block">
      <div class="nw-section-hdr ${hdrCls}">${title}</div>
      ${items.map(i => `
        <div class="nw-row">
          <span class="nw-row-name">${i.name}</span>
          <span class="nw-row-amt ${amtCls}">${fmt(Number(i.value||0))}</span>
        </div>`).join('')}
    </div>`;
}

// ── Editor ────────────────────────────────────────────
let _nwDraft = null;

async function openNwEditor() {
  _nwDraft = await _nwLoad();
  const modal = document.getElementById('netWorthModal');
  if (!modal) return;
  _renderNwEditor();
  modal.classList.add('show');
}
function closeNwEditor() {
  _nwDraft = null;
  const m = document.getElementById('netWorthModal');
  if (m) m.classList.remove('show');
}

function _renderNwEditor() {
  const body = document.getElementById('nwEditorBody');
  if (!body || !_nwDraft) return;

  const section = (title, items, kind) => {
    const color = kind === 'asset' ? 'var(--green)' : 'var(--red)';
    const bg    = kind === 'asset' ? 'rgba(52,211,153,.06)' : 'rgba(248,113,113,.06)';
    const bdr   = kind === 'asset' ? 'rgba(52,211,153,.2)' : 'rgba(248,113,113,.2)';
    const total = items.reduce((s,i) => s + (parseFloat(i.value)||0), 0);
    return `
      <div style="background:${bg};border:1px solid ${bdr};border-radius:12px;padding:12px;margin-bottom:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <span style="font-size:11px;font-weight:700;color:${color};text-transform:uppercase;letter-spacing:.05em">${title}</span>
          <span style="font-size:12px;font-family:'DM Mono',monospace;color:${color}">${fmt(total)}</span>
        </div>
        ${items.map((it, i) => `
          <div style="display:flex;gap:8px;margin-bottom:8px;align-items:center">
            <input type="text" value="${(it.name||'').replace(/"/g,'&quot;')}" placeholder="Name (e.g. SBI FD)"
                   onchange="nwUpdate('${kind}',${i},'name',this.value)"
                   style="flex:2;min-width:0;box-sizing:border-box;padding:8px 10px;border-radius:8px;
                          border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px">
            <input type="number" value="${it.value||''}" placeholder="Amount" min="0" step="1"
                   onchange="nwUpdate('${kind}',${i},'value',this.value)"
                   style="width:100px;flex-shrink:0;box-sizing:border-box;padding:8px 10px;border-radius:8px;
                          border:1px solid var(--border);background:var(--surface);color:var(--text);
                          font-size:12px;font-family:'DM Mono',monospace">
            <button onclick="nwRemove('${kind}',${i})"
                    style="border:none;background:rgba(248,113,113,.12);color:var(--red);
                           border-radius:8px;padding:8px 10px;cursor:pointer;flex-shrink:0">
              <i class="bi bi-trash"></i>
            </button>
          </div>`).join('')}
        <button onclick="nwAdd('${kind}')"
                style="border:1px dashed var(--border);background:transparent;color:${color};
                       border-radius:8px;padding:8px;font-size:11px;cursor:pointer;width:100%;
                       display:flex;align-items:center;justify-content:center;gap:5px;margin-top:2px">
          <i class="bi bi-plus-circle"></i> Add ${kind === 'asset' ? 'Asset' : 'Liability'}
        </button>
      </div>`;
  };

  body.innerHTML =
    section('Assets', _nwDraft.assets, 'asset') +
    section('Liabilities', _nwDraft.liabilities, 'liability') +
    `<p style="font-size:10px;color:var(--muted);padding:4px 0;line-height:1.5">
       <i class="bi bi-info-circle"></i> Loan EMI totals from your transactions appear automatically below — no need to add them here.
     </p>`;
}


function nwUpdate(kind, idx, field, val) {
  if (!_nwDraft) return;
  const arr = kind === 'asset' ? _nwDraft.assets : _nwDraft.liabilities;
  if (arr[idx]) arr[idx][field] = field === 'value' ? (parseFloat(val) || 0) : val;
}
function nwAdd(kind) {
  if (!_nwDraft) return;
  const arr = kind === 'asset' ? _nwDraft.assets : _nwDraft.liabilities;
  arr.push({ name: '', value: 0 });
  _renderNwEditor();
}
function nwRemove(kind, idx) {
  if (!_nwDraft) return;
  const arr = kind === 'asset' ? _nwDraft.assets : _nwDraft.liabilities;
  arr.splice(idx, 1);
  _renderNwEditor();
}

async function saveNetWorth() {
  if (!_nwDraft) return;
  // Flush any still-focused input values
  document.querySelectorAll('#nwEditorBody input').forEach(inp => {
    inp.dispatchEvent(new Event('change'));
  });
  await _nwSave(_nwDraft);
  await takeNwSnapshot();
  _nwDraft = null;
  closeNwEditor();
  renderNetWorth();
  showToast('Net worth saved ✓', 'success');
}
