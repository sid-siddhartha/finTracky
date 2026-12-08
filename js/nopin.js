/* Optional "no PIN" mode: no lock screen, no login. Data stays AES-GCM encrypted at rest with a random key kept on this device. */
const NP_FLAG = 'fl_nopin', NP_KEY = 'fl_nopin_key';
const noPinMode = () => localStorage.getItem(NP_FLAG) === '1';
async function _npKey() {
  const raw = localStorage.getItem(NP_KEY); if (!raw) return null;
  return crypto.subtle.importKey('raw', Uint8Array.from(atob(raw), c => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function noPinBoot() {
  const k = await _npKey(); if (!k) { localStorage.removeItem(NP_FLAG); return false; }
  STATE.cryptoKey = k;
  if (typeof migrateFromLocalStorage === 'function') await migrateFromLocalStorage();
  await unlockApp(); return true;
}
// Re-encrypt every record that old key can read. Phase 1 builds everything in memory; phase 2 writes all IDB records in ONE transaction.
async function reencryptAll(oldKey, newKey) {
  const idbW = [], lsW = [], isEnc = v => v && typeof v === 'object' && typeof v.iv === 'string' && typeof v.ct === 'string';
  for (const k of await IDB.keys()) {
    const v = await IDB.get(k); if (!isEnc(v)) continue;
    try { idbW.push([k, await CR.encrypt(await CR.decrypt(v.iv, v.ct, oldKey), newKey)]); } catch { /* not under this key – leave untouched */ }
  }
  for (const k of Object.keys(localStorage)) {
    let v; try { v = JSON.parse(localStorage.getItem(k)); } catch { continue; } if (!isEnc(v)) continue;
    try { lsW.push([k, await CR.encrypt(await CR.decrypt(v.iv, v.ct, oldKey), newKey)]); } catch { }
  }
  await IDB.setMany(idbW); lsW.forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v)));
  return idbW.length + lsW.length;
}
async function removePinLock() {
  if (noPinMode()) return;
  const pin = await showPromptDialog({ title: 'Remove PIN lock', icon: '🔓', msg: 'Anyone who can open FinTracky on this device will be able to see your data. Consider exporting a backup first. Enter your current PIN to confirm.', placeholder: 'Current PIN', okLabel: 'Remove PIN', inputType: 'password' });
  if (pin == null) return;
  if (!(await verifyPin(pin))) return showToast('Wrong PIN – nothing was changed', 'error');
  const raw = crypto.getRandomValues(new Uint8Array(32)), newKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  localStorage.setItem(NP_KEY, btoa(String.fromCharCode(...raw)));
  try { await reencryptAll(STATE.cryptoKey, newKey); } catch (e) { localStorage.removeItem(NP_KEY); return showToast('Could not remove the PIN – your data is unchanged', 'error'); }
  localStorage.setItem(NP_FLAG, '1');
  ['fl_pin_salt', 'fl_pin_cooling'].forEach(k => localStorage.removeItem(k));
  if (typeof biometricEnabled === 'function' && biometricEnabled() && typeof disableBiometric === 'function') disableBiometric();
  STATE.cryptoKey = newKey; clearTimeout(STATE.lockTimer);
  applyNoPinUI(); showToast('PIN lock removed. FinTracky now opens without a PIN.', 'success');
}
function togglePinLock() { return noPinMode() ? showSetup('enable') : removePinLock(); }
function applyNoPinUI() {
  if (!document.getElementById('noPinStyle')) { const s = document.createElement('style'); s.id = 'noPinStyle'; s.textContent = 'body.nopin [onclick="lockApp()"],body.nopin #chgPinLink,body.nopin [onclick*="showSetup(\'change\')"],body.nopin [data-pinonly]{display:none!important}'; document.head.appendChild(s); }
  const on = noPinMode(); document.body.classList.toggle('nopin', on);
  const t = document.getElementById('pinLockText'), b = document.getElementById('pinLockBtn');
  if (t) t.textContent = on ? 'PIN lock is off: FinTracky opens straight away with no PIN and never locks. Your data is still stored encrypted, but the key lives on this device.' : 'FinTracky asks for your PIN to open and locks itself when idle. You can turn this off if you are the only person using this device.';
  if (b) { b.textContent = on ? 'Turn PIN lock back on' : 'Remove PIN lock'; b.className = 'btn ' + (on ? 'btn-inc' : 'btn-danger'); }
}
document.addEventListener('DOMContentLoaded', applyNoPinUI);
if (document.readyState !== 'loading') applyNoPinUI();
