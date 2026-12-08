/* Dashboard chips (Committed / Spendable / Daily Limit) and their dialogs. Reuses .pot-chip and .modal-overlay/.modal-box. */
let _migrated = false;
async function planMetrics() {
  if (!_migrated) { _migrated = true; try { await migrateLegacyShared(); } catch (e) { console.warn('migrate', e); } }
  const ym = new Date().toISOString().slice(0, 7), plan = await getPlan(), entries = await getData(), goals = await getGoals(), budgets = await getBudgets();
  const r = PlanEngine.month(plan, entries, ym, null, { goals, budgets, match: typeof matchBudgetCat === 'function' ? matchBudgetCat : null });
  return { r, plan, entries, goals, ym };
}
async function updatePlanChips() {
  try {
    const { r } = await planMetrics();
    [['balCommit', r.committed], ['balSpend', r.remaining], ['balDaily', r.dailyLimit]].forEach(([id, v]) => ['', 'B'].forEach(s => {
      const el = document.getElementById(id + s); if (!el) return; const f = fmt(v); el.textContent = f; el.setAttribute('data-real', f);
      if (id === 'balSpend') el.style.color = v < 0 ? 'var(--red)' : '';
    }));
  } catch (e) { console.warn('plan chips', e); }
}
function closePlanModal() { document.getElementById('planInfoModal')?.classList.remove('show'); }
function planModal(title, sub, body, actions) {
  let ov = document.getElementById('planInfoModal');
  if (!ov) { ov = document.createElement('div'); ov.id = 'planInfoModal'; ov.className = 'modal-overlay'; ov.addEventListener('click', e => { if (e.target === ov) closePlanModal(); }); document.body.appendChild(ov); }
  ov.innerHTML = `<div class="modal-box" style="max-height:88vh;overflow:auto"><div class="modal-title">${title}</div><p class="modal-sub">${sub}</p>${body}<div class="modal-actions">${actions || ''}<button class="btn btn-muted" style="flex:1" onclick="closePlanModal()">Close</button></div></div>`;
  ov.classList.add('show');
}
const _row = (l, v, o = {}) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--border);${o.b ? 'font-weight:700;' : ''}"><span style="font-size:12.5px;color:${o.b ? 'var(--text)' : 'var(--text2)'}">${l}</span><span style="font-family:'DM Mono',monospace;font-size:13px;${o.c ? 'color:' + o.c : ''}">${v}</span></div>`;
const _btn = (l, js, cls = 'btn-muted') => `<button class="btn ${cls}" style="flex:1" onclick="${js}">${l}</button>`;

async function openSpendableDialog() {
  const { r, goals } = await planMetrics();
  const sav = goals.filter(g => !(g.target > 0 && g.saved >= g.target));
  planModal('Spendable Amount', 'What is left for everyday spending this month, after commitments and savings.',
    _row('Monthly income' + (r.incomeBasis > r.income ? ' (expected)' : ''), fmt(r.incomeBasis)) +
    _row('− Committed expenses', fmt(r.committed)) + _row('− Savings allocation', fmt(r.savings)) +
    _row('= Flexible spending', fmt(r.available), { b: 1, c: r.available < 0 ? 'var(--red)' : '' }) +
    _row('− Flexible amount spent', fmt(r.spent)) +
    _row('= Remaining spendable', fmt(r.remaining), { b: 1, c: r.remaining < 0 ? 'var(--red)' : 'var(--green)' }) +
    _row('Days left this month', r.daysLeft) + _row('Daily limit (remaining ÷ days)', fmt(r.dailyLimit), { b: 1 }) +
    (r.shortfall ? `<p class="modal-sub" style="color:var(--red);margin-top:10px">Shortfall of ${fmt(r.shortfall)}: income doesn't cover commitments and savings.</p>` : '') +
    `<div style="margin-top:12px;font-size:11px;color:var(--muted)">Savings plan per goal</div>` +
    (sav.length ? sav.map(g => _row(escHtml(g.name) + ' <button class="btn btn-muted" style="font-size:10px;padding:3px 8px" onclick="planEditGoal(\'' + g.id + '\')">Edit</button>', fmt(g.monthly || 0) + '/mo')).join('') : _row('No active goals', '—')),
    _btn('Expected income', 'planEditIncome()'));
}
async function planEditIncome() {
  const v = await showPromptDialog({ title: 'Expected monthly income', msg: 'Used when income received so far is lower.', placeholder: '20000', okLabel: 'Save', inputType: 'number' });
  if (v == null) return; const n = parseFloat(v); if (!isFinite(n) || n < 0) return showToast('Enter a valid amount', 'error');
  const p = await getPlan(); p.expectedIncome = n; await savePlan(p); updatePlanChips(); openSpendableDialog();
}
async function planEditGoal(id) {
  const gs = await getGoals(), g = gs.find(x => x.id === id); if (!g) return;
  const v = await showPromptDialog({ title: 'Planned monthly savings', msg: escHtml(g.name), placeholder: '2000', okLabel: 'Save', inputType: 'number' });
  if (v == null) return; const n = parseFloat(v); if (!isFinite(n) || n < 0) return showToast('Enter a valid amount', 'error');
  g.monthly = n; await saveGoals(gs); updatePlanChips(); openSpendableDialog();
}
async function openDailyDialog() {
  const { r } = await planMetrics();
  planModal('Daily Limit', 'Remaining spendable money divided by the days left this month. It updates whenever your data changes.',
    _row('Remaining spendable', fmt(r.remaining)) + _row('Days left (incl. today)', r.daysLeft) +
    _row('Daily limit', r.daysLeft ? fmt(r.dailyLimit) : '—', { b: 1 }) +
    `<p class="modal-sub" style="margin-top:10px">${fmt(r.remaining)} ÷ ${r.daysLeft} days = ${fmt(r.dailyLimit)} per day.</p>`);
}
async function openCommittedDialog() {
  const { r } = await planMetrics();
  const items = r.items.slice().sort((a, b) => (a.day || 99) - (b.day || 99));
  planModal('Committed Amount', 'Recurring obligations reserved for this month. Paid items are not counted twice.',
    _row('Paid', fmt(r.committedPaid), { c: 'var(--green)' }) + _row('Pending', fmt(r.committedPending), { c: 'var(--orange)' }) + _row('Total committed', fmt(r.committed), { b: 1 }) +
    `<div style="margin-top:12px;font-size:11px;color:var(--muted)">Breakdown</div>` +
    (items.length ? items.map(i => _row(escHtml(i.name) + `<div style="font-size:10px;color:var(--muted)">${i.day ? 'Due on the ' + i.day + _ordinalSuffix(i.day) : ''} · ${i.paid ? 'paid' : 'pending'}</div>`, fmt(i.amount), { c: i.paid ? 'var(--muted)' : '' })).join('') : _row('No recurring items yet', '—')) +
    `<p class="modal-sub" style="margin-top:10px">To add or change one, create an expense with <b>Recurring</b> turned on in the Entry form, and edit it from the Ledger.</p>`,
    _btn('Manage in Ledger', "closePlanModal();document.querySelector('#bottomNav [onclick*=\"transactions\"]')?.click()", 'btn-inc'));
}
async function openCardOverview() {
  const [entries, cards] = [await getData(), await getCreditCards()], ov = PlanEngine.cardOverview(entries), out = PlanEngine.cardOutstanding(entries);
  const cn = id => (cards.find(c => c.id === id) || { name: 'Card' }).name, total = Object.values(out).reduce((a, b) => a + Math.max(0, b), 0);
  planModal('Credit Cards', 'Card spending, split between you and the people who used it.',
    _row('Total outstanding', fmt(total), { b: 1, c: total > 0 ? 'var(--red)' : '' }) + _row('My personal expenses', fmt(ov.personal)) +
    _row('Purchases for other people', fmt(ov.others)) + _row('Already repaid', fmt(ov.repaid), { c: 'var(--green)' }) +
    _row('Still to recover', fmt(ov.recoverable), { b: 1, c: ov.recoverable > 0 ? 'var(--orange)' : '' }) +
    `<div style="margin-top:12px;font-size:11px;color:var(--muted)">Bills</div>` +
    cards.map(c => _row(escHtml(c.name) + `<div style="font-size:10px;color:var(--muted)">Due ${c.dueDay}${_ordinalSuffix(c.dueDay)} of each month</div>`, `${fmt(Math.max(out[c.id] || 0, 0))} ${(out[c.id] || 0) > 0 ? `<button class="btn btn-inc" style="font-size:10px;padding:3px 8px" onclick="closePlanModal();openPayCreditCardModal('${c.id}')">Pay Bill</button>` : ''}`)).join('') +
    `<div style="margin-top:12px;font-size:11px;color:var(--muted)">People</div>` +
    (ov.people.length ? ov.people.map(p => _row(escHtml(p.name) + `<div style="font-size:10px;color:var(--muted)">spent ${fmt(p.spent)} · repaid ${fmt(p.repaid)}</div>`, `${fmt(p.owed)} ${p.owed > 0.005 ? `<button class="btn btn-inc" style="font-size:10px;padding:3px 8px" onclick="cardRepay('${escHtml(p.key)}')">Repayment</button>` : ''} <button class="btn btn-muted" style="font-size:10px;padding:3px 8px" onclick="cardRename('${p.personId || ''}')">Rename</button>`, { c: p.owed > 0.005 ? 'var(--orange)' : '' })).join('') : _row('Nobody owes you yet', '—')) +
    `<div style="margin-top:12px;font-size:11px;color:var(--muted)">Recent card transactions</div>` +
    (ov.recent.slice(0, 6).map(t => _row(escHtml(t.label) + `<div style="font-size:10px;color:var(--muted)">${escHtml(cn(t.cardId))} · ${t.date}${t.others ? ' · you ' + fmt(t.mine) + ' / others ' + fmt(t.others) : ''}</div>`, fmt(t.amount))).join('') || _row('No card purchases yet', '—')) +
    `<div style="margin-top:12px;font-size:11px;color:var(--muted)">Repayment history</div>` +
    (ov.history.slice(0, 8).map(h => _row(escHtml(h.name) + `<div style="font-size:10px;color:var(--muted)">${h.date || ''}${h.via ? ' · ' + escHtml(h.via) : ''}</div>`, fmt(h.amt), { c: 'var(--green)' })).join('') || _row('No repayments yet', '—')),
    _btn('View transactions', "closePlanModal();document.querySelector('#bottomNav [onclick*=\"transactions\"]')?.click()"));
}
// Repayment is applied oldest-first across that person's open card shares, through the same fields the Splits tab uses.
async function cardRepay(key) {
  const v = await showPromptDialog({ title: 'Record repayment', msg: 'Repayments are not income. Applied to the oldest open share first.', placeholder: '1000', okLabel: 'Save', inputType: 'number' });
  if (v == null) return; let amt = parseFloat(v); if (!isFinite(amt) || amt <= 0) return showToast('Enter a valid amount', 'error');
  const all = await getAllData(), today = new Date().toISOString().slice(0, 10); let applied = 0;
  all.filter(e => e.isGroup && e.creditCardId).sort((a, b) => a.date < b.date ? -1 : 1).forEach(e => {
    (e.persons || []).forEach(p => {
      if (amt <= 0.005 || (p.personId || normName(p.name)) !== key) return;
      const have = (p.partialReceived || 0) + (p.partialWaived || 0), open = p.share - have; if (open <= 0.005) return;
      const x = Math.min(open, amt); p.partialReceived = (p.partialReceived || 0) + x; p.receivedVia = 'Online'; amt -= x; applied += x;
      p.status = p.partialReceived + (p.partialWaived || 0) >= p.share - 0.01 ? 'received' : 'partial'; p.reimbursed = p.status === 'received';
      p.netDirection = null; p.nettedDiff = null; (p.payments = p.payments || []).push({ amt: x, date: today, via: 'Online' }); _applyReimbursedTotal(e);
    });
  });
  if (applied <= 0) return showToast('Nothing outstanding for this person', 'warn');
  await saveData(all); await renderBalance(); if (typeof renderSettleUp === 'function') renderSettleUp();
  showToast(`${fmt(applied)} repayment recorded${amt > 0.005 ? ' (' + fmt(amt) + ' exceeded what was owed)' : ''}`, 'success'); openCardOverview();
}
async function cardRename(id) {
  if (!id) return showToast('Older entries: edit the name from the Splits tab', 'info');
  const v = await showPromptDialog({ title: 'Rename person', msg: 'Past splits keep their history.', placeholder: 'New name', okLabel: 'Rename' });
  if (v == null) return; try { await renamePerson(id, v); showToast('Renamed', 'success'); openCardOverview(); } catch (e) { showToast(e.message, 'error'); }
}
