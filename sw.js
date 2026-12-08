// sw.js — Service Worker: caching + notification delivery
'use strict';

const CACHE_VERSION = 'fintracky-v32';

// App shell — precached on install so repeat visits load instantly from
// cache instead of re-fetching every JS/CSS file over the network.
const PRECACHE_URLS = [
  '/', '/index.html', '/manifest.json', '/icon.svg', '/css/styles.css',
  '/js/idb.js', '/js/banks.js', '/js/accounts.js', '/js/state.js',
  '/js/crypto.js', '/js/storage.js', '/js/currency.js', '/js/theme.js',
  '/js/lock.js', '/js/form.js', '/js/group.js', '/js/entries.js',
  '/js/balance.js', '/js/openingbalance.js', '/js/transactions.js',
  '/js/budget.js', '/js/goals.js', '/js/stats.js', '/js/backup.js',
  '/js/monthend.js', '/js/recurring.js', '/js/networth.js', '/js/creditcards.js', '/js/notifications.js',
  '/js/labels.js', '/js/receipts.js', '/js/csvimport.js', '/js/biometric.js', '/js/autobackup.js',
  '/js/planengine.js',
  '/js/plan.js',
  '/js/people.js',
  '/js/dash.js',
  '/js/statsub.js',
  '/js/nopin.js',
  '/js/app.js',
  // Vendor assets — bundled locally instead of loaded from a CDN, so the
  // app keeps working fully offline (including CSV/Excel/PDF import and
  // backup zip export) even on first install with no network yet cached.
  '/vendor/bootstrap-icons/bootstrap-icons.min.css',
  '/vendor/bootstrap-icons/fonts/bootstrap-icons.woff2',
  '/vendor/bootstrap-icons/fonts/bootstrap-icons.woff',
  '/vendor/fonts/fonts.css',
  '/vendor/fonts/files/dm-serif-display-latin-400-normal.woff2',
  '/vendor/fonts/files/dm-serif-display-latin-400-italic.woff2',
  '/vendor/fonts/files/dm-mono-latin-400-normal.woff2',
  '/vendor/fonts/files/dm-mono-latin-500-normal.woff2',
  '/vendor/fonts/files/outfit-latin-300-normal.woff2',
  '/vendor/fonts/files/outfit-latin-400-normal.woff2',
  '/vendor/fonts/files/outfit-latin-500-normal.woff2',
  '/vendor/fonts/files/outfit-latin-600-normal.woff2',
  '/vendor/jszip/jszip.min.js',
  '/vendor/xlsx/xlsx.full.min.js',
  '/vendor/pdfjs/pdf.min.js',
  '/vendor/pdfjs/pdf.worker.min.js',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_VERSION)
      .then(c => c.addAll(PRECACHE_URLS))
      .catch(() => {}) // don't block install if one URL 404s on an old deploy
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first for HTML (always get the latest deploy when online),
// stale-while-revalidate for assets: instant repeat loads from cache,
// while a fresh copy is fetched in the background and saved for next
// time — so a new Netlify deploy is picked up automatically within one
// extra reload, with no need to manually bump CACHE_VERSION each time.
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          const clone = res.clone();
          caches.open(CACHE_VERSION).then(c => c.put(e.request, clone));
          return res;
        })
        .catch(() => caches.match(e.request).then(c => c || caches.match('/index.html')))
    );
    return;
  }
  e.respondWith(
    caches.open(CACHE_VERSION).then(cache =>
      cache.match(e.request).then(cached => {
        const network = fetch(e.request).then(res => {
          if (res && res.ok) cache.put(e.request, res.clone());
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    )
  );
});

// ── Receive messages from app ─────────────────────────
self.addEventListener('message', e => {
  if (!e.data) return;

  if (e.data === 'skipWaiting') {
    self.skipWaiting();
    return;
  }

  if (e.data === 'GET_VERSION') {
    e.source && e.source.postMessage({ type: 'VERSION', version: CACHE_VERSION });
    return;
  }

  if (e.data.type === 'SHOW_NOTIF') {
    const { title, body, tag } = e.data;
    self.registration.showNotification(title, {
      body,
      icon:   '/icon.svg',
      badge:  '/icon.svg',
      tag:    tag || 'fintracky',
      renotify: true,
      data:   { url: self.location.origin },
    });
  }

  if (e.data.type === 'SCHEDULE_CHECK') {
    // Store pending check data (follow-ups, month-end) from app
    // SW can't access IndexedDB easily, so we store as JSON in cache
    caches.open('fl-notif-data').then(c => {
      c.put('/fl-notif-schedule', new Response(JSON.stringify(e.data.payload)));
    });
  }
});

// ── Notification click — focus or open app ────────────
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const client of list) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      return clients.openWindow(e.notification.data?.url || '/');
    })
  );
});

// ── Periodic background sync ──────────────────────────
self.addEventListener('periodicsync', e => {
  if (e.tag === 'fl-daily-check') {
    e.waitUntil(_doBackgroundCheck());
  }
});

async function _doBackgroundCheck() {
  // Read scheduled data stored by app
  const cache = await caches.open('fl-notif-data');
  const res   = await cache.match('/fl-notif-schedule');
  if (!res) return;
  const payload = await res.json();
  const today   = new Date().toISOString().slice(0, 10);

  // Fire follow-up notifications
  if (payload.followUps) {
    const due = payload.followUps.filter(f => f.date <= today);
    if (due.length === 1) {
      await self.registration.showNotification('Split Follow-up Due', {
        body: due[0].name + ' owes ₹' + due[0].share + ' from ' + due[0].place,
        icon: '/icon.svg', tag: 'split-followup',
      });
    } else if (due.length > 1) {
      await self.registration.showNotification(due.length + ' Split Follow-ups Due', {
        body: due.map(d => d.name).join(', ') + ' — open FinTracky',
        icon: '/icon.svg', tag: 'split-followup',
      });
    }
  }

  // Month-end reminder
  if (payload.monthEndPending) {
    const day = new Date().getDate();
    if (day >= 1 && day <= 5) {
      await self.registration.showNotification('Month-End Download Pending', {
        body: 'Download your ' + payload.monthEndPending + ' before the 5th — FinTracky',
        icon: '/icon.svg', tag: 'month-end',
      });
    }
  }
}
