// js/goals.js — Savings goals CRUD & progress bars
'use strict';

function openGoalModal(id) {
  STATE.editingGoalId = id;
  document.getElementById('goalModalTitle').textContent = id ? 'Edit Goal' : 'Add Savings Goal';
  ['goalName', 'goalTarget', 'goalSaved', 'goalDate', 'goalMonthly'].forEach(i => { const e = document.getElementById(i); if (e) e.value = ''; });
  if (id) {
    getGoals().then(gs => {
      const g = gs.find(x => x.id === id); if (!g) return;
      document.getElementById('goalName').value   = g.name;
      document.getElementById('goalTarget').value = g.target;
      document.getElementById('goalSaved').value  = g.saved;
      document.getElementById('goalDate').value   = g.dueDate || '';
      const gm = document.getElementById('goalMonthly'); if (gm) gm.value = g.monthly || '';
    });
  }
  document.getElementById('goalModal').classList.add('show');
}

function closeGoalModal() { document.getElementById('goalModal').classList.remove('show'); }

async function saveGoal() {
  const name   = document.getElementById('goalName').value.trim();
  const target = Number(document.getElementById('goalTarget').value);
  const saved  = Number(document.getElementById('goalSaved').value) || 0;
  const due    = document.getElementById('goalDate').value;
  const monthly = Number(document.getElementById('goalMonthly')?.value) || 0;
  if (!name)           { showToast('Enter a goal name', 'error'); return; }
  if (!target || target <= 0) { showToast('Enter a valid target', 'error'); return; }

  const goals = await getGoals();
  if (STATE.editingGoalId) {
    const idx = goals.findIndex(g => g.id === STATE.editingGoalId);
    if (idx > -1) goals[idx] = { ...goals[idx], name, target, saved, dueDate: due, monthly };
  } else {
    goals.push({
      id:      Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name, target, saved, dueDate: due, monthly,
      created: new Date().toISOString(),
    });
  }
  await saveGoals(goals);
  closeGoalModal();
  renderGoals();
  showToast('Goal saved', 'success');
}

// Quick "add savings" shortcut button on each goal card
async function addToGoal(id) {
  const goals = await getGoals();
  const g     = goals.find(x => x.id === id); if (!g) return;

  // Build a small inline input modal using showConfirm infrastructure
  const d     = document.getElementById('confirmDialog');
  const iEl   = document.getElementById('confirmDialogIcon');
  const tEl   = document.getElementById('confirmDialogTitle');
  const mEl   = document.getElementById('confirmDialogMsg');
  const okBtn = document.getElementById('confirmDialogOk');
  const caBtn = document.getElementById('confirmDialogCancel');
  if (!d) return;

  iEl.textContent  = '💰';
  tEl.textContent  = `Add to "${g.name}"`;
  okBtn.textContent = 'Add';
  okBtn.className  = 'btn btn-inc';

  // Replace message with an input field
  mEl.innerHTML = `
    <span style="font-size:11px;color:var(--muted);display:block;margin-bottom:8px">
      Currently saved: <b>${fmt(g.saved)}</b>
    </span>
    <input type="number" id="goalAddInput" placeholder="Amount to add" min="0.01" step="0.01"
           style="width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--border);
                  background:var(--surface2);color:var(--text);font-size:15px;font-family:'DM Mono',monospace;box-sizing:border-box">
  `;

  d.classList.add('show');
  setTimeout(() => document.getElementById('goalAddInput')?.focus(), 100);

  const close = () => {
    d.classList.remove('show');
    okBtn.onclick = null; caBtn.onclick = null;
    mEl.innerHTML = '';
  };

  okBtn.onclick = async () => {
    const amt = parseFloat(document.getElementById('goalAddInput')?.value) || 0;
    close();
    if (amt <= 0) { showToast('Enter a valid amount', 'error'); return; }
    const gs = await getGoals();
    const gx = gs.find(x => x.id === id); if (!gx) return;
    (gx.contribs = gx.contribs || []).push({ amt, date: new Date().toISOString().slice(0, 10) });
    gx.saved = gx.target > 0 ? Math.min(gx.saved + amt, gx.target) : gx.saved + amt;
    await saveGoals(gs);
    renderGoals();
    showToast(`${fmt(amt)} added to "${gx.name}" ✓`, 'success');
  };
  caBtn.onclick = close;
}

async function renderGoals() {
  const goals = await getGoals();
  // Ensure Budget Savings is always first if it exists
  goals.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

  const html = goals.length === 0
    ? '<div class="empty-state"><i class="bi bi-flag"></i><p>No goals yet — add one below</p></div>'
    : goals.map(g => {
        const pct    = g.target > 0 ? Math.min((g.saved / g.target) * 100, 100) : 0;
        const rem    = g.target > 0 ? Math.max(g.target - g.saved, 0) : 0;
        const due    = g.dueDate
          ? `<span class="goal-due">Due ${new Date(g.dueDate + 'T00:00:00').toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})}</span>`
          : '';
        const isPerm  = !!g.permanent;
        const ringPct = g.target > 0 ? pct : (isPerm ? 100 : 0);
        const ringLbl = g.target > 0 ? pct.toFixed(0) : (isPerm ? '∞' : '—');

        return `
          <div class="goal-card ${isPerm ? 'goal-card-auto' : ''}">
            <div class="goal-ring" style="--pct:${ringPct}">
              <div class="goal-ring-inner">${ringLbl}${g.target > 0 ? '<span>%</span>' : ''}</div>
            </div>
            <div class="goal-body">
              <div class="goal-top">
                <div>
                  ${isPerm ? '<span class="goal-auto-badge">AUTO</span>' : ''}
                  <span class="goal-name">${g.name}</span>
                </div>
                <div style="display:flex;gap:5px">
                  <button class="act-btn" onclick="addToGoal('${g.id}')" title="Add savings"
                          style="color:var(--green);border-color:rgba(52,211,153,.4)">
                    <i class="bi bi-plus"></i>
                  </button>
                  ${!isPerm ? `<button class="act-btn edit" onclick="openGoalModal('${g.id}')"><i class="bi bi-pencil"></i></button>` : ''}
                  <button class="act-btn del" onclick="deleteGoal('${g.id}')"><i class="bi bi-trash"></i></button>
                </div>
              </div>
              ${due}
              <div class="goal-track"><div class="goal-fill" style="width:${ringPct}%;${isPerm ? 'background:var(--accent)' : ''}"></div></div>
              <div class="goal-stats-line">
                <span class="goal-saved">${fmt(g.saved)} saved${g.target > 0 ? ' · ' + pct.toFixed(1) + '%' : ''}</span>
                <span class="goal-rem">${g.target > 0 && rem > 0 ? fmt(rem) + ' to go' : (isPerm ? 'Growing…' : 'No target set')}</span>
              </div>
            </div>
          </div>`;
      }).join('');

  // Update the goals list container
  const el = document.getElementById('goalList');
  if (el) el.innerHTML = html;
}
async function deleteGoal(id) {
  const goals = await getGoals();
  const g = goals.find(x => x.id === id);
  if (!g) return;

  const isPerm = !!g.permanent;
  showConfirm({
    title: isPerm ? 'Delete Budget Savings?' : `Delete "${g.name}"?`,
    msg: isPerm
      ? `This goal has ${fmt(g.saved)} accumulated from monthly budget leftovers. Deleting it won't affect your actual balance — only this tracker. It will be recreated automatically (starting from ₹0) the next time a budget has money left over at month-end.`
      : `This will remove the goal "${g.name}". Your saved amount (${fmt(g.saved)}) is just a tracker — it won't affect your actual balance.`,
    icon: '🗑️', okLabel: 'Delete', okClass: 'btn-danger',
    onOk: async () => {
      const gs  = await getGoals();
      const idx = gs.findIndex(x => x.id === id);
      if (idx > -1) gs.splice(idx, 1);
      await saveGoals(gs);
      renderGoals();
      showToast('Goal deleted', 'success');
    }
  });
}

// A permanent pinned goal that accumulates budget leftovers each month.
// Can be deleted (with a warning) — it'll simply be recreated next time
// a budget has leftover money to sweep in.
const BUDGET_SAVINGS_ID = 'fl_budget_savings_permanent';

async function updateBudgetSavingsGoal(totalLeftover) {
  if (!totalLeftover || totalLeftover <= 0) return;
  const goals = await getGoals();
  let bsGoal  = goals.find(g => g.id === BUDGET_SAVINGS_ID);

  if (!bsGoal) {
    // Create it if it doesn't exist yet
    bsGoal = {
      id:          BUDGET_SAVINGS_ID,
      name:        'Budget Savings',
      target:      0,       // no hard target — grows indefinitely
      saved:       0,
      dueDate:     null,
      created:     new Date().toISOString(),
      permanent:   true,
      pinned:      true,
    };
    goals.unshift(bsGoal);
  }

  const monthKey = new Date().toISOString().slice(0, 7); // YYYY-MM
  const lastKey  = bsGoal.lastAddedMonth;

  if (lastKey === monthKey) return; // already added this month

  bsGoal.saved          += totalLeftover;
  bsGoal.lastAddedMonth  = monthKey;
  // NOTE: target intentionally stays 0 (= no cap, grows indefinitely).
  // Previously this line forced target to match saved on every update,
  // which meant any manual "Add to Goal" got silently clamped back down
  // by addToGoal()'s Math.min(saved+amt, target) cap — the added amount
  // never actually stuck. Leaving target uncapped fixes that: manual
  // additions and automatic monthly rollovers now both just add to `saved`.

  await saveGoals(goals);
  showToast(`Budget savings: +${fmt(totalLeftover)} added to Budget Savings goal`, 'info');
}

