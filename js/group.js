// js/group.js — Group split with rich reimbursement status tracking
'use strict';

// Split status options
const SPLIT_STATUS = {
  pending:   { label: 'Not Yet Received',  color: 'var(--orange)', icon: 'bi-clock' },
  received:  { label: 'Received',          color: 'var(--green)',  icon: 'bi-check-circle-fill' },
  partial:   { label: 'Partially Settled', color: 'var(--blue)',   icon: 'bi-check-circle' },
  waived:    { label: 'Waived Off',        color: 'var(--purple)', icon: 'bi-x-circle' },
  cancelled: { label: 'Cancelled',         color: 'var(--red)',    icon: 'bi-slash-circle' },
};

function generateSplitRows() {
  const countEl = document.getElementById('splitCount');
  const count   = Math.max(1, Math.min(20, parseInt(countEl?.value) || 1));
  const total   = Number(document.getElementById('amount')?.value) || 0;
  const each    = total > 0 ? (total / (count + 1)).toFixed(2) : ''; // +1 for yourself

  // Clear existing rows
  const container = document.getElementById('personRows');
  container.innerHTML = '';

  for (let i = 1; i <= count; i++) {
    const id = 'pr_' + Date.now() + '_' + i;
    const div = document.createElement('div');
    div.className = 'person-row'; div.id = id;
    div.innerHTML = `
      <input type="text" placeholder="Person ${i}" value="Person ${i}"
             style="margin:0;flex:1" oninput="updateGrpSummary()">
      <input type="number" placeholder="${S()}0" min="0" step="0.01"
             value="${each}"
             oninput="updateGrpSummary()"
             style="margin:0;width:90px;font-family:'DM Mono',monospace">
      <button class="person-del"
              onclick="document.getElementById('${id}').remove();updateGrpSummary()" title="Remove">
        <i class="bi bi-x"></i>
      </button>`;
    container.appendChild(div);
    decoratePersonRow(div);
  }
  updateGrpSummary();
}

function addPerson(focus = true) {
  const id = 'pr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
  const div = document.createElement('div');
  div.className = 'person-row'; div.id = id;
  div.innerHTML = `
    <input type="text" placeholder="Name (e.g. Raj)" style="margin:0;flex:1" oninput="updateGrpSummary()">
    <input type="number" placeholder="${S()}0" min="0" step="0.01"
           oninput="updateGrpSummary()" style="margin:0;width:90px;font-family:'DM Mono',monospace">
    <button class="person-del"
            onclick="document.getElementById('${id}').remove();updateGrpSummary()" title="Remove">
      <i class="bi bi-x"></i>
    </button>`;
  document.getElementById('personRows').appendChild(div);
  // Only pop the keyboard when the person explicitly tapped "Add more" —
  // not when this row was auto-created by switching to Group Split, and
  // not while restoring persons during an edit.
  decoratePersonRow(div);
  if (focus) div.querySelector('input[type="text"]')?.focus();
  updateGrpSummary();
}

function updateGrpSummary() {
  const rows = document.querySelectorAll('#personRows .person-row');
  let partsTotal = 0;
  rows.forEach(r => { partsTotal += Number(r.querySelectorAll('input')[1]?.value || 0); });
  const total     = Number(document.getElementById('amount')?.value) || 0;
  const yourShare = Math.max(total - partsTotal, 0);
  const el = document.getElementById('grpSum');
  if (!el) return;
  if (!rows.length) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.innerHTML =
    `<b>Total you paid:</b> ${fmt(total)}<br>` +
    `<b>Friends' total:</b> ${fmt(partsTotal)}<br>` +
    `<b>Your share:</b> <span style="color:var(--accent)">${fmt(yourShare)}</span>`;
}

// A split is "locked" once any participant has moved past pending —
// i.e. money has actually started moving. Before that, everything
// (participants, shares, amount) is safe to edit freely.
function isGroupLocked(rec) {
  if (!rec || !rec.persons) return false;
  return rec.persons.some(p => (p.status || (p.reimbursed ? 'received' : 'pending')) !== 'pending');
}

async function saveGroup(dateVal, amt, merchant) {
  const rows    = document.querySelectorAll('#personRows .person-row');
  const persons = [];
  rows.forEach(r => {
    const name  = r.querySelectorAll('input')[0].value.trim();
    const share = Number(r.querySelectorAll('input')[1].value || 0);
    if (name && share > 0) persons.push({
      name, share,
      status:      'pending',
      followUpDate: null,
      reimbursed:  false,
    });
  });
  if (!persons.length) { showToast('Add at least one person with a share', 'error'); return; }
  if (persons.reduce((s, p) => s + p.share, 0) > amt + 0.005) { showToast("Shares can't add up to more than the amount", 'error'); return; }
  const names = persons.map(p => normName(p.name));
  if (new Set(names).size !== names.length) { showToast('The same person is listed twice', 'error'); return; }
  const _ppl = await getPeople();
  for (const p of persons) { const pr = await ensurePerson(p.name, _ppl); p.name = pr.name; p.personId = pr.id; p.payments = []; }
  await savePeople(_ppl);
  const _isCard = document.getElementById('paymentSub')?.value === 'Credit Card';
  const _cardId = _isCard ? STATE.selectedCreditCardId : null;

  const data = await getAllData();
  const editIdx = STATE.editIndex !== null ? data.findIndex(d => d.id === STATE.editIndex) : -1;

  if (editIdx !== -1) {
    // Editing an existing split — only allowed while nobody has settled yet.
    const existing = data[editIdx];
    if (isGroupLocked(existing)) {
      showToast('Split is locked — settlement already started. Update statuses from the Splits tab instead.', 'error');
      return;
    }
    data[editIdx] = {
      ...existing,
      date:     dateVal,
      amount:   amt.toFixed(2),
      category: getExpCat(),
      payment:  getPay(),
      note:     document.getElementById('note')?.value.trim() || '',
      merchant,
      account:  getSelectedTxAccount(),
      labels:   typeof getEntryLabels === 'function' ? getEntryLabels() : [],
      hasReceipt: !!(typeof STATE !== 'undefined' && STATE.pendingReceipt),
      persons,  // fresh participant list — safe, nothing settled yet
      creditCardId: _cardId, paidBy: 'me',
    };
    await saveData(data);
    if (STATE.pendingReceipt) {
      await saveReceipt(existing.id, STATE.pendingReceipt);
    } else if (STATE.pendingReceiptRemoved) {
      await deleteReceipt(existing.id);
    }
    STATE.editIndex = null;
    document.getElementById('editBanner').classList.remove('show');
    resetForm();
    await renderBalance();
    updateTxBadge();
    showToast('Group split updated', 'success');
    addLog('Edited group split ' + fmt(amt), '✏️');
    return;
  }

  const record = {
    id:              Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    date:            dateVal,
    amount:          amt.toFixed(2),
    category:        getExpCat(),
    payment:         getPay(),
    note:            document.getElementById('note')?.value.trim() || '',
    merchant,
    type:            'debit',
    recurring:       false,
    isGroup:         true,
    account:         getSelectedTxAccount(),
    labels:          typeof getEntryLabels === 'function' ? getEntryLabels() : [],
    hasReceipt:      !!(typeof STATE !== 'undefined' && STATE.pendingReceipt),
    persons,
    creditCardId: _cardId, paidBy: 'me',
    reimbursedTotal: 0,
    entryOrder:      Date.now(),
  };
  data.push(record);
  await saveData(data);
  if (STATE.pendingReceipt) await saveReceipt(record.id, STATE.pendingReceipt);
  resetForm();
  await renderBalance();
  updateTxBadge();
  showToast(`Group split saved — ${persons.length} person${persons.length > 1 ? 's' : ''} to reimburse`, 'success');
  addLog('Group expense ' + fmt(amt), '👥');
  STATE.merchantCache = [];
}

// ── Settle-up ─────────────────────────────────────────
let _settleView = 'person';

function setSettleView(view) {
  _settleView = view;
  const byPerson = document.getElementById('settleByPerson');
  const byPlace  = document.getElementById('settleByPlace');
  const activeStyle   = { color:'var(--accent)', borderColor:'var(--accent)', background:'rgba(240,192,64,.1)', fontWeight:'600' };
  const inactiveStyle = { color:'var(--muted)',  borderColor:'var(--border)',  background:'var(--surface2)',    fontWeight:'400' };
  if (byPerson) Object.assign(byPerson.style, view === 'person' ? activeStyle : inactiveStyle);
  if (byPlace)  Object.assign(byPlace.style,  view === 'place'  ? activeStyle : inactiveStyle);
  renderSettleUp();
}

async function renderSettleUp() {
  const data   = await getData();
  const groups = data.filter(d => d.isGroup && d.persons && d.persons.length);
  const el     = document.getElementById('settleUpList');
  if (!el) return;
  if (!groups.length) {
    el.innerHTML = '<p style="font-size:11px;color:var(--muted)">No group splits yet</p>';
    return;
  }
  if (_settleView === 'person') _renderByPerson(groups, el);
  else _renderByPlace(groups, el);
}

function _renderByPerson(groups, el) {
  const totals = {};
  groups.forEach(rec => {
    rec.persons.forEach((p, idx) => {
      if (!totals[p.name]) totals[p.name] = { pending: 0, received: 0, waived: 0, cancelled: 0, splits: [] };
      const t = totals[p.name];
      const status = p.status || (p.reimbursed ? 'received' : 'pending');
      if (status === 'received') {
        t.received += p.share;
      } else if (status === 'partial') {
        t.received += (p.partialReceived || 0);
        t.waived   += (p.partialWaived   || 0);
        t.pending  += Math.max(p.share - (p.partialReceived||0) - (p.partialWaived||0), 0);
      } else if (status === 'waived') {
        t.waived += p.share;
      } else if (status === 'cancelled') {
        t.cancelled += p.share;
      } else {
        t.pending += p.share;
      }
      t.splits.push({ rec, idx, p });
    });
  });

  el.innerHTML = Object.entries(totals)
    .sort((a, b) => b[1].pending - a[1].pending)
    .map(([name, t]) => _personCard(name, t)).join('');
}

function _personCard(name, t) {
  const drillId = 'su_' + name.replace(/\W/g, '_');
  const total   = t.pending + t.received + t.waived + t.cancelled;
  const color   = t.pending > 0 ? 'var(--orange)' : 'var(--green)';
  const pctR = total > 0 ? (t.received  / total * 100).toFixed(1) : 0;
  const pctP = total > 0 ? (t.pending   / total * 100).toFixed(1) : 0;
  const pctW = total > 0 ? (t.waived    / total * 100).toFixed(1) : 0;
  const pctC = total > 0 ? (t.cancelled / total * 100).toFixed(1) : 0;

  return `
    <div style="background:var(--surface2);border:1px solid var(--border);border-radius:10px;padding:12px 13px;margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span style="font-weight:600;font-size:13px">${escHtml(name)}</span>
        <span style="font-family:'DM Mono',monospace;font-size:12px;color:${color}">
          ${t.pending > 0 ? 'Owes ' + fmt(t.pending) : '✓ All Clear'}
        </span>
      </div>
      <div style="height:6px;background:var(--border);border-radius:4px;overflow:hidden;margin-bottom:5px;display:flex">
        <div style="height:100%;width:${pctR}%;background:var(--green);transition:width .5s"></div>
        <div style="height:100%;width:${pctP}%;background:var(--orange);transition:width .5s"></div>
        <div style="height:100%;width:${pctW}%;background:var(--purple);transition:width .5s"></div>
        <div style="height:100%;width:${pctC}%;background:var(--red);transition:width .5s"></div>
      </div>
      <div style="display:flex;gap:12px;font-size:10px;flex-wrap:wrap;margin-bottom:7px">
        ${t.received  > 0 ? `<span style="color:var(--green)">✓ ${fmt(t.received)}</span>`   : ''}
        ${t.pending   > 0 ? `<span style="color:var(--orange)">⏳ ${fmt(t.pending)}</span>`  : ''}
        ${t.waived    > 0 ? `<span style="color:var(--purple)">↩ ${fmt(t.waived)} waived</span>` : ''}
        ${t.cancelled > 0 ? `<span style="color:var(--red)">✗ ${fmt(t.cancelled)} cancelled</span>` : ''}
      </div>
      <div style="font-size:10px;color:var(--blue);cursor:pointer" onclick="toggleSettleDrill('${drillId}')">
        <i class="bi bi-chevron-down"></i> ${t.splits.length} split${t.splits.length !== 1 ? 's' : ''}
      </div>
      <div id="${drillId}" style="display:none;margin-top:8px">
        ${t.splits.map(({rec, idx, p}) => _splitRow(rec, idx, p)).join('')}
      </div>
    </div>`;
}

function _renderByPlace(groups, el) {
  el.innerHTML = groups
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .map(rec => {
      const place    = rec.merchant || rec.category;
      const received = rec.persons.filter(p => (p.status||'pending') === 'received').reduce((s,p) => s+p.share, 0);
      const pending  = rec.persons.filter(p => (p.status||'pending') === 'pending').reduce((s,p) => s+p.share, 0);
      const dateFmt  = new Date(rec.date + 'T00:00:00').toLocaleDateString('en-IN', {day:'2-digit',month:'short',year:'2-digit'});
      const drillId  = 'sp_' + rec.id;
      return `
        <div style="background:var(--surface2);border:1px solid var(--border);border-radius:10px;padding:12px 13px;margin-bottom:8px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
            <div>
              <span style="font-weight:600;font-size:13px">${escHtml(place)}</span>
              <span style="font-size:10px;color:var(--muted);margin-left:7px">${dateFmt}</span>
            </div>
            <span style="font-family:'DM Mono',monospace;font-size:12px;color:var(--text2)">${fmt(Number(rec.amount))}</span>
          </div>
          <div style="display:flex;gap:12px;font-size:10px;color:var(--muted);margin-bottom:7px">
            <span style="color:var(--green)">✓ ${fmt(received)}</span>
            ${pending > 0 ? `<span style="color:var(--orange)">⏳ ${fmt(pending)} pending</span>` : ''}
            <span>${rec.persons.length} people</span>
          </div>
          <div style="font-size:10px;color:var(--blue);cursor:pointer" onclick="toggleSettleDrill('${drillId}')">
            <i class="bi bi-chevron-down"></i> View splits
          </div>
          <div id="${drillId}" style="display:none;margin-top:8px">
            ${rec.persons.map((p, idx) => _splitRow(rec, idx, p)).join('')}
          </div>
        </div>`;
    }).join('');
}

function _splitRow(rec, idx, p) {
  const status = p.status || (p.reimbursed ? 'received' : 'pending');
  const cfg    = SPLIT_STATUS[status] || SPLIT_STATUS.pending;
  const dateFmt = new Date(rec.date + 'T00:00:00').toLocaleDateString('en-IN', {day:'2-digit',month:'short'});
  const place   = escHtml(rec.merchant || rec.category);

  const followUpHtml = p.followUpDate ? (() => {
    const dt = new Date(p.followUpDate);
    const label = !isNaN(dt)
      ? dt.toLocaleDateString('en-IN',{day:'2-digit',month:'short'}) + ' at ' + dt.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})
      : p.followUpDate;
    return `<span style="font-size:9px;color:var(--accent)">📅 Reminder: ${label}</span>`;
  })() : '';

  const partialInfo = (p.netDirection !== 'i_pay' && (p.partialReceived || p.partialWaived)) ? `
    <div style="font-size:9px;color:var(--muted);margin-top:3px;display:flex;gap:8px;flex-wrap:wrap">
      ${p.partialReceived > 0 ? `<span style="color:var(--green)">✓ Received: ${fmt(p.partialReceived)}${p.receivedVia ? ' ('+p.receivedVia+')' : ''}</span>` : ''}
      ${p.partialWaived   > 0 ? `<span style="color:var(--purple)">↩ Waived: ${fmt(p.partialWaived)}</span>` : ''}
      ${(p.partialReceived||0) + (p.partialWaived||0) < p.share - 0.01
        ? `<span style="color:var(--orange)">Remaining: ${fmt(p.share - (p.partialReceived||0) - (p.partialWaived||0))}</span>` : ''}
    </div>` : '';

  const netBadge = p.nettedWith ? (
    (p.nettedDiff || 0) < 0.01
      ? `<div style="font-size:9px;color:var(--muted);margin-top:3px">
           ⇄ Netted with ${escHtml(p.nettedWith)} — exactly even, no money changed hands
         </div>`
      : p.netDirection === 'i_pay'
      ? `<div style="font-size:9px;color:var(--orange);margin-top:3px">
           ⇄ Netted with ${escHtml(p.nettedWith)} — share settled; net, you owe ${escHtml(p.name)}: ${fmt(p.nettedDiff || 0)}
         </div>`
      : `<div style="font-size:9px;color:var(--blue);margin-top:3px">
           ⇄ Netted with ${escHtml(p.nettedWith)} — share settled; net, ${escHtml(p.name)} paid you extra: ${fmt(p.nettedDiff || 0)}
         </div>`
  ) : '';

  const rowId = `sr_${rec.id}_${idx}`;

  return `
    <div style="border:1.5px solid ${cfg.color}33;border-radius:8px;padding:9px 10px;margin-bottom:6px;background:var(--surface)">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
        <div>
          <b style="font-size:12px">${escHtml(p.name)}</b>
          <span style="font-size:10px;color:var(--muted);margin-left:5px">${dateFmt} · ${place}</span>
        </div>
        <span style="font-family:'DM Mono',monospace;font-size:12px;color:${cfg.color}">${fmt(p.share)}</span>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="font-size:10px;color:${cfg.color};display:flex;align-items:center;gap:3px">
          <i class="bi ${cfg.icon}"></i> ${cfg.label}
        </span>
        ${followUpHtml}
      </div>
      ${partialInfo}
      ${netBadge}
      ${['received', 'waived', 'cancelled'].includes(status)
        ? `<div style="margin-top:8px;padding:7px 10px;border-radius:8px;background:${cfg.color}14;border:1px solid ${cfg.color}33;font-size:10px;color:${cfg.color};font-weight:700;display:flex;align-items:center;gap:5px">
             <i class="bi ${cfg.icon}"></i> ${cfg.label} — settled, locked
           </div>`
        : `
      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;align-items:center">
        <button onclick="showReceiveModal('${rec.id}',${idx})"
                style="font-size:10px;padding:5px 12px;border-radius:999px;border:1px solid var(--green);background:rgba(34,197,94,.14);color:var(--green);cursor:pointer;font-weight:700">
          💰 Received
        </button>
        <button onclick="toggleSplitRowMore('${rowId}')" id="${rowId}_btn"
                style="font-size:10px;padding:5px 12px;border-radius:999px;border:1px solid var(--border);background:var(--surface2);color:var(--muted);cursor:pointer;display:flex;align-items:center;gap:3px">
          More <i class="bi bi-chevron-down"></i>
        </button>
      </div>
      <div id="${rowId}" style="display:none;gap:5px;flex-wrap:wrap;margin-top:6px">
        <button onclick="showPartialSettleModal('${rec.id}',${idx})"
                style="font-size:9px;padding:4px 10px;border-radius:999px;border:1px solid var(--blue);background:rgba(59,130,246,.1);color:var(--blue);cursor:pointer">
          ⚖️ Waive / Net Off
        </button>
        <button onclick="showFollowUpPicker('${rec.id}',${idx})"
                style="font-size:9px;padding:4px 10px;border-radius:999px;border:1px solid var(--accent);background:rgba(240,192,20,.12);color:var(--accent);cursor:pointer">
          📅 ${p.followUpDate ? 'Edit Reminder' : 'Set Reminder'}
        </button>
        <button onclick="updateSplitStatus('${rec.id}',${idx},'cancelled')"
                style="font-size:9px;padding:4px 10px;border-radius:999px;border:1px solid var(--border);background:var(--surface2);color:var(--muted);cursor:pointer">
          ✗ Cancel
        </button>
      </div>`}
    </div>`;
}

function toggleSplitRowMore(rowId) {
  const box = document.getElementById(rowId);
  const btn = document.getElementById(rowId + '_btn');
  if (!box) return;
  const open = box.style.display === 'flex';
  box.style.display = open ? 'none' : 'flex';
  if (btn) btn.innerHTML = open ? 'More <i class="bi bi-chevron-down"></i>' : 'Less <i class="bi bi-chevron-up"></i>';
}

// ── Mark Received modal (with online/cash picker) ──────
let _receiveTarget = { recordId: null, personIdx: null };

function showReceiveModal(recordId, personIdx) {
  _receiveTarget = { recordId, personIdx };
  getData().then(data => {
    const rec = data.find(d => d.id === recordId);
    if (!rec) return;
    const p = rec.persons[personIdx];
    const status = p.status || (p.reimbursed ? 'received' : 'pending');
    if (status === 'received') {
      showToast(`${p.name} is already marked as received`, 'info');
      return;
    }
    const remaining = p.share - (p.partialReceived || 0) - (p.partialWaived || 0);
    document.getElementById('receivePersonName').textContent = p.name;
    document.getElementById('receiveAmount').value = remaining > 0 ? remaining.toFixed(2) : p.share.toFixed(2);
    document.getElementById('receiveViaOnline').classList.add('active');
    document.getElementById('receiveViaCash').classList.remove('active');
    document.getElementById('receiveViaOnline').dataset.val = 'Online';
    document.getElementById('receiveViaCash').dataset.val   = 'Cash';
    document.getElementById('receiveModal').classList.add('show');
  });
}

function closeReceiveModal() {
  document.getElementById('receiveModal').classList.remove('show');
}

function selectReceiveVia(mode) {
  document.getElementById('receiveViaOnline').classList.toggle('active', mode === 'Online');
  document.getElementById('receiveViaCash').classList.toggle('active', mode === 'Cash');
}

// Computes both the combined total (for existing consumers that only need
// a single number) and a per-pot split (online vs cash) based on each
// person's receivedVia choice, so the balance bar credits the correct pot
// instead of always assuming Online.
function _computeReimbursedTotal(rec) {
  const byPot = { online: 0, cash: 0 };
  (rec.persons || [])
    .filter(pr => pr.status === 'received' || pr.status === 'partial')
    .forEach(pr => {
      const received = (pr.partialReceived != null) ? pr.partialReceived : (pr.status === 'received' ? pr.share : 0);
      const outflow  = pr.netDirection === 'i_pay' ? (pr.nettedDiff || 0) : 0;
      const net = received - outflow;
      if (pr.receivedVia === 'Cash') byPot.cash += net; else byPot.online += net;
    });
  return byPot;
}

function _applyReimbursedTotal(rec) {
  const byPot = _computeReimbursedTotal(rec);
  rec.reimbursedByPot = byPot;
  rec.reimbursedTotal = byPot.online + byPot.cash;
}

async function confirmReceive() {
  const { recordId, personIdx } = _receiveTarget;
  const amt = parseFloat(document.getElementById('receiveAmount').value) || 0;
  if (amt <= 0) { showToast('Enter a valid amount', 'error'); return; }
  const via = document.getElementById('receiveViaOnline').classList.contains('active') ? 'Online' : 'Cash';

  const data = await getAllData();
  const rec  = data.find(d => d.id === recordId);
  if (!rec || !rec.persons?.[personIdx]) return;
  const p = rec.persons[personIdx];

  // Calculate how much is still outstanding
  const alreadyReceived = p.partialReceived || 0;
  const alreadyWaived   = p.partialWaived   || 0;
  const outstanding     = Math.max(p.share - alreadyReceived - alreadyWaived, 0);

  if (outstanding <= 0.01) {
    showToast(`${p.name}'s share is already fully settled`, 'warn');
    closeReceiveModal();
    return;
  }

  // Cap the amount at what's still outstanding
  const capped = Math.min(amt, outstanding);

  // Set received amount — never accumulate beyond the share
  p.partialReceived = Math.min(alreadyReceived + capped, p.share);
  p.receivedVia     = via;
  // A plain receive supersedes any earlier net-tally settlement for this share
  p.netDirection = null; p.nettedDiff = null;

  // Clear any conflicting status flags
  const totalSettled = p.partialReceived + (p.partialWaived || 0);
  p.status     = totalSettled >= p.share - 0.01 ? 'received' : 'partial';
  p.reimbursed = p.status === 'received';

  (p.payments = p.payments || []).push({ amt: capped, date: new Date().toISOString().slice(0, 10), via });
  // Recalculate group reimbursed total
  _applyReimbursedTotal(rec);

  await saveData(data);
  await renderBalance();
  renderTable();
  renderSettleUp();
  closeReceiveModal();
  const msg = capped < amt ? ` (capped at remaining ${fmt(capped)})` : '';
  showToast(`${p.name}: ${fmt(capped)} received via ${via} ✓${msg}`, 'success');
  addLog(`Split received: ${p.name} ${fmt(capped)} (${via})`, '💰');
}
// ── Partial Settle — scenario-based modal ─────────────
let _partialTarget = { recordId: null, personIdx: null };
let _partialPerson = null;
let _psVia = 'Online';

function showPartialSettleModal(recordId, personIdx) {
  _partialTarget = { recordId, personIdx };
  getData().then(data => {
    const rec = data.find(d => d.id === recordId);
    if (!rec) return;
    _partialPerson = rec.persons[personIdx];
    const p = _partialPerson;
    const alreadyRec = p.partialReceived || 0;
    const alreadyWav = p.partialWaived   || 0;
    const settled    = alreadyRec + alreadyWav + (p.nettedExtra || 0);
    const stillOwed  = Math.max(p.share - settled, 0);

    document.getElementById('partialPersonName').textContent = p.name;
    document.getElementById('partialOriginal').textContent   = fmt(p.share);
    document.getElementById('partialAlreadyRec').textContent = settled > 0 ? fmt(settled) : '\u2014';
    document.getElementById('partialStillOwed').textContent  = fmt(stillOwed);

    const tallyInp = document.getElementById('psTallyTheyOwe');
    if (tallyInp) tallyInp.value = stillOwed > 0 ? stillOwed.toFixed(2) : '';
    const tallyDisp = document.getElementById('psTallyTheyOweDisplay');
    if (tallyDisp) tallyDisp.textContent = fmt(stillOwed);
    const tallyRef = document.getElementById('tallyPersonRef');
    if (tallyRef) tallyRef.textContent = p.name;
    const recInp = document.getElementById('psRecAmount');
    if (recInp) recInp.value = stillOwed > 0 ? stillOwed.toFixed(2) : '';
    const iOweInp = document.getElementById('psTallyIOwe');
    if (iOweInp) iOweInp.value = '';
    const noteInp = document.getElementById('psTallyNote');
    if (noteInp) noteInp.value = '';
    const waiveInp = document.getElementById('psWaiveAmount');
    if (waiveInp) waiveInp.value = '';

    _psVia = 'Online';
    _updatePsViaButtons();
    showPartialScenario(null);
    document.getElementById('partialSettleModal').classList.add('show');
    _updatePartialRemaining();
  });
}

function showPartialScenario(scenario) {
  ['partialScenarioPicker','partialSubReceive','partialSubWaive','partialSubTally']
    .forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
  if (!scenario) {
    const el = document.getElementById('partialScenarioPicker');
    if (el) el.style.display = 'block';
  } else if (scenario === 'receive_more') {
    document.getElementById('partialSubReceive').style.display = 'block';
    _updatePartialRemaining();
  } else if (scenario === 'waive') {
    document.getElementById('partialSubWaive').style.display = 'block';
    _updatePartialRemaining();
  } else if (scenario === 'tally') {
    document.getElementById('partialSubTally').style.display = 'block';
    _updateTallyPreview();
  }
}

function selectPsVia(via) { _psVia = via; _updatePsViaButtons(); }
function _updatePsViaButtons() {
  const online = document.getElementById('psRecViaOnline');
  const cash   = document.getElementById('psRecViaCash');
  if (online) online.classList.toggle('active', _psVia === 'Online');
  if (cash)   cash.classList.toggle('active',   _psVia === 'Cash');
}

function _psWaiveAll() {
  const p = _partialPerson; if (!p) return;
  const settled   = (p.partialReceived||0) + (p.nettedExtra||0);
  const remaining = Math.max(p.share - settled - (p.partialWaived||0), 0);
  const inp = document.getElementById('psWaiveAmount');
  if (inp) { inp.value = remaining.toFixed(2); _updatePartialRemaining(); }
}

function _updatePartialRemaining() {
  const p = _partialPerson; if (!p) return;
  const settled  = (p.partialReceived||0) + (p.partialWaived||0) + (p.nettedExtra||0);
  const stillOwed = Math.max(p.share - settled, 0);
  const recVal   = parseFloat(document.getElementById('psRecAmount')?.value)   || 0;
  const waiveVal = parseFloat(document.getElementById('psWaiveAmount')?.value) || 0;
  const afterRec   = Math.max(stillOwed - recVal, 0);
  const afterWaive = Math.max(stillOwed - waiveVal, 0);
  const recRemEl = document.getElementById('psRemainAfterRec');
  if (recRemEl) {
    recRemEl.textContent = afterRec <= 0.005 ? '\u20b90 \u2014 fully settled \u2713' : fmt(afterRec);
    recRemEl.style.color = afterRec <= 0.005 ? 'var(--green)' : 'var(--orange)';
  }
  const wavRemEl = document.getElementById('psRemainAfterWaive');
  if (wavRemEl) {
    wavRemEl.textContent = afterWaive <= 0.005 ? '\u20b90 \u2014 fully waived \u2713' : fmt(afterWaive);
    wavRemEl.style.color = afterWaive <= 0.005 ? 'var(--green)' : 'var(--orange)';
  }
}

function _updateTallyPreview() {
  const theyOwe = parseFloat(document.getElementById('psTallyTheyOwe')?.value) || 0;
  const iOwe    = parseFloat(document.getElementById('psTallyIOwe')?.value)    || 0;
  const note    = document.getElementById('psTallyNote')?.value?.trim() || 'another expense';
  const preview = document.getElementById('psTallyPreview');
  if (!preview) return;
  if (!theyOwe && !iOwe) { preview.style.display = 'none'; return; }
  const diff = theyOwe - iOwe;
  let msg = '';
  if (Math.abs(diff) < 0.01) {
    msg = '\u2713 Exactly even \u2014 no money needs to change hands.';
  } else if (diff > 0) {
    msg = 'They owe you <b>' + fmt(theyOwe) + '</b>, you owe them <b>' + fmt(iOwe) + '</b> (for ' + note + ').<br>Net: they pay you <b style="color:var(--green)">' + fmt(diff) + '</b>';
  } else {
    msg = 'They owe you <b>' + fmt(theyOwe) + '</b>, you owe them <b>' + fmt(iOwe) + '</b> (for ' + note + ').<br>Net: you pay them <b style="color:var(--red)">' + fmt(Math.abs(diff)) + '</b>';
  }
  preview.innerHTML = msg;
  preview.style.display = 'block';
}

async function confirmPartialScenario(scenario) {
  const { recordId, personIdx } = _partialTarget;
  const data = await getAllData();
  const rec  = data.find(d => d.id === recordId);
  if (!rec || !rec.persons?.[personIdx]) return;
  const p = rec.persons[personIdx];

  if (scenario === 'receive_more') {
    const amt = parseFloat(document.getElementById('psRecAmount')?.value) || 0;
    if (amt <= 0) { showToast('Enter an amount', 'error'); return; }
    const already    = p.partialReceived || 0;
    const alreadyWav = p.partialWaived   || 0;
    const cap        = Math.max(p.share - already - alreadyWav - (p.nettedExtra||0), 0);
    const actual     = Math.min(amt, cap);
    p.partialReceived = already + actual;
    p.receivedVia     = _psVia;
    const totalSettled = p.partialReceived + alreadyWav + (p.nettedExtra||0);
    p.status     = totalSettled >= p.share - 0.01 ? 'received' : 'partial';
    p.reimbursed = p.status === 'received';

  } else if (scenario === 'waive') {
    const amt = parseFloat(document.getElementById('psWaiveAmount')?.value) || 0;
    if (amt <= 0) { showToast('Enter an amount to waive', 'error'); return; }
    const already    = p.partialWaived   || 0;
    const alreadyRec = p.partialReceived || 0;
    const cap        = Math.max(p.share - alreadyRec - already - (p.nettedExtra||0), 0);
    const actual     = Math.min(amt, cap);
    p.partialWaived  = already + actual;
    const totalSettled = (p.partialReceived||0) + p.partialWaived + (p.nettedExtra||0);
    p.status     = totalSettled >= p.share - 0.01 ? 'waived' : 'partial';
    p.reimbursed = false;

  } else if (scenario === 'tally') {
    const theyOwe = parseFloat(document.getElementById('psTallyTheyOwe')?.value) || 0;
    const iOwe    = parseFloat(document.getElementById('psTallyIOwe')?.value)    || 0;
    const note    = document.getElementById('psTallyNote')?.value?.trim() || '';
    if (!theyOwe && !iOwe) { showToast('Enter at least one amount', 'error'); return; }
    const diff = theyOwe - iOwe;
    // Their share is fully settled either way (offset against the other
    // expense) — but only the NET difference is real money moving. If you
    // owe more than they owe you, that net amount should reduce your
    // balance, not add to it.
    p.partialReceived = diff > 0 ? diff : 0;
    p.nettedExtra     = iOwe > 0 ? iOwe  : null;
    p.nettedWith      = iOwe > 0 ? (note || 'Other expense') : null;
    p.netDirection    = diff >= 0 ? 'they_pay' : 'i_pay';
    p.nettedDiff      = Math.abs(diff);
    p.status          = 'received';
    p.reimbursed      = true;
  }

  _applyReimbursedTotal(rec);

  await saveData(data);
  await renderBalance();
  renderTable();
  renderSettleUp();
  closePartialSettleModal();
  const labels = { receive_more: 'Payment recorded', waive: 'Amount waived', tally: 'Tally saved' };
  showToast(p.name + ' \u2014 ' + (labels[scenario]||'Updated') + ' \u2713', 'success');
  addLog('Split settle (' + scenario + '): ' + p.name, '\ud83d\udcb0');
}

function closePartialSettleModal() {
  document.getElementById('partialSettleModal').classList.remove('show');
  _partialPerson = null;
}
// backward compat
function setNetDirection() {}
function confirmPartialSettle() { confirmPartialScenario('receive_more'); }


// ── Follow-up reminder ────────────────────────────────
let _followUpTarget = { recordId: null, personIdx: null };

function showFollowUpPicker(recordId, personIdx) {
  _followUpTarget = { recordId, personIdx };
  const modal = document.getElementById('followUpModal');
  const input = document.getElementById('followUpDateInput');
  if (!modal || !input) return;
  const def = new Date(); def.setDate(def.getDate() + 7);
  input.min   = new Date().toISOString().slice(0, 10);
  input.value = def.toISOString().slice(0, 10);
  modal.classList.add('show');
}

function confirmFollowUp() {
  const dateInput = document.getElementById('followUpDateInput');
  const timeInput = document.getElementById('followUpTimeInput');
  const date = dateInput?.value;
  const time = timeInput?.value || '10:00';
  if (!date) return;
  document.getElementById('followUpModal').classList.remove('show');
  setFollowUpDate(_followUpTarget.recordId, _followUpTarget.personIdx, date + 'T' + time);
}

async function setFollowUpDate(recordId, personIdx, date) {
  const data = await getAllData();
  const rec  = data.find(d => d.id === recordId);
  if (!rec || !rec.persons?.[personIdx]) return;
  rec.persons[personIdx].followUpDate = date;
  await saveData(data);
  renderSettleUp();
  showToast('Follow-up reminder set ✓', 'success');
}

async function updateSplitStatus(recordId, personIdx, newStatus) {
  const data = await getAllData();
  const rec  = data.find(d => d.id === recordId);
  if (!rec?.persons) return;
  const p = rec.persons[personIdx]; if (!p) return;

  // Clear all status-related fields before setting new status
  p.status          = newStatus;
  p.reimbursed      = newStatus === 'received';

  // When marking as Not Received / Cancelled / Waived — reset partial amounts
  if (newStatus === 'pending' || newStatus === 'cancelled') {
    p.partialReceived = 0;
    p.partialWaived   = 0;
    p.nettedExtra     = null;
    p.nettedWith      = null;
    p.netDirection    = null;
    p.receivedVia     = null;
    p.reimbursed      = false;
  }
  if (newStatus === 'waived') {
    p.partialReceived = 0;
    p.partialWaived   = p.share; // full waive
    p.nettedExtra     = null;
    p.nettedWith      = null;
    p.netDirection    = null;
    p.reimbursed      = false;
  }

  _applyReimbursedTotal(rec);

  await saveData(data);
  await renderBalance();
  renderTable();
  renderSettleUp();
  showToast(`${p.name} marked as ${SPLIT_STATUS[newStatus]?.label || newStatus}`, 'success');
  addLog(`Split: ${p.name} → ${SPLIT_STATUS[newStatus]?.label || newStatus}`, '💰');
}

function toggleSettleDrill(id) {
  const el = document.getElementById(id);
  if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

// Backward compat
async function toggleReimb(recordId, personIdx) {
  const data = await getAllData();
  const rec  = data.find(d => d.id === recordId);
  if (!rec?.persons) return;
  const p = rec.persons[personIdx]; if (!p) return;
  const newStatus = (p.status === 'received' || p.reimbursed) ? 'pending' : 'received';
  await updateSplitStatus(recordId, personIdx, newStatus);
}
