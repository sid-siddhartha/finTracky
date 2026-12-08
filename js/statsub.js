/* Budget + Savings sub-tabs inside Stats (reuses the existing sub-tab styling and budget.js / goals.js logic). */
function fillBudgetCats() {
  const sel = document.getElementById('budgetCat'); if (!sel || typeof CAT_GROUPS === 'undefined') return;
  const cur = sel.value;
  sel.innerHTML = '<option value="NA">Select category…</option>' + CAT_GROUPS.map(g => {
    const items = g.items.filter(i => !/custom/i.test(i));
    return items.length ? `<optgroup label="${escHtml(g.label)}">${items.map(i => `<option value="${escHtml(i)}">${escHtml(i)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  sel.value = [...sel.options].some(o => o.value === cur) ? cur : 'NA';
}
function switchStatsSub(which, btn) {
  btn.parentElement.querySelectorAll('.sub-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
  [['ov', 'statsOvPanel'], ['budget', 'statsBudgetPanel'], ['goals', 'statsGoalsPanel']].forEach(([k, id]) => { const el = document.getElementById(id); if (el) el.style.display = k === which ? 'block' : 'none'; });
  if (which === 'budget') { fillBudgetCats(); renderBudget(); }
  if (which === 'goals') renderGoals();
}
