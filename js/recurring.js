// js/recurring.js — Auto-entry for recurring transactions
// Checks on every app load whether any recurring transaction is due
// and automatically creates a copy. Shows a single grouped toast.
'use strict';

async function autoAddRecurring() {
  const data   = await getAllData();
  const today  = new Date();
  const todayY = today.getFullYear();
  const todayM = today.getMonth();
  const todayD = today.getDate();
  const todayStr = today.toISOString().slice(0, 10);

  // Get recurring templates (any entry with recurring=true and a reminderDay)
  const templates = data.filter(d => d.recurring && d.reminderDay);
  if (!templates.length) return;

  const lastRunKey = 'fl_rec_autorun_' + todayStr;
  if (localStorage.getItem(lastRunKey)) return; // already ran today

  const added = [];
  const nowTs = Date.now();

  for (const tmpl of templates) {
    const day = parseInt(tmpl.reminderDay, 10);
    if (isNaN(day) || day < 1 || day > 31) continue;

    // Is today the scheduled day (or the closest valid day this month)?
    const daysInMonth  = new Date(todayY, todayM + 1, 0).getDate();
    const scheduledDay = Math.min(day, daysInMonth);
    if (todayD !== scheduledDay) continue;

    // Don't duplicate — check if we already added this template today
    const alreadyToday = data.some(d =>
      d.recurringFrom === tmpl.id && d.date === todayStr
    );
    if (alreadyToday) continue;

    // Clone the template as today's transaction
    const newId = 'rx_' + nowTs + '_' + Math.random().toString(36).slice(2, 8);
    const entry = {
      id:           newId,
      date:         todayStr,
      amount:       tmpl.amount,
      category:     tmpl.category,
      payment:      tmpl.payment || 'Online',
      note:         tmpl.note    || '',
      merchant:     tmpl.merchant || '',
      type:         tmpl.type,
      account:      tmpl.account || null,
      recurring:    false,        // the copy is NOT a recurring template itself
      recurringFrom: tmpl.id,    // link back to template for dedup
      entryOrder:   nowTs,
      autoAdded:    true,
    };
    data.push(entry);
    added.push(entry);
  }

  if (!added.length) {
    localStorage.setItem(lastRunKey, '1');
    return;
  }

  await saveData(data);
  localStorage.setItem(lastRunKey, '1');

  // Show a grouped toast
  if (added.length === 1) {
    showToast(`Auto-added: ${added[0].category} ${fmt(Number(added[0].amount))}`, 'info');
  } else {
    showToast(`Auto-added ${added.length} recurring transactions`, 'info');
  }

  // Refresh UI
  await renderBalance();
  buildTagFilters();
  buildMonthFilter();
  renderTable();
  updateTxBadge();
}
