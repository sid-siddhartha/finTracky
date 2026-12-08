// js/notifications.js — Web Push / local notification system
'use strict';

const NOTIF_KEY = 'fl_notif_enabled'; // 'true' | 'false'

// ── Permission & toggle ───────────────────────────────
function notifEnabled() {
  return localStorage.getItem(NOTIF_KEY) === 'true';
}

async function enableNotifications() {
  if (!('Notification' in window) || typeof Notification === 'undefined') {
    showToast('Notifications not supported in this browser', 'error');
    return false;
  }
  if (Notification.permission === 'denied') {
    showToast('Notifications blocked — please allow in browser settings', 'error');
    return false;
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    showToast('Notification permission not granted', 'error');
    return false;
  }
  localStorage.setItem(NOTIF_KEY, 'true');
  _syncNotifToggle(true);
  showToast('Notifications enabled ✓', 'success');
  // Register periodic checks via SW
  await _registerSWNotifChecks();
  return true;
}

function disableNotifications() {
  localStorage.setItem(NOTIF_KEY, 'false');
  _syncNotifToggle(false);
  showToast('Notifications disabled', 'info');
}

function _syncNotifToggle(on) {
  const tog  = document.getElementById('notifToggleSw'); if (!tog) return;
  const lbl  = document.getElementById('notifToggleLbl');
  const perm = document.getElementById('notifPermStatus');
  if (tog)  tog.classList.toggle('on', on);
  if (lbl)  lbl.textContent = on ? 'On' : 'Off';
  if (perm) {
    const p = ('Notification' in window) ? Notification.permission : 'unsupported';
    perm.textContent = p === 'granted'     ? '✓ Permission granted' :
                       p === 'denied'      ? '✗ Blocked in browser' :
                       p === 'unsupported' ? '✗ Not supported in this browser' : '⏳ Not yet asked';
    perm.style.color  = p === 'granted' ? 'var(--green)' : p === 'denied' ? 'var(--red)' : 'var(--muted)';
  }
}

async function toggleNotifications() {
  if (notifEnabled()) {
    disableNotifications();
  } else {
    await enableNotifications();
  }
}

// Call on security tab open to sync state
function initNotifUI() {
  if (!('Notification' in window)) {
    // Browser doesn't support notifications — show disabled state
    const perm = document.getElementById('notifPermStatus');
    if (perm) { perm.textContent = '✗ Not supported in this browser'; perm.style.color = 'var(--red)'; }
    _syncNotifToggle(false);
    return;
  }
  const on = notifEnabled() && Notification.permission === 'granted';
  _syncNotifToggle(on);
}

// ── Send local notification ───────────────────────────
function sendNotification(title, body, tag) {
  if (!notifEnabled()) return;
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  // Try via SW (works when tab is backgrounded)
  if (navigator.serviceWorker?.controller) {
    navigator.serviceWorker.controller.postMessage({
      type: 'SHOW_NOTIF', title, body, tag: tag || 'finTracky',
    });
  } else {
    // Fallback: direct API (only works when tab is open)
    new Notification(title, { body, icon: '/icon.svg', tag: tag || 'finTracky' });
  }
}

// ── Schedule follow-up checks via SW ─────────────────
async function _registerSWNotifChecks() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  // Periodic background sync if supported
  if ('periodicSync' in reg) {
    try {
      await reg.periodicSync.register('fl-daily-check', { minInterval: 24 * 60 * 60 * 1000 });
    } catch(e) { /* not supported on all browsers */ }
  }
}

// ── Run checks and fire notifications ────────────────
async function runNotificationChecks() {
  if (!('Notification' in window)) return;
  if (!notifEnabled() || Notification.permission !== 'granted') return;
  const today = new Date().toISOString().slice(0, 10);
  const data  = await getData();

  // 1. Split follow-ups due today or overdue
  const due = [];
  data.filter(d => d.isGroup && d.persons).forEach(rec => {
    rec.persons.forEach((p, idx) => {
      if (p.followUpDate && p.followUpDate <= today &&
          p.status !== 'received' && p.status !== 'waived' && p.status !== 'cancelled') {
        due.push({ p, rec });
      }
    });
  });
  if (due.length === 1) {
    const { p, rec } = due[0];
    const place = rec.merchant || rec.category;
    sendNotification(
      'Split Follow-up Due',
      p.name + ' owes ' + fmt(p.share) + ' from ' + place,
      'split-followup'
    );
  } else if (due.length > 1) {
    sendNotification(
      due.length + ' Split Follow-ups Due',
      due.map(d => d.p.name).join(', ') + ' — open FinTracky to review',
      'split-followup'
    );
  }

  // 2. Month-end reminder (days 1–5)
  const day = new Date().getDate();
  if (day >= 1 && day <= 5) {
    const ym     = _meYm();
    const pdfDone = localStorage.getItem(ME_KEY_PDF + '_' + ym) === '1';
    const csvDone = localStorage.getItem(ME_KEY_CSV + '_' + ym) === '1';
    if (!pdfDone || !csvDone) {
      const missing = [];
      if (!pdfDone) missing.push('PDF');
      if (!csvDone) missing.push('CSV');
      sendNotification(
        'Month-End Download Pending',
        'Please download your ' + missing.join(' & ') + ' before the 5th — FinTracky',
        'month-end'
      );
    }
  }

  // 3. Budget exceeded
  const budgets = await getBudgets();
  const now     = new Date();
  const ym2     = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const monthData = data.filter(d => {
    const dp = new Date(d.date + 'T00:00:00');
    return dp.getFullYear() === now.getFullYear() && dp.getMonth() === now.getMonth();
  });
  Object.entries(budgets).forEach(([cat, limit]) => {
    const budgetKeys = new Set(Object.keys(budgets));
    const spent = monthData.filter(d => d.type === 'debit' && matchBudgetCat(d.category, budgetKeys) === cat)
                            .reduce((s, d) => s + Number(d.amount), 0);
    if (spent > limit) {
      sendNotification(
        'Budget Exceeded: ' + cat,
        'Spent ' + fmt(spent) + ' vs budget ' + fmt(limit) + ' this month',
        'budget-' + cat
      );
    }
  });
}

// ── Schedule SW background check payload ─────────────
// Called after app loads — sends upcoming follow-up data to SW
// so it can fire notifications even when the tab is closed
async function _scheduleSWPayload() {
  if (!navigator.serviceWorker?.controller) return;
  const data = await getData();
  const today = new Date().toISOString().slice(0, 10);

  // Collect pending follow-ups
  const followUps = [];
  data.filter(d => d.isGroup && d.persons).forEach(rec => {
    rec.persons.forEach(p => {
      if (p.followUpDate && p.status !== 'received' && p.status !== 'waived' && p.status !== 'cancelled') {
        followUps.push({
          date:  p.followUpDate,
          name:  p.name,
          share: p.share,
          place: rec.merchant || rec.category,
        });
      }
    });
  });

  // Month-end pending
  const ym = typeof _meYm === 'function' ? _meYm() : '';
  const pdfDone = ym ? localStorage.getItem('fl_me_pdf_done_' + ym) === '1' : true;
  const csvDone = ym ? localStorage.getItem('fl_me_csv_done_' + ym) === '1' : true;
  const monthEndPending = (!pdfDone || !csvDone)
    ? [!pdfDone && 'PDF', !csvDone && 'CSV'].filter(Boolean).join(' & ')
    : null;

  navigator.serviceWorker.controller.postMessage({
    type: 'SCHEDULE_CHECK',
    payload: { followUps, monthEndPending },
  });
}

// ── Bill Due-Date Push Notifications ──────────────────────────
// Schedule browser notifications 2 days before each recurring bill's
// scheduled day. Uses the Notification API + setTimeout for the session.
// On each app unlock we re-schedule for the current session window.
async function scheduleBillReminders() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'denied') return;

  const data = await getAllData();
  const bills = data.filter(d => d.recurring && d.reminderDay && d.type === 'debit');
  if (!bills.length) return;

  const now       = new Date();
  const todayD    = now.getDate();
  const todayY    = now.getFullYear();
  const todayM    = now.getMonth();

  for (const bill of bills) {
    const dueDay  = parseInt(bill.reminderDay, 10);
    if (isNaN(dueDay)) continue;

    // Notify 2 days before
    const notifyDay = dueDay - 2;

    // Find when that notification should fire this month or next
    let targetDate = new Date(todayY, todayM, notifyDay, 9, 0, 0); // 9 AM on notify day
    if (targetDate <= now) {
      // Already passed this month — check next month
      targetDate = new Date(todayY, todayM + 1, notifyDay, 9, 0, 0);
    }

    const msUntil = targetDate.getTime() - now.getTime();
    if (msUntil < 0 || msUntil > 7 * 24 * 60 * 60 * 1000) continue; // only schedule within 7 days

    const merchant = bill.merchant || bill.category;
    const amount   = fmt(Number(bill.amount));
    const dueDateStr = new Date(todayY, targetDate.getMonth(), dueDay)
      .toLocaleDateString('en-IN', { day:'numeric', month:'short' });

    setTimeout(async () => {
      if (Notification.permission !== 'granted') return;
      try {
        new Notification('FinTracky — Bill Due Soon', {
          body: `${merchant} · ${amount} is due on ${dueDateStr}`,
          icon: '/icon.svg',
          tag:  'bill_' + bill.id,
          badge: '/icon.svg',
          silent: false,
        });
      } catch (_) {}
    }, msUntil);
  }
}

// Request notification permission + schedule on first unlock
async function initBillReminders() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'default') {
    // Ask gently — only prompt after unlock so the context is clear
    try { await Notification.requestPermission(); } catch (_) {}
  }
  await scheduleBillReminders();
}
