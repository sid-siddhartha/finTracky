// js/creditcards.js — Credit card tracking
//
// Credit card spending is borrowed money, not money leaving your bank
// account — so it shouldn't reduce Online/Cash the moment you log it.
// Instead, each card tracks its own running "outstanding" balance (what
// you owe on it), and only an actual bill payment (a real transaction out
// of Online/Cash) brings that back down.
'use strict';

// ── Outstanding balance per card ──────────────────────
// outstanding = sum of purchases tagged to this card
//             - sum of bill payments tagged to this card
function _calcCreditCardOutstanding(data) {
  const out = {};
  data.forEach(d => {
    if (d.type !== 'debit') return;
    if (d.creditCardId) {
      out[d.creditCardId] = (out[d.creditCardId] || 0) + Number(d.amount) - (d.refunds || []).reduce((s, r) => s + Number(r.amt), 0);
    } else if (d.creditCardPaymentFor) {
      out[d.creditCardPaymentFor] = (out[d.creditCardPaymentFor] || 0) - Number(d.amount);
    }
  });
  return out;
}

// ── Selecting a card while logging an expense ─────────
async function openCreditCardSelector() {
  const cards = await getCreditCards();
  const overlay = document.getElementById('pickerOverlay');
  const title = document.getElementById('pickerSheetTitle');
  const body  = document.getElementById('pickerSheetBody');
  body.innerHTML = '';
  title.textContent = 'Which Credit Card?';

  if (!cards.length) {
    const hint = document.createElement('p');
    hint.style.cssText = 'font-size:12px;color:var(--muted);margin-bottom:12px';
    hint.textContent = "You haven't added a credit card yet.";
    body.appendChild(hint);
  }

  cards.forEach(c => {
    const pill = _makePill(`${c.name} · due ${c.dueDay}${_ordinalSuffix(c.dueDay)}`, STATE.selectedCreditCardId === c.id, 'pay',
      () => { _setSelectedCreditCard(c.id); closePicker(); });
    body.appendChild(pill);
  });

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'btn btn-muted';
  addBtn.style.cssText = 'width:100%;margin-top:8px;font-size:12px';
  addBtn.innerHTML = '<i class="bi bi-plus-circle"></i> Add New Card';
  addBtn.onclick = async () => { closePicker(); await _addNewCreditCard(); };
  body.appendChild(addBtn);

  overlay.classList.add('show');
  document.body.style.overflow = 'hidden';
}

function _ordinalSuffix(n) {
  n = Number(n);
  if (n % 10 === 1 && n !== 11) return 'st';
  if (n % 10 === 2 && n !== 12) return 'nd';
  if (n % 10 === 3 && n !== 13) return 'rd';
  return 'th';
}

async function _setSelectedCreditCard(cardId) {
  STATE.selectedCreditCardId = cardId;
  const cards = await getCreditCards();
  const card = cards.find(c => c.id === cardId);
  const val = document.getElementById('creditCardBadgeVal');
  if (val) val.textContent = card ? `${card.name} · due ${card.dueDay}${_ordinalSuffix(card.dueDay)}` : 'Select card…';
  const wrap = document.getElementById('creditCardBadgeWrap');
  if (wrap) wrap.style.display = '';
}

async function _addNewCreditCard() {
  const name = await showPromptDialog({
    title: 'Add Credit Card', icon: '💳',
    msg: 'Name this card (e.g. "HDFC Regalia")',
    placeholder: 'Card name', okLabel: 'Next',
  });
  if (!name) { openCreditCardSelector(); return; }

  const dayStr = await showPromptDialog({
    title: 'Bill Due Date', icon: '📅',
    msg: 'What day of the month is the bill usually due? (1-31)',
    placeholder: 'e.g. 5', inputType: 'number', okLabel: 'Add Card',
  });
  if (!dayStr) { openCreditCardSelector(); return; }
  const day = Math.min(Math.max(Number(dayStr) || 1, 1), 31);

  const cards = await getCreditCards();
  const card = { id: Date.now() + '_' + Math.random().toString(36).slice(2, 6), name: name.trim(), dueDay: day };
  cards.push(card);
  await saveCreditCards(cards);
  showToast('Card added: ' + card.name, 'success');
  await _setSelectedCreditCard(card.id);
  if (typeof renderCreditCards === 'function') renderCreditCards();
}

async function deleteCreditCard(cardId) {
  // Only check transactions for the account this card belongs to — a card
  // scoped to one bank shouldn't be blocked by transactions on another.
  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId() : 'default';
  const data = await getAllData();
  const hasTx = data.some(d => (d.account || 'default') === acctId &&
    (d.creditCardId === cardId || d.creditCardPaymentFor === cardId));
  if (hasTx) {
    showToast('Can\'t delete — this card has transactions logged against it', 'error');
    return;
  }
  const cards = (await getCreditCards()).filter(c => c.id !== cardId);
  await saveCreditCards(cards);
  renderCreditCards();
  if (typeof renderDrawerCreditCards === 'function') renderDrawerCreditCards();
  showToast('Card removed', 'success');
}

// ── Profile drawer — manage cards for the currently active account ────
async function renderDrawerCreditCards() {
  const list = document.getElementById('drawerCcList');
  const nameEl = document.getElementById('drawerCcAccountName');
  if (!list) return;

  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId() : 'default';
  const acctName = typeof getAccountById === 'function' ? (getAccountById(acctId)?.name || 'this account') : 'this account';
  if (nameEl) nameEl.textContent = acctName;

  const cards = await getCreditCards();
  if (!cards.length) {
    list.innerHTML = `<div style="font-size:11px;color:var(--muted);padding:6px 4px">No cards added for ${escHtml(acctName)} yet.</div>`;
    return;
  }
  list.innerHTML = cards.map(c => `
    <div class="profile-menu-item" style="cursor:default">
      <i class="bi bi-credit-card-2-front-fill profile-menu-icon" style="color:var(--accent)"></i>
      <span>${escHtml(c.name)} · due ${c.dueDay}${_ordinalSuffix(c.dueDay)}</span>
      <button onclick="event.stopPropagation();deleteCreditCard('${c.id}')"
              style="margin-left:auto;background:none;border:none;color:var(--muted);cursor:pointer;font-size:13px;padding:4px">
        <i class="bi bi-trash"></i>
      </button>
    </div>`).join('');
}

async function drawerAddNewCreditCard() {
  await _addNewCreditCardInline();
  if (typeof renderDrawerCreditCards === 'function') renderDrawerCreditCards();
}

// Same flow as _addNewCreditCard but doesn't reopen the picker sheet
// afterwards (used from Profile, which has no picker sheet open).
async function _addNewCreditCardInline() {
  const name = await showPromptDialog({
    title: 'Add Credit Card', icon: '💳',
    msg: 'Name this card (e.g. "HDFC Regalia")',
    placeholder: 'Card name', okLabel: 'Next',
  });
  if (!name) return;

  const dayStr = await showPromptDialog({
    title: 'Bill Due Date', icon: '📅',
    msg: 'What day of the month is the bill usually due? (1-31)',
    placeholder: 'e.g. 5', inputType: 'number', okLabel: 'Add Card',
  });
  if (!dayStr) return;
  const day = Math.min(Math.max(Number(dayStr) || 1, 1), 31);

  const cards = await getCreditCards();
  const card = { id: Date.now() + '_' + Math.random().toString(36).slice(2, 6), name: name.trim(), dueDay: day };
  cards.push(card);
  await saveCreditCards(cards);
  showToast('Card added: ' + card.name, 'success');
  if (typeof renderCreditCards === 'function') renderCreditCards();
}

// ── Render the Credit Cards section on the Balance tab ──
async function renderCreditCards() {
  const box = document.getElementById('creditCardsPanel');
  if (!box) return;
  const cards = await getCreditCards();
  if (!cards.length) { box.innerHTML = ''; return; }

  const data = await getData();
  const outstanding = _calcCreditCardOutstanding(data);

  box.innerHTML = `
    <div class="card" style="padding:16px;margin-bottom:14px;cursor:pointer" onclick="openCardOverview()" title="Tap for card details">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">
        <i class="bi bi-credit-card-2-front-fill" style="color:var(--accent)"></i>
        <span style="font-weight:700;font-size:13px">Credit Cards</span>
      </div>
      ${cards.map(c => {
        const owed = Math.max(outstanding[c.id] || 0, 0);
        return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-top:1px solid var(--border)">
          <div style="min-width:0">
            <div style="font-size:13px;font-weight:600">${escHtml(c.name)}</div>
            <div style="font-size:10px;color:var(--muted)">Bill due ${c.dueDay}${_ordinalSuffix(c.dueDay)} of each month</div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-family:'DM Mono',monospace;font-size:14px;font-weight:700;color:${owed>0?'var(--red)':'var(--muted)'}">${fmt(owed)}</div>
            ${owed > 0 ? `<button class="btn btn-inc" style="font-size:10px;padding:4px 9px;margin-top:4px" onclick="event.stopPropagation();openPayCreditCardModal('${c.id}')"><i class="bi bi-check-circle"></i> Pay Bill</button>`
                       : `<button class="act-btn del" style="margin-top:4px" onclick="event.stopPropagation();deleteCreditCard('${c.id}')" title="Remove card"><i class="bi bi-trash"></i></button>`}
          </div>
        </div>`;
      }).join('')}
    </div>`;
}

// ── Pay a credit card bill (a real transaction out of Online/Cash) ──
// Uses a small dedicated modal (not showConfirm/showPromptDialog) since we
// need two independent choices — amount AND which pot — collected together.
let _payCcCardId = null;

async function openPayCreditCardModal(cardId) {
  const cards = await getCreditCards();
  const card = cards.find(c => c.id === cardId);
  if (!card) return;
  const data = await getData();
  const outstanding = Math.max((_calcCreditCardOutstanding(data))[cardId] || 0, 0);
  if (outstanding <= 0) { showToast('Nothing owed on this card', 'error'); return; }

  _payCcCardId = cardId;
  document.getElementById('payCcCardName').textContent = card.name;
  document.getElementById('payCcOutstanding').textContent = fmt(outstanding);
  document.getElementById('payCcAmount').value = outstanding.toFixed(2);
  document.getElementById('payCcVia').value = 'online';
  document.getElementById('payCcModal').classList.add('show');
}

function closePayCreditCardModal() {
  document.getElementById('payCcModal').classList.remove('show');
  _payCcCardId = null;
}

async function confirmPayCreditCard() {
  if (!_payCcCardId) return;
  const cards = await getCreditCards();
  const card = cards.find(c => c.id === _payCcCardId);
  if (!card) return;

  const data = await getData();
  const outstanding = Math.max((_calcCreditCardOutstanding(data))[_payCcCardId] || 0, 0);
  const amtInput = Number(document.getElementById('payCcAmount').value);
  const amt = Math.min(amtInput || outstanding, outstanding + 0.01);
  if (!amt || amt <= 0) { showToast('Enter a valid amount', 'error'); return; }
  const viaCash = document.getElementById('payCcVia').value === 'cash';

  const acctId = typeof resolveAccountId === 'function' ? resolveAccountId() : 'default';
  const record = {
    id: Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    date: new Date().toISOString().slice(0, 10),
    amount: amt.toFixed(2),
    category: 'Credit Card Payment',
    payment: viaCash ? 'Cash' : 'Bank Transfer',
    note: 'Bill payment — ' + card.name,
    merchant: card.name,
    type: 'debit',
    recurring: false, recFreq: null, recEndType: null, recCount: null, recEndDate: null, reminderDay: null,
    entryOrder: Date.now(),
    account: acctId,
    creditCardPaymentFor: _payCcCardId,
  };

  const allData = await getAllData();
  allData.push(record);
  await saveData(allData);
  closePayCreditCardModal();
  showToast(`Paid ${fmt(amt)} towards ${card.name}`, 'success');
  addLog('Credit card bill paid', '💳');
  await renderBalance();
  if (typeof renderCreditCards === 'function') renderCreditCards();
  if (typeof buildTagFilters === 'function') buildTagFilters();
  if (typeof buildMonthFilter === 'function') buildMonthFilter();
  if (typeof renderTable === 'function') renderTable();
  if (typeof updateTxBadge === 'function') updateTxBadge();
}
