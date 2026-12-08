// js/entries.js — Add / edit / delete transactions & entry type toggle
'use strict';

// ── Entry type toggle ────────────────────────────────
function setType(type) {
  STATE.entryType = type;
  // Ensure date always has today's value
  const dateEl = document.getElementById('entryDate');
  if (dateEl && !dateEl.value) dateEl.value = new Date().toISOString().slice(0, 10);

  // Reset all toggle buttons
  document.getElementById('ettExp').className = 'ett-btn';
  document.getElementById('ettInc').className = 'ett-btn';
  document.getElementById('ettGrp').className = 'ett-btn';

  // Activate selected
  if (type === 'expense') document.getElementById('ettExp').className = 'ett-btn exp-on';
  if (type === 'income')  document.getElementById('ettInc').className = 'ett-btn inc-on';
  if (type === 'group')   document.getElementById('ettGrp').className = 'ett-btn grp-on';

  // Show/hide category sections
  document.getElementById('secExpCat').style.display = (type === 'expense' || type === 'group') ? 'block' : 'none';
  document.getElementById('secIncCat').style.display = type === 'income' ? 'block' : 'none';
  document.getElementById('secGrp').style.display    = type === 'group'  ? 'block' : 'none';
  const recChip = document.getElementById('chipRecurring');
  if (recChip) recChip.style.display = type === 'group' ? 'none' : '';
  if (type === 'group') {
    const recPanel = document.getElementById('panelRecurring');
    if (recPanel && recPanel.style.display !== 'none') toggleExtraSection('recurring'); // collapse it if open
  }

  // Payee label & icon
  const pl = document.getElementById('payeeLabel');
  const pi = document.getElementById('payeeIcon');
  if (type === 'expense') { pl.textContent = 'Paid To';          pi.className = 'bi bi-shop ac-icon'; }
  if (type === 'income')  { pl.textContent = 'Received From';    pi.className = 'bi bi-person-fill ac-icon'; }
  if (type === 'group')   { pl.textContent = 'Venue / Occasion'; pi.className = 'bi bi-people-fill ac-icon'; }

  // Submit button style
  const sb = document.getElementById('submitBtn');
  if (type === 'expense') { sb.className = 'btn btn-exp';  sb.innerHTML = '<i class="bi bi-dash-circle-fill"></i> Add Expense'; }
  if (type === 'income')  { sb.className = 'btn btn-inc';  sb.innerHTML = '<i class="bi bi-plus-circle-fill"></i> Add Income'; }
  if (type === 'group')   { sb.className = 'btn btn-blue'; sb.innerHTML = '<i class="bi bi-people-fill"></i> Save Group Expense'; }

  // Auto-add first person row for group
  if (type === 'group' && document.getElementById('personRows').children.length === 0) addPerson(false);

  // Hide custom input boxes when switching type
  ['payCustomBox','incCustomBox'].forEach(id => {
    const el = document.getElementById(id); if (el) el.classList.add('hidden-custom-box');
  });
  const otherBox = document.getElementById('otherBox'); if (otherBox) otherBox.style.display = 'none';
  ['payCustomInput','incCustomInput','otherInput'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  // Update merchant visibility based on type
  updateMerchantVisibility();
}

// ── Submit ───────────────────────────────────────────
let _forceEntry = false; // set true to bypass deficit check once

async function _submitEntryForced() { _forceEntry = true; await submitEntry(); }

async function submitEntry() {
  const dateVal  = document.getElementById('entryDate').value;
  const amt      = Number(document.getElementById('amount').value);
  const merchant = document.getElementById('merchant').value.trim();

  if (!dateVal)         { showToast('Please select a date','error'); return; }
  if (!amt || amt <= 0) { showToast('Enter a valid amount','error'); return; }

  const paySubVal = document.getElementById('paymentSub')?.value;
  const isCreditCardSpend = paySubVal === 'Credit Card' && (STATE.entryType === 'expense' || STATE.entryType === 'group');
  if (isCreditCardSpend && !STATE.selectedCreditCardId) {
    showToast('Select which credit card this was on', 'error');
    return;
  }

  // Block expense / group if net balance is zero or negative — doesn't
  // apply to credit card spending, since that money isn't coming out of
  // your Online/Cash balance right now.
  if ((STATE.entryType === 'expense' || STATE.entryType === 'group') && !isCreditCardSpend) {
    const data = await getData(); // filtered to current account view (or all)
    const obCombined = await getCombinedOpeningBalance();
    const obOnline = obCombined.online;
    const obCash   = obCombined.cash;
    let credit=0, debit=0, reimb=0;
    data.forEach(d => {
      const a = Number(d.amount);
      if (d.type==='credit') credit+=a;
      else { debit+=a; if(d.isGroup&&d.reimbursedTotal) reimb+=Number(d.reimbursedTotal); }
    });
    const netLeft = obOnline + obCash + credit - (debit - reimb);
    if (netLeft <= 0 && !_forceEntry) {
      showConfirm({
        title: 'Going into deficit',
        msg: `Your net balance is ${fmt(netLeft)}. You have no funds left. Tap "Add Anyway" to continue or Cancel to go back.`,
        icon: '⚠️', okLabel: 'Add Anyway', okClass: 'btn-accent',
        onOk: () => {
          // Bypass deficit check and submit directly
          _submitEntryForced();
        }
      });
      return;
    }
  }

  if (STATE.entryType === 'group') { await saveGroup(dateVal, amt, merchant); return; }

  const type = STATE.entryType === 'income' ? 'credit' : 'debit';
  const cat  = STATE.entryType === 'income' ? getIncCat() : getExpCat();
  const data = await getAllData();
  const editIdx = STATE.editIndex !== null
    ? data.findIndex(d => d.id === STATE.editIndex)
    : -1;

  const record = {
    id:         editIdx !== -1 ? data[editIdx].id
                               : Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    date:       dateVal,
    amount:     amt.toFixed(2),
    category:   cat,
    payment:    getPay(),
    creditCardId: isCreditCardSpend ? STATE.selectedCreditCardId : null,
    note:       document.getElementById('note').value.trim(),
    merchant,
    type,
    recurring:   STATE.isRec,
    recFreq:     STATE.isRec ? (STATE.recFreq || 'monthly') : null,
    recEndType:  STATE.isRec ? (STATE.recEndType || 'forever') : null,
    recCount:    STATE.isRec && STATE.recEndType === 'count'   ? (Number(document.getElementById('recCount')?.value) || null) : null,
    recEndDate:  STATE.isRec && STATE.recEndType === 'date'    ? (document.getElementById('recEndDateVal')?.value || null) : null,
    reminderDay: STATE.isRec ? (document.getElementById('reminderDay')?.value || null) : null,
    entryOrder: editIdx !== -1 ? data[editIdx].entryOrder : Date.now(),
    account:    editIdx !== -1 ? (data[editIdx].account || 'default') : getSelectedTxAccount(),
    labels:     typeof getEntryLabels === 'function' ? getEntryLabels() : [],
    hasReceipt: !!(typeof STATE !== 'undefined' && STATE.pendingReceipt),
  };

  if (editIdx !== -1) {
    if (data[editIdx].shared)  record.shared  = data[editIdx].shared;   // keep shared-card split + refunds on edit
    if (data[editIdx].refunds) record.refunds = data[editIdx].refunds;
    data[editIdx] = record;
    STATE.editIndex = null;
    document.getElementById('editBanner').classList.remove('show');
    showToast('Record updated', 'success');
    addLog('Edited record', '✏️');
  } else {
    data.push(record);
    showToast(type === 'debit' ? 'Expense added' : 'Income added', 'success');
    addLog((type === 'debit' ? 'Expense ' : 'Income ') + fmt(amt), '💸');
  }

  _forceEntry = false;
  await saveData(data);

  // Persist / remove the attached receipt photo, if any
  if (STATE.pendingReceipt) {
    await saveReceipt(record.id, STATE.pendingReceipt);
  } else if (STATE.pendingReceiptRemoved) {
    await deleteReceipt(record.id);
  }

  resetForm();
  await renderBalance();
  updateTxBadge();
  await renderDueAlerts();
  STATE.merchantCache = [];
  // Refresh calendar if stats tab is currently visible
  if (typeof renderCalendar === 'function') {
    const statsTab = document.getElementById('statsTab');
    if (statsTab && !statsTab.classList.contains('hidden') && statsTab.style.display !== 'none') {
      renderCalendar();
    }
  }
}

// ── Edit ─────────────────────────────────────────────
async function editData(recordId) {
  const data = await getAllData();
  const index = data.findIndex(d => d.id === recordId);
  if (index === -1) { showToast('Record not found', 'error'); return; }
  const item = data[index];

  // Group splits can only be edited while every participant is still
  // pending — once money has started moving, the split becomes a
  // historical record (update statuses from the Splits tab instead).
  if (item.isGroup && typeof isGroupLocked === 'function' && isGroupLocked(item)) {
    showToast('Split is locked — settlement already started. Update statuses from the Splits tab.', 'error');
    return;
  }

  // 1. Basic fields
  document.getElementById('entryDate').value   = item.date;
  document.getElementById('amount').value      = item.amount;
  document.getElementById('note').value        = item.note || '';
  document.getElementById('merchant').value    = item.merchant || '';
  document.getElementById('reminderDay').value = item.reminderDay || '';
  if (typeof setEntryLabelsInput === 'function') setEntryLabelsInput(item.labels || []);
  if (typeof loadReceiptForEdit === 'function') await loadReceiptForEdit(item.id);

  // 2. Recurring toggle
  // Restore recurring fields
  STATE.isRec      = item.recurring || false;
  STATE.recFreq    = item.recFreq    || 'monthly';
  STATE.recEndType = item.recEndType || 'forever';
  const rtb = document.getElementById('recToggle');
  if (rtb) rtb.classList.toggle('on', STATE.isRec);
  const lbl = document.getElementById('recLabel');
  if (lbl) { lbl.textContent = STATE.isRec ? 'On' : 'Off'; lbl.style.color = STATE.isRec ? 'var(--purple)' : 'var(--muted)'; }
  const box = document.getElementById('recExpandBox');
  if (box) box.style.display = STATE.isRec ? 'block' : 'none';
  if (STATE.isRec) {
    if (typeof setRecFreq === 'function') setRecFreq(STATE.recFreq);
    if (typeof setRecEnd  === 'function') setRecEnd(STATE.recEndType);
    const rd = document.getElementById('reminderDay');    if (rd) rd.value = item.reminderDay || '';
    const rc = document.getElementById('recCount');       if (rc) rc.value = item.recCount    || '';
    const re = document.getElementById('recEndDateVal');  if (re) re.value = item.recEndDate  || '';
  }

  // 2b. Auto-expand extras panels that already have content, so editing
  // doesn't hide existing note/tags/recurring behind a collapsed chip
  if (typeof toggleExtraSection === 'function') {
    const openIfClosed = (panelId, name) => {
      const p = document.getElementById(panelId);
      if (p && p.style.display === 'none') toggleExtraSection(name);
    };
    if (item.note && item.note.trim())               openIfClosed('panelNote', 'note');
    if (Array.isArray(item.labels) && item.labels.length) openIfClosed('panelTags', 'tags');
    if (STATE.isRec)                                  openIfClosed('panelRecurring', 'recurring');
  }
  if (typeof syncExtrasDots === 'function') syncExtrasDots();

  // 3. Set entry type (expense/income/group) — this shows the right category section
  setType(item.isGroup ? 'group' : (item.type === 'credit' ? 'income' : 'expense'));

  // 3b. Restore participants for group splits
  if (item.isGroup && Array.isArray(item.persons)) {
    const personRows = document.getElementById('personRows');
    if (personRows) {
      personRows.innerHTML = '';
      item.persons.forEach(p => {
        if (typeof addPerson === 'function') addPerson(false);
      });
      const rows = personRows.querySelectorAll('.person-row');
      item.persons.forEach((p, i) => {
        const inputs = rows[i]?.querySelectorAll('input');
        if (inputs && inputs[0]) inputs[0].value = p.name;
        if (inputs && inputs[1]) inputs[1].value = p.share;
      });
      if (typeof updateGrpSummary === 'function') updateGrpSummary();
    }
  }

  // 4. Restore category for expense via picker
  if (item.type === 'debit') {
    const parts  = item.category.split(' › ');
    const topCat = parts[0].trim();
    const subCat = parts[1] ? parts[1].trim() : null;
    const subCat2 = parts[2] ? parts[2].trim() : null;
    if (typeof restorePickerCat === 'function') {
      restorePickerCat(topCat, subCat, subCat2);
    }
    if (!Object.values(SUB_CAT_MAP).flat().includes(topCat) && topCat !== 'Other' &&
        !CAT_GROUPS.flatMap(g => g.items).includes(topCat)) {
      // Custom category
      document.getElementById('otherInput').value = item.category;
      document.getElementById('otherBox').style.display = 'block';
    }
  }

  // 5. Restore income type via picker
  if (item.type === 'credit') {
    const parts  = item.category.split(' › ');
    const sub    = parts[1] ? parts[1].trim() : null;
    // Find which group this belongs to
    let groupLabel = parts[0].trim();
    if (typeof INC_GROUPS !== 'undefined') {
      const found = INC_GROUPS.find(g => g.label === groupLabel || g.items.includes(groupLabel));
      if (found) groupLabel = found.label;
    }
    if (typeof restorePickerIncType === 'function') restorePickerIncType(groupLabel, sub);
  }

  // 6. Restore payment via picker
  if (item.payment) {
    const payParts = item.payment.split(' › ');
    const topPay   = payParts[0].trim();
    const subPay   = payParts[1] ? payParts[1].trim() : null;
    if (typeof restorePickerPay === 'function') restorePickerPay(topPay, subPay, item.creditCardId);
  }

  STATE.editIndex = recordId;  // store ID, not array index
  document.getElementById('editBanner').classList.add('show');
  switchTab('entries', document.getElementById('bnavEntry'));
  setTimeout(() => { const ia = document.querySelector('.input-area'); if (ia) ia.scrollIntoView({ behavior: 'smooth' }); }, 100);
}

// ── Delete ───────────────────────────────────────────
async function deleteData(recordId) {
  const allData = await getAllData();
  const item    = allData.find(d => d.id === recordId);
  if (!item) return;

  // A transfer is really one movement of money recorded as two linked
  // legs (an "out" debit + an "in" credit, sharing a transferId). Deleting
  // only the leg the user clicked left the other leg behind — money that
  // looked like it vanished from one pot/account without ever landing
  // back anywhere. Both legs must always be deleted together.
  const isTransferLeg = item.isTransfer && item.transferId;
  const msg = isTransferLeg
    ? 'This transfer will be permanently removed from both accounts/pots it moved money between.'
    : 'This entry will be permanently removed.';

  showConfirm({
    title: isTransferLeg ? 'Delete Transfer' : 'Delete Record',
    msg,
    icon: '🗑️', okLabel: 'Delete', okClass: 'btn-danger',
    onOk: async () => {
      const data = await getAllData();
      let removed;
      if (isTransferLeg) {
        removed = data.filter(d => d.transferId === item.transferId);
        const remaining = data.filter(d => d.transferId !== item.transferId);
        data.length = 0; data.push(...remaining);
      } else {
        const idx = data.findIndex(d => d.id === recordId);
        if (idx === -1) return;
        removed = data.splice(idx, 1);
      }
      await saveData(data);
      for (const r of removed) {
        if (r.hasReceipt && typeof deleteReceipt === 'function') await deleteReceipt(r.id);
      }
      await renderBalance(); buildTagFilters(); buildMonthFilter(); renderTable(); updateTxBadge();
      if (typeof renderTransferList === 'function') renderTransferList();
      showToast(isTransferLeg ? 'Transfer deleted' : 'Record deleted', 'success');
    }
  });
}

