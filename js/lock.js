// js/lock.js — PIN lock, security phrase, session log, first-login prompt
'use strict';

// ── Session Security ──────────────────────────────────
// Generates a random session token on unlock to prevent replay attacks
// All encrypted data reads verify the active session
let _sessionToken = null;

function generateSessionToken() {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  _sessionToken = Array.from(arr).map(b => b.toString(16).padStart(2,'0')).join('');
  sessionStorage.setItem('fl_session', _sessionToken);
}

function validateSession() {
  const stored = sessionStorage.getItem('fl_session');
  return stored && stored === _sessionToken;
}

function clearSession() {
  _sessionToken = null;
  sessionStorage.removeItem('fl_session');
}

// Prevent clickjacking - only run if top-level frame
if (window.self !== window.top) {
  document.body.innerHTML = '<div style="padding:40px;text-align:center;font-family:sans-serif"><h2>FinTracky cannot run inside a frame</h2></div>';
  throw new Error('Frame blocked');
}

// Detect devtools open (basic) and auto-lock
let _devtoolsTimer = null;
const _dt = /./;
_dt.toString = function() {
  if (STATE.cryptoKey) lockApp();
  return '';
};


// ── Session Log ──────────────────────────────────────
function addLog(event, icon) {
  const t = new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  STATE.sessionEvents.unshift({event,icon,time:t});
  if (STATE.sessionEvents.length > CONSTANTS.MAX_LOG) STATE.sessionEvents.pop();
  renderLog();
}
function renderLog() {
  const el = document.getElementById('sessionLog');
  if (!el) return; // session log removed from UI
  el.innerHTML = STATE.sessionEvents.length
    ? STATE.sessionEvents.map(e=>`<div class="log-entry"><span class="log-ev">${e.icon} ${e.event}</span><span class="log-t">${e.time}</span></div>`).join('')
    : '<div style="font-size:11px;color:var(--muted);padding:7px 0">No events yet</div>';
}

// ── Idle Timer ───────────────────────────────────────
function resetIdle() { if (typeof noPinMode === 'function' && noPinMode()) return; clearTimeout(STATE.lockTimer); STATE.lockTimer = setTimeout(lockApp, CONSTANTS.IDLE_MS); }
['click','keydown','mousemove','touchstart'].forEach(e =>
  document.addEventListener(e, () => { if (STATE.cryptoKey) resetIdle(); }, {passive:true})
);

// ── Lock / Unlock ────────────────────────────────────
function lockApp() {
  if (typeof noPinMode === 'function' && noPinMode()) return; // PIN lock is off
  STATE._hasBeenLocked = true;
  clearSession();
  STATE.pinBuf = '';
  STATE.pinVisible = false;
  // The profile drawer lives outside #appWrap in the DOM, so hiding
  // appWrap below doesn't hide it — it would otherwise stay stuck on
  // screen (on top of the lock/welcome/setup screens) until the user
  // manually taps its own close button. Any lock action should close it.
  if (typeof closeProfileDrawer === 'function') closeProfileDrawer();
  const eyeBtn = document.getElementById('pinEyeBtn');
  if (eyeBtn) {
    eyeBtn.innerHTML = '<i class="bi bi-eye-fill"></i>';
    eyeBtn.classList.remove('active');
    eyeBtn.title = 'Show PIN';
  }
  updateDots('', false);
  document.getElementById('lockHint').textContent = '';
  getUserProfile().then(profile => {
    if (profile?.name)
      document.getElementById('lockSub').textContent = 'Welcome back, ' + profile.name + '! Enter your PIN';
  });
  document.getElementById('lockScreen').classList.remove('hidden');
  document.getElementById('appWrap').style.display = 'none';
  addLog('Locked','🔒');
  clearTimeout(STATE.lockTimer);
  if (typeof _syncLockScreenBioButton === 'function') _syncLockScreenBioButton();
}

async function unlockApp() {
  generateSessionToken();
  _showLoadBar();
  document.getElementById('lockScreen').classList.add('hidden');
  const ws = document.getElementById('welcomeScreen');
  if (ws) ws.style.display = 'none';
  document.getElementById('appWrap').style.display = 'block';
  const nav = document.getElementById('bottomNav');
  if (nav) nav.style.display = 'flex';
  addLog('Unlocked','🔓');
  resetIdle();
  await initApp();
  _hideLoadBar();

  // Baseline auto-backup snapshot for this session (throttled — no need
  // to re-snapshot on every single unlock within a short span).
  if (typeof saveAutoBackupSnapshot === 'function') {
    saveAutoBackupSnapshot('Auto (unlock)', { throttleMs: 10 * 60 * 1000 }).catch(() => {});
  }

  // Show name on lock screen for next time
  const profile = await getUserProfile();
  if (profile && profile.name) {
    document.getElementById('lockSub').textContent = 'Welcome back, ' + profile.name + '! Enter your PIN';
    const nameEl = document.getElementById('headerUserName');
    if (nameEl) nameEl.textContent = profile.name;
  }

  // Show opening balance prompt only if this specific account hasn't had
  // one set or been prompted before (checked per-account, not globally —
  // so switching to/adding a different account can prompt again too).
  const acctId  = typeof resolveAccountId === 'function' ? resolveAccountId() : 'default';
  const ob      = await getOpeningBalance();
  const obShown = localStorage.getItem('fl_ob_prompted_' + acctId);
  if (!ob && !obShown) {
    setTimeout(() => {
      if (typeof promptOpeningBalanceForAccount === 'function') promptOpeningBalanceForAccount(acctId);
    }, 800);
  }
}

// ── PIN Dots ─────────────────────────────────────────
// Returns the exact stored PIN length, or null if unknown (PIN set up
// before this was tracked). Shared by the resting-dot display and the
// input cap below.
function _exactPinLength() {
  try {
    const meta = JSON.parse(localStorage.getItem('fl_pin_salt') || 'null');
    return (meta && meta.pinLength >= 4) ? meta.pinLength : null;
  } catch { return null; }
}

// Non-sensitive hint of how many digits the saved PIN has, so the resting
// dot row matches the real PIN length instead of always showing a generic
// 4 until you start typing. Falls back to 4 for PINs set up before this
// was tracked (we don't decrypt just to backfill a cosmetic hint).
function _pinLengthHint() {
  return _exactPinLength() || 4;
}

function updateDots(buf, err) {
  const container = document.getElementById('pinDisplay');
  const count = err ? 8 : Math.max(_pinLengthHint(), buf.length);

  // Reuse existing dot elements instead of tearing down and rebuilding the
  // whole row on every keystroke — that DOM churn (destroy + recreate up
  // to 8 nodes per key press) was the source of visible input lag.
  while (container.children.length < count) container.appendChild(document.createElement('div'));
  while (container.children.length > count) container.removeChild(container.lastChild);

  for (let i = 0; i < count; i++) {
    const d = container.children[i];
    d.className = 'pin-dot';
    d.textContent = '';
    if (err) {
      d.classList.add('error');
    } else if (i < buf.length) {
      d.classList.add('filled');
      if (STATE.pinVisible) {
        d.classList.add('revealed');
        d.textContent = buf[i];
      }
    }
  }
}

// Toggle showing the actual PIN digits vs masked dots, while entering it
function togglePinVisibility() {
  STATE.pinVisible = !STATE.pinVisible;
  const btn = document.getElementById('pinEyeBtn');
  if (btn) {
    btn.innerHTML = STATE.pinVisible
      ? '<i class="bi bi-eye-slash-fill"></i>'
      : '<i class="bi bi-eye-fill"></i>';
    btn.classList.toggle('active', STATE.pinVisible);
    btn.title = STATE.pinVisible ? 'Hide PIN' : 'Show PIN';
  }
  updateDots(STATE.pinBuf, false);
}

function pinKey(d) {
  const maxLen = _exactPinLength() || 8; // legacy PINs (length unknown): keep old generous cap
  if (STATE.pinBuf.length >= maxLen) return;
  if (navigator.vibrate) navigator.vibrate(18);
  STATE.pinBuf += d;
  updateDots(STATE.pinBuf, false);
}
function pinBack() {
  if (!STATE.pinBuf.length) return;
  STATE.pinBuf = STATE.pinBuf.slice(0, -1);
  updateDots(STATE.pinBuf, false);
}

let pinAttempts = 0;
let pinCoolingUntil = 0; // timestamp when cooling ends

function _loadPinCooling() {
  const stored = localStorage.getItem('fl_pin_cooling');
  if (stored) pinCoolingUntil = parseInt(stored, 10) || 0;
}
function _savePinCooling(ts) {
  pinCoolingUntil = ts;
  if (ts) localStorage.setItem('fl_pin_cooling', String(ts));
  else localStorage.removeItem('fl_pin_cooling');
}

function _pinCoolingRemaining() {
  const rem = pinCoolingUntil - Date.now();
  return rem > 0 ? rem : 0;
}

function _formatCooldown(ms) {
  const min = Math.ceil(ms / 60000);
  if (min >= 60) return Math.ceil(min / 60) + 'h';
  return min + ' min';
}

async function attemptUnlock(pin) {
  // New users should come through the welcome screen → showSetupFromWelcome()
  // If somehow no PIN is set and they reach here, redirect to welcome
  if (!hasPinSet()) {
    STATE.pinBuf = ''; updateDots('', false);
    if (typeof showWelcomeIfNew === 'function') showWelcomeIfNew();
    return;
  }
  if (pin.length < 4) { showToast('PIN must be at least 4 digits','warn'); return; }

  // Check cooling period
  const remaining = _pinCoolingRemaining();
  if (remaining > 0) {
    const el = document.getElementById('lockHint');
    el.style.color = 'var(--red)';
    el.textContent = `Too many attempts. Try in ${_formatCooldown(remaining)}.`;
    STATE.pinBuf = ''; updateDots('', false);
    return;
  }

  const ok = await verifyPin(pin);
  if (ok) {
    pinAttempts = 0;
    _savePinCooling(0);
    await unlockApp();
  } else {
    pinAttempts++;
    updateDots('XXXXXXXX', true);
    const el = document.getElementById('lockHint');
    el.style.color = 'var(--red)';
    if (pinAttempts >= CONSTANTS.PIN_ATTEMPTS_WIPE) {
      const coolUntil = Date.now() + CONSTANTS.PIN_COOLDOWN_MS;
      _savePinCooling(coolUntil);
      pinAttempts = 0;
      el.textContent = 'Too many wrong attempts. Locked for 1 hour.';
    } else {
      el.textContent = `Wrong PIN (${pinAttempts}/${CONSTANTS.PIN_ATTEMPTS_WIPE})`;
    }
    document.getElementById('pinDisplay').classList.add('shake');
    setTimeout(() => {
      document.getElementById('pinDisplay').classList.remove('shake');
      STATE.pinBuf = ''; updateDots('', false);
      // Refresh hint if in cooling
      const rem2 = _pinCoolingRemaining();
      if (rem2 > 0) {
        el.textContent = `Too many attempts. Try in ${_formatCooldown(rem2)}.`;
      }
    }, 450);
  }
}

// Keyboard support for desktop
document.addEventListener('keydown', e => {
  const ls = document.getElementById('lockScreen');
  if (ls.classList.contains('hidden')) return;
  const modalOpen = document.querySelector('.modal-overlay.show');
  if (modalOpen) return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT') return;
  if (e.key>='0'&&e.key<='9') { e.preventDefault(); pinKey(e.key); }
  else if (e.key==='Backspace') { e.preventDefault(); pinBack(); }
  else if (e.key==='Enter' && STATE.pinBuf.length>=4) attemptUnlock(STATE.pinBuf);
});

// ── Phrase functions removed (no longer needed) ──────
function generateAndShowPhrase() {}
function downloadPhrase() {}

// ── Setup Modal ───────────────────────────────────────
let setupMode = 'first';

function showSetup(mode) {
  setupMode = mode;
  const titles = {first:'Welcome to FinTracky', change:'Change PIN', reset:'Reset Data & PIN', enable:'Turn PIN lock on'};
  const subs   = {
    first:  'Set your name and a PIN to protect your data.',
    change: 'Enter a new 4–8 digit PIN. Your data will be re-encrypted.',
    reset:  '⚠️ This permanently deletes ALL data and resets your PIN.',
    enable: 'Choose a 4–8 digit PIN. Your data will be re-encrypted with it.',
  };
  document.getElementById('setupTitle').textContent = titles[mode];
  document.getElementById('setupSub').textContent   = subs[mode];
  ['newPin','confirmPin','setupName'].forEach(id => {
    const el = document.getElementById(id); if(el) el.value='';
  });
  const nameWrap = document.getElementById('nameWrap');
  if (nameWrap) nameWrap.style.display = mode==='first' ? 'block' : 'none';
  document.getElementById('setupCancelBtn').style.display = mode==='first' ? 'none' : '';
  document.getElementById('setupModal').classList.add('show');
  setTimeout(() => {
    const first = mode==='first' ? document.getElementById('setupName') : document.getElementById('newPin');
    if (first) first.focus();
  }, 150);
}

function clampPin(el) {
  el.value = el.value.replace(/\D/g,'');
  if (el.value.length > 8) el.value = el.value.slice(0,8);
}

function closeSetup() { document.getElementById('setupModal').classList.remove('show'); }

async function savePin() {
  const name   = (document.getElementById('setupName')?.value||'').trim();
  const np     = document.getElementById('newPin').value.trim();
  const cp     = document.getElementById('confirmPin').value.trim();
  // Use a fixed internal phrase — no user entry needed
  const phrase = 'fintrackysecure_' + np;
  if (!np || !/^\d{4,8}$/.test(np)) { showToast('PIN must be 4–8 digits','error'); return; }
  if (np !== cp)                      { showToast('PINs do not match','error'); return; }

  if (setupMode==='reset') {
    await clearSilent();
    await setupPin(np, phrase);
    if (name) await saveUserProfile({name});
    closeSetup(); await unlockApp();
    showToast('Data cleared & new PIN set','success'); return;
  }
  if (setupMode==='enable' && typeof noPinMode === 'function' && noPinMode()) {
    const _old = STATE.cryptoKey;
    await setupPin(np, phrase);
    await reencryptAll(_old, STATE.cryptoKey);
    localStorage.removeItem('fl_nopin'); localStorage.removeItem('fl_nopin_key');
    closeSetup(); applyNoPinUI(); showToast('PIN lock is on again','success'); return;
  }
  if (setupMode==='change' && hasPinSet()) {
    // Re-encrypt EVERYTHING the old key can read (data, budgets, goals, plan, people, net worth, ...), not a fixed list.
    const _old = STATE.cryptoKey;
    await setupPin(np, phrase);
    await reencryptAll(_old, STATE.cryptoKey);
    // The biometric vault wraps the OLD pin — it's now stale, so disable it
    // rather than leave a quick-unlock button that will just fail.
    if (typeof biometricEnabled === 'function' && biometricEnabled() && typeof disableBiometric === 'function') {
      disableBiometric();
      showToast('PIN changed — biometric unlock was reset, re-enable it in Security','info');
    }
    closeSetup();
    showToast('PIN changed & data re-encrypted','success');
    addLog('PIN changed','🔑'); return;
  }
  await setupPin(np, phrase);
  if (name) await saveUserProfile({name});
  // Use the dedicated Bank/Account Name field for the default account —
  // separate from the person's own name. Falls back to "Personal" if left blank.
  const bankName = (document.getElementById('setupBankName')?.value || '').trim();
  try {
    const finalBankName = bankName || 'Personal';
    localStorage.setItem('fl_default_bank_name', finalBankName);
    const accounts = getAccounts();
    const def = accounts.find(a => a.id === 'default');
    if (def && (def.name === 'Personal' || !def.name)) {
      def.name = finalBankName;
      saveAccounts(accounts);
    }
  } catch {}
  closeSetup(); await unlockApp();
  showToast('Welcome to FinTracky, ' + (name||'friend') + '!','success');
}

// ── Recovery ─────────────────────────────────────────
function showRecovery() {
  const m = document.getElementById('recoveryModal');
  if (m) m.classList.add('show');
}
function closeRecovery() { document.getElementById('recoveryModal').classList.remove('show'); }

async function doRecovery() {
  const phrase = (document.getElementById('recPhrase') || {value:''}).value.trim();
  const np     = (document.getElementById('recNewPin') || {value:''}).value.trim();
  const cp     = (document.getElementById('recConfirmPin') || {value:''}).value.trim();
  if (!phrase)                   { showToast('Enter security phrase','error'); return; }
  if (!/^\d{4,8}$/.test(np))    { showToast('New PIN must be 4–8 digits','error'); return; }
  if (np !== cp)                 { showToast('PINs do not match','error'); return; }
  const meta = JSON.parse(localStorage.getItem('fl_pin_salt')||'null');
  if (!meta||!meta.hasPhrase)    { showToast('No security phrase was set','error'); return; }
  try {
    const pk     = await derivePhraseKey(phrase);
    const oldPin = await CR.decrypt(meta.phraseIv, meta.phraseCt, pk);
    if (!await verifyPin(oldPin)) throw new Error();
    const od=await getData(), ob=await getBudgets(), og=await getGoals();
    const oba=await getOpeningBalance(), pr=await getUserProfile();
    await setupPin(np, phrase);
    if (od.length)              await saveData(od);
    if (Object.keys(ob).length) await saveBudgets(ob);
    if (og.length)              await saveGoals(og);
    if (oba)                    await saveOpeningBalance(oba);
    if (pr)                     await saveUserProfile(pr);
    if (typeof biometricEnabled === 'function' && biometricEnabled() && typeof disableBiometric === 'function') {
      disableBiometric();
    }
    closeRecovery(); await unlockApp();
    showToast('PIN recovered — all data intact','success');
    addLog('PIN recovered via phrase','🔓');
  } catch { showToast('Security phrase incorrect','error'); }
}

// ── First-login Opening Balance Prompt ───────────────
// (closeObPrompt / obPromptSetNow now live in openingbalance.js, which
// supports targeting a specific account — needed since the prompt fires
// both at login and whenever a new account is added.)

// Load cooling state on startup
_loadPinCooling();

// ── Boot load bar (shown on the lock screen itself) ──────────
// Runs real checks so the bar reflects genuine readiness:
//   15% – bar appears, scripts are running
//   35% – IndexedDB opens successfully
//   55% – all deferred JS modules are ready (DOMContentLoaded)
//   72% – Service Worker registered (offline cache ready)
//   88% – Network probe (Netlify reachable, or offline accepted)
//   100% – all done, keypad enabled
(function _bootLoadBar() {
  const ls   = document.getElementById('lockScreen');
  const bar  = document.getElementById('appLoadBar');
  const fill = document.getElementById('appLoadBarFill');
  const sub  = document.getElementById('lockSub');
  if (!ls || !bar || !fill) return;

  function setP(pct, label) {
    fill.style.width = pct + '%';
    if (sub && label) sub.textContent = label;
  }

  function finish() {
    setP(100, '');
    setTimeout(() => {
      bar.classList.add('done');
      setTimeout(() => { bar.style.display = 'none'; fill.style.width = '0%'; }, 380);
      ls.classList.remove('booting');
      // PIN lock turned off by the user → open straight into the app
      if (typeof noPinMode === 'function' && noPinMode()) { noPinBoot(); return; }
      // New user → show welcome screen
      if (typeof hasPinSet === 'function' && !hasPinSet()) {
        if (typeof showWelcomeIfNew === 'function') showWelcomeIfNew();
        return;
      }
      // Returning user → personalise PIN screen
      const defaultSub = 'Enter your PIN (4–8 digits) and press ↵';
      if (typeof getUserProfile === 'function') {
        getUserProfile().then(profile => {
          if (sub) sub.textContent = profile?.name
            ? `Welcome back, ${profile.name}! Enter your PIN`
            : defaultSub;
        }).catch(() => { if (sub) sub.textContent = defaultSub; });
      } else {
        if (sub) sub.textContent = defaultSub;
      }
    }, 250);
  }

  // Start
  ls.classList.add('booting');
  bar.style.display = 'block';
  bar.classList.remove('done');
  setP(15, 'Starting FinTracky…');

  // Stage 1: IDB open check (~300ms real work)
  const stage1 = new Promise(resolve => {
    const req = indexedDB.open('fintrackly_db');
    const timer = setTimeout(resolve, 600); // cap wait at 600ms
    req.onsuccess = () => { clearTimeout(timer); req.result.close(); resolve(); };
    req.onerror   = () => { clearTimeout(timer); resolve(); };
    req.onblocked = () => { clearTimeout(timer); resolve(); };
  });

  stage1.then(() => {
    setP(35, 'Loading data…');

    // Stage 2: DOMContentLoaded (JS modules parsed & ready)
    const stage2 = new Promise(resolve => {
      if (document.readyState !== 'loading') {
        resolve();
      } else {
        document.addEventListener('DOMContentLoaded', resolve, { once: true });
      }
    });

    return stage2;
  }).then(() => {
    setP(55, 'Preparing app…');

    // Stage 3: SW registration (non-blocking, cap at 1.2s)
    const stage3 = new Promise(resolve => {
      if (!('serviceWorker' in navigator)) { resolve(); return; }
      const timer = setTimeout(resolve, 1200);
      navigator.serviceWorker.ready
        .then(() => { clearTimeout(timer); resolve(); })
        .catch(() => { clearTimeout(timer); resolve(); });
    });

    return stage3;
  }).then(() => {
    setP(72, 'Checking connection…');

    // Stage 4: Network probe — try to reach the app's own origin
    // Uses a cache-busted tiny request. If offline, we still proceed.
    const stage4 = new Promise(resolve => {
      const timer = setTimeout(resolve, 1500); // max 1.5s wait
      fetch(location.origin + '/manifest.json?_nc=' + Date.now(), {
        method: 'HEAD', cache: 'no-store'
      }).then(() => { clearTimeout(timer); resolve(); })
        .catch(() => { clearTimeout(timer); resolve(); }); // offline is fine
    });

    return stage4;
  }).then(() => {
    setP(88, 'Almost ready…');

    // Stage 5: small deliberate pause so 88% registers visually,
    // then give getUserProfile a chance to read from IDB (~250ms)
    return new Promise(resolve => setTimeout(resolve, 320));
  }).then(finish);
})();
