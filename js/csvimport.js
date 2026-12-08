// js/csvimport.js — Import a bank statement CSV: parse, map columns, auto-suggest
// category/account, preview, then bulk-add as transactions. Everything runs
// entirely client-side — the CSV file never leaves the device.
'use strict';

let _csvRows   = null; // array of raw string arrays (excludes header row)
let _csvHeader = null; // array of header strings

// Import always targets the account you're currently VIEWING (matching the
// Balance tab), not the Entry form's separate account picker — those are
// two independent selections that can silently diverge. Uses the same
// shared resolver as Opening Balance / Net Worth so all three agree on
// what "the active account" concretely means.
function _importTargetAccountId() {
  return typeof resolveAccountId === 'function' ? resolveAccountId() : 'default';
}
function _importTargetAccountName() {
  const id = _importTargetAccountId();
  if (typeof getAccountById !== 'function') return id;
  return getAccountById(id)?.name || id;
}

// Shared "Opening Balance detected" card — used by CSV, Excel and PDF import
// previews. A styled toggle switch (matching the rest of the app) instead of
// a bare checkbox, with a hidden checkbox behind it so existing confirm-time
// `.checked` reads elsewhere don't need to change.
function _obDetectCardHtml(ob, checkboxId, label) {
  const dateLabel = new Date(ob.date + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  return `
    <div class="ob-detect-card">
      <div class="ob-detect-top">
        <div class="ob-detect-icon"><i class="bi bi-bank2"></i></div>
        <div class="ob-detect-info">
          <div class="ob-detect-title">Opening Balance Detected</div>
          <div class="ob-detect-date">${dateLabel}</div>
        </div>
        <div class="ob-detect-amt">${fmt(ob.amount)}</div>
      </div>
      <input type="checkbox" id="${checkboxId}" checked style="display:none">
      <div class="tog-row ob-detect-toggle" onclick="_toggleObCheckbox('${checkboxId}')">
        <i class="bi bi-plus-circle-fill" style="color:var(--accent);font-size:13px"></i>
        <span class="tog-label">${label || "Add to this account&rsquo;s Opening Balance"}</span>
        <span class="tog-state" id="${checkboxId}Lbl">On</span>
        <div class="tog-sw on" id="${checkboxId}Sw"></div>
      </div>
    </div>`;
}
function _toggleObCheckbox(checkboxId) {
  const cb = document.getElementById(checkboxId);
  if (!cb) return;
  cb.checked = !cb.checked;
  const sw  = document.getElementById(checkboxId + 'Sw');
  const lbl = document.getElementById(checkboxId + 'Lbl');
  if (sw)  sw.classList.toggle('on', cb.checked);
  if (lbl) lbl.textContent = cb.checked ? 'On' : 'Off';
}

// ── Minimal RFC4180-ish CSV parser (handles quoted fields with commas) ──
function _parseCsvText(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i+1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i+1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(f => f.trim() !== '')) rows.push(row);
        row = [];
      } else field += c;
    }
  }
  if (field !== '' || row.length) { row.push(field); if (row.some(f => f.trim() !== '')) rows.push(row); }
  return rows;
}

function openCsvImportPicker() {
  const el = document.getElementById('csvFileInput');
  if (el) el.click();
}

// ── Step 0: pick a file type ──────────────────────────
function openImportTypeSelector() {
  const body = document.getElementById('csvImportBody');
  body.innerHTML = `
    ${_importTargetBannerHtml()}
    <p style="font-size:12px;color:var(--muted);margin-bottom:14px">
      What format is your bank statement in? Everything is parsed on your device — nothing is uploaded anywhere.
    </p>
    <div class="import-type-grid">
      <button type="button" class="import-type-btn" onclick="document.getElementById('csvFileInput').click()">
        <i class="bi bi-filetype-csv"></i>
        <div><span>CSV</span><small>Comma-separated file exported from netbanking</small></div>
      </button>
      <button type="button" class="import-type-btn" onclick="document.getElementById('excelFileInput').click()">
        <i class="bi bi-file-earmark-excel-fill"></i>
        <div><span>Excel</span><small>.xlsx or .xls download</small></div>
      </button>
      <button type="button" class="import-type-btn" onclick="document.getElementById('pdfFileInput').click()">
        <i class="bi bi-file-earmark-pdf-fill"></i>
        <div><span>PDF <span style="font-size:9px;color:var(--orange);font-weight:700">BETA</span></span><small>Text-based statement PDF (not a scanned photo)</small></div>
      </button>
    </div>
    <div class="modal-actions" style="margin-top:14px">
      <button class="btn btn-muted" onclick="closeCsvImport()" style="flex:1">Cancel</button>
    </div>`;
  document.getElementById('csvImportModal').classList.add('show');
}

// Shown at every step of the import wizard so which account gets the
// imported transactions (and any detected Opening Balance) is never
// ambiguous — switch the account elsewhere first if this isn't the right one.
function _importTargetBannerHtml() {
  return `
    <div style="display:flex;align-items:center;gap:8px;background:rgba(240,192,64,.08);border:1px solid rgba(240,192,64,.25);border-radius:8px;padding:9px 12px;margin-bottom:14px">
      <i class="bi bi-bank2" style="color:var(--accent);font-size:13px"></i>
      <span style="font-size:11.5px;color:var(--text)">Importing into: <b style="color:var(--accent)">${escHtml(_importTargetAccountName())}</b></span>
    </div>`;
}

function handleCsvFileSelect(inputEl) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const allRows = _parseCsvText(String(reader.result));
    if (allRows.length < 2) { showToast('Could not find any rows in this file', 'error'); return; }
    _csvHeader = allRows[0];
    _csvRows   = allRows.slice(1);
    renderCsvMappingStep();
    document.getElementById('csvImportModal').classList.add('show');
  };
  reader.onerror = () => showToast('Could not read file', 'error');
  reader.readAsText(file);
  inputEl.value = '';
}

function closeCsvImport() {
  document.getElementById('csvImportModal').classList.remove('show');
  _csvRows = null; _csvHeader = null;
}

// ── Excel (.xlsx/.xls) — reuses the same mapping/preview/import pipeline ──
function handleExcelFileSelect(inputEl) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;
  if (typeof XLSX === 'undefined') {
    showToast('Excel support failed to load — check your internet connection and try again', 'error');
    inputEl.value = ''; return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const wb = XLSX.read(new Uint8Array(reader.result), { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' })
        .map(r => r.map(c => (c === null || c === undefined) ? '' : String(c)))
        .filter(r => r.some(c => c.trim() !== ''));
      if (rows.length < 2) { showToast('Could not find any rows in this sheet', 'error'); return; }
      _csvHeader = rows[0];
      _csvRows   = rows.slice(1);
      renderCsvMappingStep();
      document.getElementById('csvImportModal').classList.add('show');
    } catch (e) {
      showToast('Could not read this Excel file', 'error');
    }
  };
  reader.onerror = () => showToast('Could not read file', 'error');
  reader.readAsArrayBuffer(file);
  inputEl.value = '';
}

// ── Step 1: column mapping ────────────────────────────
function renderCsvMappingStep() {
  const body = document.getElementById('csvImportBody');
  const opts = _csvHeader.map((h, i) => `<option value="${i}">${escHtml(h || 'Column ' + (i+1))}</option>`).join('');
  body.innerHTML = `
    ${_importTargetBannerHtml()}
    <p style="font-size:12px;color:var(--muted);margin-bottom:12px">
      Found ${_csvRows.length} rows. Tell us which columns are which — this only runs on your device.
    </p>
    <label>Date column</label>
    <select id="csvColDate">${opts}</select>
    <label style="margin-top:10px;display:block">Description / Narration column</label>
    <select id="csvColDesc">${opts}</select>
    <label style="margin-top:10px;display:block">Amount format</label>
    <div class="rec-freq-grid" style="grid-template-columns:repeat(2,1fr);margin-bottom:10px">
      <button type="button" class="rec-freq-btn active" id="csvFmtSplit" onclick="setCsvAmountFormat('split')">Separate Debit/Credit</button>
      <button type="button" class="rec-freq-btn" id="csvFmtSingle" onclick="setCsvAmountFormat('single')">Single Amount column</button>
    </div>
    <div id="csvSplitCols">
      <label>Debit column</label>
      <select id="csvColDebit">${opts}</select>
      <label style="margin-top:10px;display:block">Credit column</label>
      <select id="csvColCredit">${opts}</select>
    </div>
    <div id="csvSingleCols" style="display:none">
      <label>Amount column <span style="color:var(--muted);font-weight:400;font-size:11px">(negative = expense, positive = income)</span></label>
      <select id="csvColAmount">${opts}</select>
    </div>
    <label style="margin-top:10px;display:block">Balance column <span style="color:var(--muted);font-weight:400;font-size:11px">(optional — lets us detect an Opening Balance row)</span></label>
    <select id="csvColBalance"><option value="-1">— None —</option>${opts}</select>
    <div class="modal-actions" style="margin-top:14px">
      <button class="btn btn-accent" onclick="renderCsvPreviewStep()" style="flex:1">
        <i class="bi bi-arrow-right-circle"></i> Preview Import
      </button>
      <button class="btn btn-muted" onclick="closeCsvImport()" style="flex:1">Cancel</button>
    </div>`;

  // Best-effort auto-detect based on header names
  const findCol = (keywords) => _csvHeader.findIndex(h => keywords.some(k => (h||'').toLowerCase().includes(k)));
  const dateIdx = findCol(['date']);
  const descIdx = findCol(['narration','description','particulars','details','remarks']);
  const debitIdx  = findCol(['debit','withdrawal']);
  const creditIdx = findCol(['credit','deposit']);
  const amountIdx = findCol(['amount']);
  const balanceIdx = findCol(['balance']);
  if (dateIdx  >= 0) document.getElementById('csvColDate').value  = dateIdx;
  if (descIdx  >= 0) document.getElementById('csvColDesc').value  = descIdx;
  if (debitIdx >= 0) document.getElementById('csvColDebit').value = debitIdx;
  if (creditIdx>= 0) document.getElementById('csvColCredit').value= creditIdx;
  if (balanceIdx>=0) document.getElementById('csvColBalance').value = balanceIdx;
  if (amountIdx>= 0 && debitIdx < 0 && creditIdx < 0) {
    document.getElementById('csvColAmount').value = amountIdx;
    setCsvAmountFormat('single');
  }
}

function setCsvAmountFormat(fmt) {
  document.getElementById('csvFmtSplit').classList.toggle('active', fmt === 'split');
  document.getElementById('csvFmtSingle').classList.toggle('active', fmt === 'single');
  document.getElementById('csvSplitCols').style.display  = fmt === 'split'  ? 'block' : 'none';
  document.getElementById('csvSingleCols').style.display = fmt === 'single' ? 'block' : 'none';
  STATE._csvAmountFormat = fmt;
}

// ── PDF (beta) — text-based statements only, not scanned images ──
// PDF table layouts vary wildly between banks, so this is a best-effort
// line-by-line heuristic: every parsed row is shown for review before
// anything is imported, same as the other formats.
let _pdfCandidates = null;

async function handlePdfFileSelect(inputEl) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;
  if (typeof pdfjsLib === 'undefined') {
    showToast('PDF support failed to load — check your internet connection and try again', 'error');
    inputEl.value = ''; return;
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';

  showToast('Reading PDF…', 'info');
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const bytes = new Uint8Array(reader.result);
      const lines = await _extractPdfLinesWithPassword(bytes);
      if (lines === null) return; // user cancelled the password prompt
      const cols  = _detectPdfColumns(lines);
      const parsed = lines
        .map(l => cols ? _parsePdfRowWithColumns(l, cols) : _parsePdfLine(l.text))
        .filter(Boolean);
      const obCandidate = parsed.find(c => c.__openingBalance) || null;
      const candidates  = parsed.filter(c => !c.__openingBalance);
      if (!candidates.length && !obCandidate) {
        const body = document.getElementById('csvImportBody');
        body.innerHTML = `
          <p style="font-size:12px;color:var(--red);margin-bottom:10px"><i class="bi bi-exclamation-triangle-fill"></i> Couldn't find any transaction lines in this PDF.</p>
          <p style="font-size:11px;color:var(--muted);margin-bottom:14px">This usually means the PDF is a scanned image (not selectable text) or uses a layout this beta parser doesn't recognize yet. A CSV or Excel export from your bank will work more reliably.</p>
          <div class="modal-actions"><button class="btn btn-muted" onclick="closeCsvImport()" style="flex:1">Close</button></div>`;
        document.getElementById('csvImportModal').classList.add('show');
        return;
      }
      renderPdfPreviewStep(candidates, !!cols, obCandidate);
      document.getElementById('csvImportModal').classList.add('show');
    } catch (e) {
      showToast('Could not read this PDF', 'error');
    }
  };
  reader.onerror = () => showToast('Could not read file', 'error');
  reader.readAsArrayBuffer(file);
  inputEl.value = '';
}

// Bank statement PDFs are very often password-protected (usually your PAN,
// DOB, or account number). Tries opening normally first; if pdf.js reports
// it needs a password, prompts for one and retries — looping so a mistyped
// password can be corrected without re-selecting the file. Returns null if
// the user cancels.
async function _extractPdfLinesWithPassword(bytes) {
  let password = undefined;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await _extractPdfLines(bytes, password);
    } catch (e) {
      const needsPassword = e && e.name === 'PasswordException';
      if (!needsPassword) throw e;
      const wrongPassword = e.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD;
      password = await showPromptDialog({
        title: wrongPassword ? 'Incorrect Password' : 'Password Protected PDF',
        icon: '🔒',
        msg: wrongPassword
          ? 'That password didn\'t work. Bank statements are usually locked with your PAN, date of birth, or account number — try again.'
          : 'This bank statement is password protected. Enter the password to open it (often your PAN, date of birth, or account number).',
        inputType: 'password',
        placeholder: 'PDF password',
        okLabel: 'Unlock',
      });
      if (!password) return null; // cancelled
    }
  }
  showToast('Too many incorrect attempts', 'error');
  return null;
}

// Extracts lines keeping each word's x-position, so we can later tell which
// table column a number fell under (rather than guessing from word order).
async function _extractPdfLines(data, password) {
  const pdf = await pdfjsLib.getDocument({ data, password }).promise;
  const lines = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const rows = new Map();
    content.items.forEach(item => {
      const y = Math.round(item.transform[5]);
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push(item);
    });
    const sortedY = [...rows.keys()].sort((a, b) => b - a); // top to bottom
    sortedY.forEach(y => {
      const tokens = rows.get(y)
        .sort((a, b) => a.transform[4] - b.transform[4])
        .map(i => ({ str: i.str.trim(), x: i.transform[4] }))
        .filter(t => t.str !== '');
      if (!tokens.length) return;
      lines.push({ text: tokens.map(t => t.str).join(' ').replace(/\s+/g, ' ').trim(), tokens });
    });
  }
  return lines.filter(l => l.text.length > 3);
}

// Look for a header row containing "Date" plus a Debit/Credit-style column,
// and record each column's x-position so data rows can be matched to the
// correct column instead of assumed by number order.
function _detectPdfColumns(lines) {
  for (const line of lines) {
    if (!/\bdate\b/i.test(line.text)) continue;
    if (!/debit|credit|withdrawal|deposit/i.test(line.text)) continue;
    const cols = {};
    line.tokens.forEach(t => {
      const s = t.str.toLowerCase().replace(/[^a-z]/g, '');
      if (s === 'debit' || s === 'withdrawal') cols.debit = t.x;
      else if (s === 'credit' || s === 'deposit') cols.credit = t.x;
      else if (s === 'balance') cols.balance = t.x;
    });
    if (cols.debit !== undefined || cols.credit !== undefined) return cols;
  }
  return null;
}

// Column-aware row parser: matches each numeric token to its nearest known
// column (Debit / Credit / Balance) by x-position, so e.g. a lone number in
// the Balance column (like an "Opening Balance" row) is correctly ignored
// rather than mistaken for a transaction amount.
function _parsePdfRowWithColumns(line, cols) {
  const dateMatch = line.text.match(/^(\d{1,2}[\/\-][A-Za-z0-9]{2,9}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})/);
  if (!dateMatch) return null;
  const dateVal = _parseCsvDate(dateMatch[1]);
  if (!dateVal) return null;

  const numTokens = line.tokens.filter(t => /^[\d,]+\.\d{2}$/.test(t.str));
  if (!numTokens.length) return null;

  const nearestCol = x => {
    let best = null, bestDist = Infinity;
    ['debit', 'credit', 'balance'].forEach(k => {
      if (cols[k] === undefined) return;
      const d = Math.abs(cols[k] - x);
      if (d < bestDist) { bestDist = d; best = k; }
    });
    return best;
  };

  let debit = 0, credit = 0, balance = null;
  numTokens.forEach(t => {
    const col = nearestCol(t.x);
    const val = parseFloat(t.str.replace(/,/g, ''));
    if (col === 'debit') debit += val;
    else if (col === 'credit') credit += val;
    else if (col === 'balance') balance = val;
  });

  let desc = line.text.slice(dateMatch[0].length).trim();
  numTokens.forEach(t => { desc = desc.replace(t.str, ''); });
  desc = desc.replace(/\b(dr|cr)\b/gi, '').replace(/\s+/g, ' ').trim().slice(0, 60);

  if (!debit && !credit) {
    // No transaction amount — but if there's a lone balance figure (typically
    // an "Opening Balance" row), surface it as an opening-balance candidate
    // instead of silently dropping the information.
    if (balance !== null) return { __openingBalance: true, date: dateVal, amount: balance, desc };
    return null;
  }

  return debit
    ? { date: dateVal, amount: debit, desc, type: 'debit' }
    : { date: dateVal, amount: credit, desc, type: 'credit' };
}

// Fallback for PDFs where no recognizable header row was found — heuristic:
// leading date token, then description, then the LAST decimal amount on the
// line (if there are 2+ numbers, assume the second-to-last is the amount and
// the last is a running balance).
function _parsePdfLine(line) {
  const dateMatch = line.match(/^(\d{1,2}[\/\-][A-Za-z0-9]{2,9}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})/);
  if (!dateMatch) return null;
  const dateVal = _parseCsvDate(dateMatch[1]);
  if (!dateVal) return null;

  const nums = [...line.matchAll(/[\d,]+\.\d{2}/g)].map(m => m[0]);
  if (!nums.length) return null;

  const amountStr = nums.length >= 2 ? nums[nums.length - 2] : nums[nums.length - 1];
  const amt = parseFloat(amountStr.replace(/,/g, ''));
  if (!amt) return null;

  let desc = line.slice(dateMatch[0].length).trim();
  nums.forEach(n => { desc = desc.replace(n, ''); });
  desc = desc.replace(/\b(dr|cr|debit|credit)\b/gi, '').replace(/\s+/g, ' ').trim().slice(0, 60);

  const isCredit = /\bcr\b|\bcredit\b/i.test(line);
  const isDebit  = /\bdr\b|\bdebit\b/i.test(line);
  const type = isCredit && !isDebit ? 'credit' : 'debit'; // ambiguous → default to debit, reviewed before import anyway

  return { date: dateVal, amount: amt, desc, type };
}

function renderPdfPreviewStep(candidates, usedColumns, obCandidate) {
  _pdfCandidates = candidates;
  STATE._pdfObCandidate = obCandidate || null;
  const acctId = _importTargetAccountId();
  const body = document.getElementById('csvImportBody');
  const rows = candidates.slice(0, 40).map((c, i) => `
    <label class="s-row" style="cursor:pointer;align-items:flex-start">
      <span style="display:flex;align-items:flex-start;gap:8px">
        <input type="checkbox" checked data-pdf-idx="${i}" style="margin-top:3px">
        <span class="s-cat" style="max-width:180px">${new Date(c.date+'T00:00:00').toLocaleDateString('en-IN',{day:'2-digit',month:'short'})} · ${escHtml(c.desc || '(no description found)')}</span>
      </span>
      <span class="s-amt" style="color:${c.type==='credit'?'var(--green)':'var(--red)'}">${c.type==='credit'?'+':'-'}${fmt(c.amount)}</span>
    </label>`).join('');

  const obHtml = obCandidate ? _obDetectCardHtml(obCandidate, 'pdfObCheckbox') : '';

  body.innerHTML = `
    ${_importTargetBannerHtml()}
    <p style="font-size:12px;color:var(--muted);margin-bottom:6px">
      ${candidates.length ? `Found <b>${candidates.length}</b> possible transaction${candidates.length!==1?'s':''}${candidates.length > 40 ? ' (showing first 40)' : ''}.` : 'No transaction rows found.'}
      ${usedColumns
        ? '<span style="color:var(--green)">✓ Debit/Credit columns detected</span> — but still worth a quick check.'
        : '<span style="color:var(--orange)">No column headers detected — using a rougher line-based guess.</span> Review carefully, especially the debit/credit direction.'}
    </p>
    ${obHtml}
    ${candidates.length ? `<div style="max-height:300px;overflow-y:auto;margin:10px 0">${rows}</div>` : ''}
    <div class="modal-actions">
      <button class="btn btn-inc" onclick="confirmPdfImport()" style="flex:1"><i class="bi bi-check-circle"></i> ${candidates.length ? 'Import Selected' : 'Add to Opening Balance'}</button>
      <button class="btn btn-muted" onclick="closeCsvImport()" style="flex:1">Cancel</button>
    </div>`;

  window._pdfImportAcctId = acctId;
}

async function confirmPdfImport() {
  const checked = [...document.querySelectorAll('[data-pdf-idx]:checked')].map(el => Number(el.dataset.pdfIdx));
  const acctId = window._pdfImportAcctId || 'default';
  const records = checked.map(i => {
    const c = _pdfCandidates[i];
    return {
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      date: c.date,
      amount: c.amount.toFixed(2),
      category: c.type === 'debit' ? _suggestCategoryFromText(c.desc) : 'Other Income',
      payment: 'Bank Transfer',
      note: '',
      merchant: c.desc,
      type: c.type,
      recurring: false, recFreq: null, recEndType: null, recCount: null, recEndDate: null, reminderDay: null,
      entryOrder: Date.now() + Math.random(),
      account: acctId,
      importedFromCsv: true,
    };
  });

  const obCheckbox = document.getElementById('pdfObCheckbox');
  let obMsg = '';
  if (STATE._pdfObCandidate && obCheckbox && obCheckbox.checked) {
    const ob = STATE._pdfObCandidate;
    const newTotal = await _applyImportedOpeningBalance(ob, acctId);
    obMsg = ` and added ${fmt(ob.amount)} to Opening Balance (now ${fmt(newTotal)})`;
  }

  if (!records.length && !obMsg) { showToast('Nothing selected', 'error'); return; }

  if (records.length) {
    const data = await getAllData();
    data.push(...records);
    await saveData(data);
  }
  _pdfCandidates = null;
  STATE._pdfObCandidate = null;
  closeCsvImport();
  showToast(`Imported ${records.length} transactions${obMsg}`, 'success');
  addLog('PDF import: ' + records.length + ' records', '📥');
  await renderBalance(); buildTagFilters(); buildMonthFilter(); renderTable(); updateTxBadge();
  if (typeof renderBudget === 'function') renderBudget();
}
function _suggestCategoryFromText(desc) {
  const d = (desc || '').toLowerCase();
  if (!d) return 'Other';
  for (const [topCat, subs] of Object.entries(SUB_CAT_MAP)) {
    for (const sub of subs) {
      if (sub.length > 3 && d.includes(sub.toLowerCase())) return topCat;
    }
    if (topCat.length > 3 && d.includes(topCat.toLowerCase())) return topCat;
  }
  return 'Other';
}

const _MONTHS = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12 };

function _parseCsvDate(raw) {
  let s = (raw || '').trim();
  if (!s) return null;
  // Strip a trailing time component if present (e.g. "07/07/2026 10:23:45")
  s = s.replace(/\s+\d{1,2}:\d{2}(:\d{2})?\s*(AM|PM|am|pm)?$/, '').trim();

  // ISO: YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (m) { const [, y, mo, d] = m; return `${y}-${mo.padStart(2,'0')}-${d.padStart(2,'0')}`; }

  // DD Mon YYYY / DD-Mon-YYYY / DD Mon, YYYY  (e.g. "07 Jul 2026", "07-Jul-2026")
  m = s.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s\-,]+(\d{2,4})$/);
  if (m) {
    const [, d, monRaw, yRaw] = m;
    const mo = _MONTHS[monRaw.toLowerCase().slice(0,4).replace('sept','sep').slice(0,3)] || _MONTHS[monRaw.toLowerCase().slice(0,3)];
    if (mo) { const y = yRaw.length === 2 ? '20' + yRaw : yRaw; return `${y}-${String(mo).padStart(2,'0')}-${d.padStart(2,'0')}`; }
  }

  // Mon DD, YYYY / Mon DD YYYY  (e.g. "Jul 07, 2026")
  m = s.match(/^([A-Za-z]{3,9})[\s\-]+(\d{1,2}),?\s+(\d{2,4})$/);
  if (m) {
    const [, monRaw, d, yRaw] = m;
    const mo = _MONTHS[monRaw.toLowerCase().slice(0,3)];
    if (mo) { const y = yRaw.length === 2 ? '20' + yRaw : yRaw; return `${y}-${String(mo).padStart(2,'0')}-${d.padStart(2,'0')}`; }
  }

  // DD/MM/YYYY or DD-MM-YYYY (also tolerates MM/DD/YYYY by swapping if the
  // first part is > 12, since it can't be a month)
  m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) {
    let [, a, b, yy] = m;
    if (yy.length === 2) yy = '20' + yy;
    let dd = a, mo = b;
    if (Number(a) > 12 && Number(b) <= 12) { dd = a; mo = b; }        // clearly DD/MM
    else if (Number(b) > 12 && Number(a) <= 12) { dd = b; mo = a; }   // clearly MM/DD → swap to DD/MM
    return `${yy}-${mo.padStart(2,'0')}-${dd.padStart(2,'0')}`;
  }

  return null;
}

function _buildCsvRecords() {
  const dateCol = Number(document.getElementById('csvColDate').value);
  const descCol = Number(document.getElementById('csvColDesc').value);
  const fmt_ = STATE._csvAmountFormat || 'split';
  const debitCol   = fmt_ === 'split'  ? Number(document.getElementById('csvColDebit').value)  : null;
  const creditCol  = fmt_ === 'split'  ? Number(document.getElementById('csvColCredit').value) : null;
  const amountCol  = fmt_ === 'single' ? Number(document.getElementById('csvColAmount').value) : null;
  const balanceSel = document.getElementById('csvColBalance');
  const balanceCol = balanceSel && Number(balanceSel.value) >= 0 ? Number(balanceSel.value) : null;
  const acctId = _importTargetAccountId();

  const records = [];
  const skipped = { badDate: [], noAmount: 0 };
  let obCandidate = null; // first no-debit/no-credit row that has a balance figure

  _csvRows.forEach(row => {
    const dateRaw = row[dateCol];
    const dateVal = _parseCsvDate(dateRaw);
    const desc    = (row[descCol] || '').trim();
    if (!dateVal) { if (skipped.badDate.length < 3) skipped.badDate.push(dateRaw); return; }

    let amt = 0, type = null;
    if (fmt_ === 'split') {
      const debit  = parseFloat((row[debitCol]  || '0').replace(/[,₹\s]/g, '')) || 0;
      const credit = parseFloat((row[creditCol] || '0').replace(/[,₹\s]/g, '')) || 0;
      if (debit > 0)       { amt = debit;  type = 'debit'; }
      else if (credit > 0) { amt = credit; type = 'credit'; }
      else {
        skipped.noAmount++;
        if (!obCandidate && balanceCol !== null) {
          const balVal = parseFloat((row[balanceCol] || '').replace(/[,₹\s]/g, ''));
          if (!isNaN(balVal)) obCandidate = { date: dateVal, amount: balVal, desc: desc || 'Opening Balance' };
        }
        return;
      }
    } else {
      const raw = parseFloat((row[amountCol] || '0').replace(/[,₹\s]/g, '')) || 0;
      if (raw === 0) {
        skipped.noAmount++;
        if (!obCandidate && balanceCol !== null) {
          const balVal = parseFloat((row[balanceCol] || '').replace(/[,₹\s]/g, ''));
          if (!isNaN(balVal)) obCandidate = { date: dateVal, amount: balVal, desc: desc || 'Opening Balance' };
        }
        return;
      }
      amt = Math.abs(raw);
      type = raw < 0 ? 'debit' : 'credit';
    }

    records.push({
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      date: dateVal,
      amount: amt.toFixed(2),
      category: type === 'debit' ? _suggestCategoryFromText(desc) : 'Other Income',
      payment: 'Bank Transfer',
      note: '',
      merchant: desc.slice(0, 60),
      type,
      recurring: false, recFreq: null, recEndType: null, recCount: null, recEndDate: null, reminderDay: null,
      entryOrder: Date.now() + Math.random(),
      account: acctId,
      importedFromCsv: true,
    });
  });
  records._skipped = skipped;
  records._obCandidate = obCandidate;
  return records;
}

// Adds an imported bank-statement Opening Balance figure to the account's
// EXISTING opening balance rather than overwriting it — and preserves
// whatever Cash figure was already set (the importer only ever detects an
// Online/bank balance). Always targets the exact account the imported
// transactions are tagged with, not whatever account happens to be "active"
// elsewhere in the app (those can differ, which previously caused the
// opening balance to silently save against the wrong account).
async function _applyImportedOpeningBalance(ob, acctId) {
  const existing = (await getOpeningBalance(acctId)) || { online: 0, cash: 0, note: '' };
  const newOnline = Number(existing.online || 0) + Number(ob.amount);
  await saveOpeningBalance({
    online: newOnline,
    cash:   Number(existing.cash || 0),
    date:   ob.date,
    note:   existing.note ? existing.note + '; Imported from bank statement' : 'Imported from bank statement',
    setAt:  new Date().toISOString(),
  }, acctId);
  return newOnline;
}

// ── Step 2: preview ────────────────────────────────────
function renderCsvPreviewStep() {
  const records = _buildCsvRecords();
  if (!records.length) {
    const skipped = records._skipped || { badDate: [], noAmount: 0 };
    const ob = records._obCandidate;
    const body = document.getElementById('csvImportBody');
    body.innerHTML = `
      ${_importTargetBannerHtml()}
      <p style="font-size:12px;color:var(--red);margin-bottom:10px">
        <i class="bi bi-exclamation-triangle-fill"></i> Couldn't parse any transaction rows with this mapping.
      </p>
      ${skipped.badDate.length ? `
        <p style="font-size:11px;color:var(--muted);margin-bottom:6px">
          The Date column didn't match a recognized format. Sample raw value${skipped.badDate.length>1?'s':''} found:
        </p>
        <div style="font-family:'DM Mono',monospace;font-size:11px;background:var(--surface2);border-radius:8px;padding:8px 10px;margin-bottom:10px">
          ${skipped.badDate.map(v => escHtml(String(v ?? '(empty)'))).join('<br>')}
        </div>
        <p style="font-size:11px;color:var(--muted);margin-bottom:10px">
          Double-check you picked the actual Date column — a wrong column (or a summary/footer row in the file) is the usual cause.
        </p>` : ''}
      ${skipped.noAmount > 0 ? `<p style="font-size:11px;color:var(--muted);margin-bottom:10px">${skipped.noAmount} row(s) had no debit/credit amount and were skipped.</p>` : ''}
      ${ob ? `
        ${_obDetectCardHtml(ob, 'csvObOnlyCheckbox')}
        <div class="modal-actions">
          <button class="btn btn-inc" onclick="confirmObOnly()" style="flex:1"><i class="bi bi-check-circle"></i> Add to Opening Balance</button>
          <button class="btn btn-muted" onclick="renderCsvMappingStep()" style="flex:1">Back</button>
        </div>` : `
      <div class="modal-actions">
        <button class="btn btn-muted" onclick="renderCsvMappingStep()" style="flex:1">Back to Mapping</button>
        <button class="btn btn-muted" onclick="closeCsvImport()" style="flex:1">Cancel</button>
      </div>`}`;
    if (ob) STATE._csvObCandidate = ob;
    return;
  }
  STATE._csvPendingRecords = records;
  STATE._csvObCandidate = records._obCandidate || null;
  const body = document.getElementById('csvImportBody');
  const preview = records.slice(0, 6).map(r => `
    <div class="s-row">
      <span class="s-cat">${new Date(r.date+'T00:00:00').toLocaleDateString('en-IN',{day:'2-digit',month:'short'})} · ${escHtml(r.merchant || r.category)}</span>
      <span class="s-amt" style="color:${r.type==='credit'?'var(--green)':'var(--red)'}">${r.type==='credit'?'+':'-'}${fmt(r.amount)}</span>
    </div>
    <div style="font-size:10px;color:var(--muted);margin-bottom:4px">Suggested category: ${escHtml(r.category)}</div>`).join('');

  const ob = STATE._csvObCandidate;
  const obHtml = ob ? _obDetectCardHtml(ob, 'csvObCheckbox') : '';

  body.innerHTML = `
    ${_importTargetBannerHtml()}
    <p style="font-size:12px;color:var(--muted);margin-bottom:10px">
      Ready to import <b>${records.length}</b> transaction${records.length!==1?'s':''}. Categories are auto-suggested —
      you can edit any entry afterwards from the Ledger.
    </p>
    ${obHtml}
    <div style="max-height:260px;overflow-y:auto;margin-bottom:12px">${preview}${records.length > 6 ? `<div style="font-size:10px;color:var(--muted);margin-top:4px">+${records.length-6} more</div>` : ''}</div>
    <div class="modal-actions">
      <button class="btn btn-inc" onclick="confirmCsvImport()" style="flex:1">
        <i class="bi bi-check-circle"></i> Import ${records.length}
      </button>
      <button class="btn btn-muted" onclick="renderCsvMappingStep()" style="flex:1">Back</button>
    </div>`;
}

async function confirmObOnly() {
  const ob = STATE._csvObCandidate;
  if (!ob) return;
  const acctId = _importTargetAccountId();
  const newTotal = await _applyImportedOpeningBalance(ob, acctId);
  STATE._csvObCandidate = null;
  closeCsvImport();
  showToast(`Added ${fmt(ob.amount)} to Opening Balance — now ${fmt(newTotal)}`, 'success');
  addLog('Opening balance updated via import', '🏦');
  await renderBalance();
}

// ── Step 3: commit ─────────────────────────────────────
async function confirmCsvImport() {
  const records = STATE._csvPendingRecords || [];
  if (!records.length) return;
  const data = await getAllData();
  data.push(...records);
  await saveData(data);

  let obMsg = '';
  const obCheckbox = document.getElementById('csvObCheckbox');
  if (STATE._csvObCandidate && obCheckbox && obCheckbox.checked) {
    const ob = STATE._csvObCandidate;
    const acctId = _importTargetAccountId();
    const newTotal = await _applyImportedOpeningBalance(ob, acctId);
    obMsg = ` and added ${fmt(ob.amount)} to Opening Balance (now ${fmt(newTotal)})`;
  }
  STATE._csvPendingRecords = null;
  STATE._csvObCandidate = null;
  closeCsvImport();
  showToast(`Imported ${records.length} transactions${obMsg}`, 'success');
  addLog('CSV import: ' + records.length + ' records', '📥');
  await renderBalance(); buildTagFilters(); buildMonthFilter(); renderTable(); updateTxBadge();
  if (typeof renderBudget === 'function') renderBudget();
}
