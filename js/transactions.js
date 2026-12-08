// js/transactions.js — Filter, sort, search, table render, pagination, CSV export
'use strict';

// ── Free-form tag chip quick search ───────────────────
function quickSearchLabel(tag) {
  const input = document.getElementById('searchInput');
  if (!input) return;
  input.value = tag;
  STATE.currentPage = 1;
  renderTable();
  input.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ── Tag filter ───────────────────────────────────────
async function buildTagFilters() {
  const data = await getData();
  const cats = [...new Set(data.map(d => d.category.split(' › ')[0]))].sort();
  const wrap = document.getElementById('tagFilter');
  wrap.innerHTML = `<span class="tag ${STATE.activeTagFilter === 'all' ? 'active' : ''}" data-cat="all" onclick="setTagFilter(this)">All</span>`;
  cats.forEach(c => {
    const s = document.createElement('span');
    s.className  = `tag${STATE.activeTagFilter === c ? ' active' : ''}`;
    s.dataset.cat = c; s.textContent = c;
    s.onclick = function () { setTagFilter(this); };
    wrap.appendChild(s);
  });
}

function setTagFilter(el) {
  document.querySelectorAll('.tag').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  STATE.activeTagFilter = el.dataset.cat;
  STATE.currentPage = 1;
  renderTable();
}

// ── Month filter ─────────────────────────────────────
async function buildMonthFilter() {
  const data   = await getData();
  const months = [...new Set(data.map(d => {
    const dp = new Date(d.date + 'T00:00:00'); if (isNaN(dp)) return null;
    return `${dp.getFullYear()}-${String(dp.getMonth() + 1).padStart(2, '0')}`;
  }).filter(Boolean))].sort().reverse();
  // Populate hidden select (kept for compat)
  const sel = document.getElementById('filterMonth'), cur = sel.value;
  sel.innerHTML = '<option value="all">All Months</option>';
  months.forEach(m => {
    const [y, mo] = m.split('-');
    const op = document.createElement('option');
    op.value = m;
    op.textContent = new Date(y, mo - 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    if (m === cur) op.selected = true;
    sel.appendChild(op);
  });

  // Populate pill row
  const pillRow = document.getElementById('filterMonthPills');
  if (pillRow) {
    const curPill = pillRow.querySelector('.active')?.dataset.val || 'all';
    pillRow.innerHTML = '';
    const allPill = document.createElement('span');
    allPill.className = 'filter-pill' + (curPill === 'all' ? ' active' : '');
    allPill.dataset.val = 'all'; allPill.textContent = 'All Months';
    allPill.onclick = () => setFilterMonth(allPill);
    pillRow.appendChild(allPill);
    months.forEach(m => {
      const [y, mo] = m.split('-');
      const lbl = new Date(y, mo-1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      const pill = document.createElement('span');
      pill.className = 'filter-pill' + (m === curPill ? ' active' : '');
      pill.dataset.val = m; pill.textContent = lbl;
      pill.onclick = () => setFilterMonth(pill);
      pillRow.appendChild(pill);
    });
  }
}

// ── Sort ─────────────────────────────────────────────
function setSortCol(col) {
  if (STATE.sortCol === col) STATE.sortDir = STATE.sortDir === 'asc' ? 'desc' : 'asc';
  else { STATE.sortCol = col; STATE.sortDir = 'desc'; }
  _syncSortPickerLabel();
  renderTable();
}

function _syncSortPickerLabel() {
  const valEl = document.getElementById('filterSortVal');
  const btnEl = document.getElementById('filterSortBtn');
  if (!valEl || !btnEl) return;
  const col = STATE.sortCol === 'amount' ? 'amount' : 'date';
  const dir = STATE.sortDir || 'desc';
  valEl.textContent = col === 'date'
    ? (dir === 'desc' ? 'Date ↓ (Newest)' : 'Date ↑ (Oldest)')
    : (dir === 'desc' ? 'Amount ↓ (High)' : 'Amount ↑ (Low)');
  btnEl.className = 'picker-btn' + ((col !== 'date' || dir !== 'desc') ? ' pay-sel' : '');
}

// ── Get filtered & sorted data ───────────────────────
async function getFiltered() {
  let data    = await getData();
  const search  = document.getElementById('searchInput').value.toLowerCase();
  const typeF   = document.getElementById('filterType').value;
  const monthF  = document.getElementById('filterMonth').value;
  const payF    = document.getElementById('filterPayBtn')?.dataset.val || 'all';

  // Show archived only when a specific past month is selected, otherwise hide
  if (monthF === 'all') data = data.filter(d => !d.archived);

  // Payment mode filter
  if (payF && payF !== 'all') {
    data = data.filter(d => {
      const pay = (d.payment || '').split(' › ')[0].trim();
      return pay === payF;
    });
  }

  if      (typeF === 'recurring') data = data.filter(d => d.recurring);
  else if (typeF === 'group')     data = data.filter(d => d.isGroup);
  else if (typeF === 'pending')   data = data.filter(d => d.isGroup && d.persons && d.persons.some(p => !p.reimbursed));
  else if (typeF !== 'all')       data = data.filter(d => d.type === typeF);

  if (monthF !== 'all') data = data.filter(d => {
    const dp = new Date(d.date + 'T00:00:00'); if (isNaN(dp)) return false;
    return `${dp.getFullYear()}-${String(dp.getMonth() + 1).padStart(2, '0')}` === monthF;
  });

  if (STATE.activeDateFilter) data = data.filter(d => d.date === STATE.activeDateFilter);

  if (STATE.activeTagFilter !== 'all') data = data.filter(d => d.category.startsWith(STATE.activeTagFilter));

  if (search) data = data.filter(d =>
    d.category.toLowerCase().includes(search) ||
    d.payment.toLowerCase().includes(search) ||
    (d.note     && d.note.toLowerCase().includes(search)) ||
    (d.merchant && d.merchant.toLowerCase().includes(search)) ||
    String(d.amount).includes(search) ||
    (d.persons  && d.persons.some(p => p.name.toLowerCase().includes(search))) ||
    (Array.isArray(d.labels) && d.labels.some(t => t.toLowerCase().includes(search)))
  );

  if (STATE.sortCol === 'amount')
    data.sort((a, b) => STATE.sortDir === 'desc' ? Number(b.amount) - Number(a.amount) : Number(a.amount) - Number(b.amount));
  else {
    // Default: sort by date desc, then by entryOrder desc within same date
    data.sort((a, b) => {
      const dateCmp = STATE.sortDir === 'desc'
        ? (b.date || '').localeCompare(a.date || '')
        : (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp;
      // Same date — use entryOrder (original insertion time) so edits don't move
      return STATE.sortDir === 'desc'
        ? (b.entryOrder || 0) - (a.entryOrder || 0)
        : (a.entryOrder || 0) - (b.entryOrder || 0);
    });
  }

  return data;
}

// ── Render table ─────────────────────────────────────
async function renderTable() {
  const filtered   = await getFiltered();
  const totalPages = Math.max(1, Math.ceil(filtered.length / CONSTANTS.PAGE_SIZE));
  if (STATE.currentPage > totalPages) STATE.currentPage = totalPages;
  const pageData = filtered.slice((STATE.currentPage - 1) * CONSTANTS.PAGE_SIZE, STATE.currentPage * CONSTANTS.PAGE_SIZE);
  const tbody = document.querySelector('#dataTable tbody');
  tbody.innerHTML = '';

  // Filter summary — record count + totals for category or date filters
  const sumEl = document.getElementById('filterSum');
  const hasDateFilter = !!STATE.activeDateFilter;
  const hasCatFilter  = STATE.activeTagFilter !== 'all';

  if (!filtered.length) {
    sumEl.innerHTML = '';
  } else if (hasDateFilter || hasCatFilter) {
    const credit = filtered.filter(d => d.type === 'credit').reduce((s, d) => s + Number(d.amount), 0);
    const debit  = filtered.filter(d => d.type === 'debit').reduce((s, d) => s + Number(d.amount), 0);
    const totalStr = credit && debit
      ? `<span style="color:var(--green)">+${fmt(credit)}</span> / <span style="color:var(--red)">-${fmt(debit)}</span>`
      : credit
        ? `<span style="color:var(--green)">+${fmt(credit)}</span>`
        : `<span style="color:var(--red)">-${fmt(debit)}</span>`;
    const label = hasDateFilter
      ? new Date(STATE.activeDateFilter + 'T00:00:00').toLocaleDateString('en-IN', { weekday:'short', day:'2-digit', month:'short', year:'numeric' })
      : STATE.activeTagFilter;
    sumEl.innerHTML =
      `<b>${filtered.length}</b> record${filtered.length !== 1 ? 's' : ''} · <b>${label}</b> · Total: ${totalStr}`;
  } else {
    sumEl.innerHTML = `<b>${filtered.length}</b> record${filtered.length !== 1 ? 's' : ''} found`;
  }

  if (!pageData.length) {
    tbody.innerHTML = `<tr><td colspan="2"><div class="empty-state"><i class="bi bi-inbox"></i><p>No transactions found</p></div></td></tr>`;
  } else {
    pageData.forEach(item => {
      const dp      = new Date(item.date + 'T00:00:00');
      const dateStr = isNaN(dp) ? item.date : dp.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
      const sign    = item.type === 'credit' ? '+' : '-';
      const amtCls  = item.type === 'credit' ? 'c-green' : 'c-red';
      const recBadge = item.recurring ? `<span class="badge bg-purple" style="margin-left:3px"><i class="bi bi-repeat"></i></span>` : '';

      // Status badges
      let statusHtml;
      let groupLocked = false;
      if (item.isGroup && item.persons) {
        const pending = item.persons.filter(p => !p.reimbursed).length;
        const done    = item.persons.filter(p =>  p.reimbursed).length;
        groupLocked = typeof isGroupLocked === 'function' ? isGroupLocked(item) : false;
        statusHtml =
          `<span class="badge bg-blue"><i class="bi bi-people"></i> Group</span>` +
          (pending ? ` <span class="badge bg-orange">${pending} pending</span>` : '') +
          (done    ? ` <span class="badge bg-teal">${done} paid</span>`         : '') +
          (groupLocked ? ` <span class="badge" style="background:rgba(114,122,140,.15);color:var(--muted)"><i class="bi bi-lock-fill"></i> Locked</span>` : '');
      } else {
        statusHtml =
          `<span class="badge ${item.type === 'credit' ? 'bg-green' : 'bg-red'}">` +
          `<i class="bi bi-${item.type === 'credit' ? 'arrow-down-circle' : 'arrow-up-circle'}"></i> ` +
          `${item.type === 'credit' ? 'Income' : 'Expense'}</span>${recBadge}`;
      }

      const acctId   = item.account || 'default';
      const acct     = typeof getAccountById === 'function' ? getAccountById(acctId) : null;
      const acctCell = acct
        ? `<span style="font-size:10px;white-space:nowrap">${acct.icon||'🏦'} ${escHtml(acct.name)}</span>`
        : `<span style="font-size:10px;color:var(--muted)">—</span>`;

      const typeIcon = item.isGroup ? 'people-fill' : (item.type === 'credit' ? 'arrow-down-circle-fill' : 'arrow-up-circle-fill');

      const tr = document.createElement('tr');
      tr.className = 'tx-row';
      tr.innerHTML = `
        <td class="tx-cell-main" data-label="">
          <div class="tx-main">
            <div class="tx-icon ${amtCls}"><i class="bi bi-${typeIcon}"></i></div>
            <div class="tx-main-info">
              <div class="tx-merchant">${item.merchant || item.category || '—'}</div>
              <div class="tx-meta-line">
                <span class="cat-pill" title="${item.category}">${item.category}</span>
                <span class="tx-date">${dateStr}</span>
              </div>
            </div>
            <div class="tx-amt amt-cell ${amtCls}">${sign}${fmt(item.amount)}</div>
          </div>
          <div class="tx-sub-line">
            ${statusHtml}
            <span class="tx-sub-item">${acctCell}</span>
            <span class="tx-sub-item" style="font-size:10px;color:var(--muted)">${item.payment}</span>
            ${item.note ? `<span class="tx-sub-item tx-note" title="${item.note}">${item.note}</span>` : ''}
            ${item.hasReceipt ? `<span class="tx-sub-item" style="font-size:10px;color:var(--blue);cursor:pointer" onclick="event.stopPropagation();openReceiptViewer('${item.id}')" title="View receipt"><i class="bi bi-paperclip"></i></span>` : ''}
          </div>
          ${Array.isArray(item.labels) && item.labels.length ? `<div class="tx-label-row">${item.labels.map(t => `<span class="tx-label-chip" onclick="event.stopPropagation();quickSearchLabel('${escHtml(t).replace(/'/g,"\\'")}')">#${escHtml(t)}</span>`).join('')}</div>` : ''}
        </td>
        <td class="tx-cell-actions" data-label="">
          <div class="act-btns">
            ${groupLocked
              ? `<button class="act-btn" disabled title="Locked — settlement already started" style="opacity:.4;cursor:not-allowed"><i class="bi bi-lock-fill"></i></button>`
              : `<button class="act-btn edit" onclick="editData('${item.id}')" title="Edit"><i class="bi bi-pencil"></i></button>`}
            <button class="act-btn del"  onclick="deleteData('${item.id}')" title="Delete"><i class="bi bi-trash"></i></button>
          </div>
        </td>`;
      tbody.appendChild(tr);


    });
  }
  renderPagination(totalPages);
}

// ── Pagination ───────────────────────────────────────
function renderPagination(totalPages) {
  const wrap = document.getElementById('pagination');
  wrap.innerHTML = '';
  if (totalPages <= 1) return;

  const prev = document.createElement('button');
  prev.className = 'page-btn'; prev.innerHTML = '<i class="bi bi-chevron-left"></i>';
  prev.disabled  = STATE.currentPage === 1;
  prev.onclick   = () => { STATE.currentPage--; renderTable(); };
  wrap.appendChild(prev);

  const range = [];
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || Math.abs(i - STATE.currentPage) <= 1) range.push(i);
    else if (range[range.length - 1] !== '…') range.push('…');
  }
  range.forEach(r => {
    const btn = document.createElement('button');
    if (r === '…') { btn.className = 'page-btn'; btn.textContent = '…'; btn.disabled = true; }
    else {
      btn.className = `page-btn${r === STATE.currentPage ? ' active' : ''}`;
      btn.textContent = r;
      btn.onclick = (p => () => { STATE.currentPage = p; renderTable(); })(r);
    }
    wrap.appendChild(btn);
  });

  const next = document.createElement('button');
  next.className = 'page-btn'; next.innerHTML = '<i class="bi bi-chevron-right"></i>';
  next.disabled  = STATE.currentPage === totalPages;
  next.onclick   = () => { STATE.currentPage++; renderTable(); };
  wrap.appendChild(next);
}

// ── CSV Export ───────────────────────────────────────
async function exportCSV() {
  const data = await getFiltered();
  if (!data.length) { showToast('No data to export', 'error'); return; }
  const hdr  = ['Date','Amount','Type','Payee/Payer','Category','Payment','Note','Recurring','ReminderDay','GroupSplit','ReimbursedTotal'];
  const rows = data.map(d => [
    d.date, d.amount, d.type,
    `"${(d.merchant || '').replace(/"/g, '""')}"`,
    `"${d.category}"`, `"${d.payment}"`,
    `"${(d.note || '').replace(/"/g, '""')}"`,
    d.recurring ? 'Yes' : 'No',
    d.reminderDay || '',
    d.isGroup ? 'Yes' : 'No',
    d.reimbursedTotal || 0,
  ]);
  const csv = [hdr, ...rows].map(r => r.join(',')).join('\n');
  const a   = document.createElement('a');
  a.href     = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
  a.download = 'finledger_' + new Date().toISOString().slice(0, 10) + '.csv';
  a.click();
  showToast('CSV exported', 'success');
  addLog('CSV exported', '📤');
}

// ── Filter pill handlers ──────────────────────────────
function setFilterType(el) {
  document.querySelectorAll('#filterTypePills .filter-pill').forEach(p => p.classList.remove('active'));
  el.classList.add('active');
  document.getElementById('filterType').value = el.dataset.val;
  renderTable();
}

function setFilterPayment(el) {
  document.querySelectorAll('#filterPaymentPills .filter-pill').forEach(p => p.classList.remove('active'));
  el.classList.add('active');
  renderTable();
}

function setFilterMonth(el) {
  document.querySelectorAll('#filterMonthPills .filter-pill').forEach(p => p.classList.remove('active'));
  el.classList.add('active');
  document.getElementById('filterMonth').value = el.dataset.val;
  renderTable();
}

// ── Filter Picker (type / payment / month) ────────────
function openFilterPicker(which) {
  const overlay = document.getElementById('pickerOverlay');
  const title   = document.getElementById('pickerSheetTitle');
  const body    = document.getElementById('pickerSheetBody');
  if (!overlay || !body) return;
  body.innerHTML = '';

  function makePill(label, isActive, onClick) {
    const s = document.createElement('span');
    s.className = 'sheet-pill' + (isActive ? ' sel-pay' : '');
    s.textContent = label;
    s.onclick = () => { onClick(); overlay.classList.remove('show'); document.body.style.overflow = ''; };
    return s;
  }

  if (which === 'type') {
    title.textContent = 'Filter by Type';
    const cur = document.getElementById('filterType').value;
    [['All','all'],['Expense','debit'],['Income','credit'],['Recurring','recurring'],['Group Split','group']].forEach(([lbl, val]) => {
      body.appendChild(makePill(lbl, cur === val, () => {
        document.getElementById('filterType').value = val;
        document.getElementById('filterTypeVal').textContent = lbl;
        document.getElementById('filterTypeBtn').className = 'picker-btn' + (val !== 'all' ? ' pay-sel' : '');
        renderTable();
      }));
    });

  } else if (which === 'pay') {
    title.textContent = 'Filter by Payment Mode';
    const curPay = document.getElementById('filterPaymentPills')?.querySelector('.active')?.dataset.val || 'all';
    const opts = ['All','UPI','Cash','Card','Bank Transfer','Wallet','Auto Debit','Bank App','Cheque'];
    opts.forEach(lbl => {
      const val = lbl === 'All' ? 'all' : lbl;
      body.appendChild(makePill(lbl, curPay === val, () => {
        // Set active in hidden pill row
        document.querySelectorAll('#filterPaymentPills .filter-pill').forEach(p => p.classList.remove('active'));
        document.getElementById('filterPayVal').textContent = lbl;
        document.getElementById('filterPayBtn').className = 'picker-btn' + (val !== 'all' ? ' pay-sel' : '');
        // Store selection on element for getFiltered
        document.getElementById('filterPayBtn').dataset.val = val;
        renderTable();
      }));
    });

  } else if (which === 'month') {
    title.textContent = 'Filter by Month';
    const cur = document.getElementById('filterMonth').value || 'all';
    const allPill = makePill('All Months', cur === 'all', () => {
      document.getElementById('filterMonth').value = 'all';
      document.getElementById('filterMonthVal').textContent = 'All Months';
      document.getElementById('filterMonthBtn').className = 'picker-btn';
      renderTable();
    });
    body.appendChild(allPill);
    // Get months from data
    getData().then(data => {
      const months = [...new Set(data.map(d => {
        const dp = new Date(d.date + 'T00:00:00'); if (isNaN(dp)) return null;
        return `${dp.getFullYear()}-${String(dp.getMonth()+1).padStart(2,'0')}`;
      }).filter(Boolean))].sort().reverse();
      months.forEach(m => {
        const [y, mo] = m.split('-');
        const lbl = new Date(y, mo-1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
        body.appendChild(makePill(lbl, m === cur, () => {
          document.getElementById('filterMonth').value = m;
          document.getElementById('filterMonthVal').textContent = new Date(y, mo-1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
          document.getElementById('filterMonthBtn').className = 'picker-btn pay-sel';
          renderTable();
        }));
      });
    });
  } else if (which === 'sort') {
    title.textContent = 'Sort Transactions';
    const opts = [
      ['Date — Newest first',  'date',   'desc'],
      ['Date — Oldest first',  'date',   'asc'],
      ['Amount — High to Low', 'amount', 'desc'],
      ['Amount — Low to High', 'amount', 'asc'],
    ];
    const curCol = STATE.sortCol === 'amount' ? 'amount' : 'date';
    const curDir = STATE.sortDir  || 'desc';
    opts.forEach(([lbl, col, dir]) => {
      const isActive = curCol === col && curDir === dir;
      body.appendChild(makePill(lbl, isActive, () => {
        STATE.sortCol = col;
        STATE.sortDir = dir;
        _syncSortPickerLabel();
        renderTable();
      }));
    });
  }

  overlay.classList.add('show');
  document.body.style.overflow = 'hidden';
}

// Update getFiltered to read from picker button dataset for payment

// ── Export ALL transactions as CSV (for PDF bundle) ──
async function exportAllCSV() {
  const data = await getData();
  if (!data.length) return;
  const hdr  = ['Date','Amount','Type','Payee/Payer','Category','Payment','Note','Recurring','GroupSplit','ReimbursedTotal'];
  const rows = data.map(d => [
    d.date, d.amount, d.type === 'credit' ? 'Income' : 'Expense',
    '"' + (d.merchant || '').replace(/"/g, '""') + '"',
    '"' + (d.category || '') + '"',
    '"' + (d.payment  || '') + '"',
    '"' + (d.note     || '').replace(/"/g, '""') + '"',
    d.recurring ? 'Yes' : 'No',
    d.isGroup   ? 'Yes' : 'No',
    d.reimbursedTotal || 0,
  ]);
  const csv = [hdr, ...rows].map(r => r.join(',')).join('\n');
  const a   = document.createElement('a');
  a.href     = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
  a.download = 'fintracky_all_' + new Date().toISOString().slice(0,10) + '.csv';
  a.click();
  showToast('CSV downloaded with PDF', 'success');
}

// ── Date filter (dedicated modal) ────────────────────
function openDateFilterPicker() {
  const modal = document.getElementById('dateFilterModal');
  const inp   = document.getElementById('dateFilterInput');
  if (!modal || !inp) return;
  inp.value = STATE.activeDateFilter || '';
  modal.classList.add('show');
  setTimeout(() => inp.focus(), 80);
}

function closeDateFilterModal() {
  const m = document.getElementById('dateFilterModal');
  if (m) m.classList.remove('show');
}

function applyDateFilter() {
  const val = document.getElementById('dateFilterInput')?.value || '';
  STATE.activeDateFilter = val;
  STATE.currentPage = 1;
  const lbl = val
    ? new Date(val + 'T00:00:00').toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' })
    : 'Any Date';
  document.getElementById('filterDateVal').textContent = lbl;
  const btn = document.getElementById('filterDateBtn');
  if (btn) btn.className = 'picker-btn' + (val ? ' pay-sel' : '');
  closeDateFilterModal();
  renderTable();
}

function clearDateFilter() {
  STATE.activeDateFilter = '';
  STATE.currentPage = 1;
  document.getElementById('filterDateVal').textContent = 'Any Date';
  const btn = document.getElementById('filterDateBtn');
  if (btn) btn.className = 'picker-btn';
  closeDateFilterModal();
  renderTable();
}

// ── Category tag filter as picker ─────────────────────
function openTagFilterPicker() {
  const overlay = document.getElementById('pickerOverlay');
  const title   = document.getElementById('pickerSheetTitle');
  const body    = document.getElementById('pickerSheetBody');
  if (!overlay || !body) return;
  title.textContent = 'Filter by Category';
  body.innerHTML = '';

  const cur = STATE.activeTagFilter || 'all';

  function makePill(label, val, isActive) {
    const s = document.createElement('span');
    s.className = 'sheet-pill' + (isActive ? ' sel-pay' : '');
    s.textContent = label;
    s.onclick = () => {
      STATE.activeTagFilter = val;
      STATE.currentPage = 1;
      const btn = document.getElementById('tagFilterBtn');
      const lbl = document.getElementById('tagFilterVal');
      if (lbl) lbl.textContent = val === 'all' ? 'All Categories' : val;
      if (btn) btn.className = 'picker-btn' + (val !== 'all' ? ' pay-sel' : '');
      // Also sync hidden tag-filter span
      document.querySelectorAll('#tagFilter .tag').forEach(t => {
        t.classList.toggle('active', t.dataset.cat === val);
      });
      renderTable();
      overlay.classList.remove('show');
      document.body.style.overflow = '';
    };
    return s;
  }

  body.appendChild(makePill('All Categories', 'all', cur === 'all'));

  getData().then(data => {
    const cats = [...new Set(data.map(d => d.category.split(' › ')[0]))].sort();
    cats.forEach(c => body.appendChild(makePill(c, c, c === cur)));
  });

  overlay.classList.add('show');
  document.body.style.overflow = 'hidden';
}
