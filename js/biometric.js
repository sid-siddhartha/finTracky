// js/biometric.js — Optional biometric quick-unlock (WebAuthn platform authenticator)
//
// Security model, spelled out because it differs from the PIN:
// FinTracky has no server, so there's nothing to bind a WebAuthn credential
// to remotely. What this feature actually does is gate a locally-wrapped
// copy of your PIN behind a successful platform-authenticator ceremony
// (Face/Touch/Fingerprint unlock). That ceremony is a genuine OS-level
// check, but the wrapped PIN and its unwrap key both live in this device's
// localStorage — the same trust boundary as the rest of the app. It's a
// convenience layer on top of your device's own lock screen, not an
// additional cryptographic barrier. Your PIN remains the sole key that
// actually derives the AES-256 encryption key for your data.
'use strict';

function biometricSupported() {
  return !!(window.PublicKeyCredential && navigator.credentials);
}

async function biometricPlatformAvailable() {
  if (!biometricSupported()) return false;
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
  catch { return false; }
}

function biometricEnabled() { return localStorage.getItem('fl_bio_enabled') === '1'; }

function _bioB64(buf)  { return btoa(String.fromCharCode(...new Uint8Array(buf))); }
function _bioUnb64(str){ return Uint8Array.from(atob(str), c => c.charCodeAt(0)).buffer; }

async function enableBiometric() {
  if (!(await biometricPlatformAvailable())) {
    showToast('Biometric unlock is not available on this device', 'error');
    return;
  }
  const pin = await showPromptDialog({
    title: 'Confirm your PIN', icon: '🔐', inputType: 'password',
    msg: 'Enter your current PIN to enable biometric unlock.',
    placeholder: 'Current PIN', okLabel: 'Confirm',
  });
  if (!pin) return;
  if (!await verifyPin(pin)) { showToast('Incorrect PIN', 'error'); return; }

  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId    = crypto.getRandomValues(new Uint8Array(16));
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'FinTracky' },
        user: { id: userId, name: 'fintracky-user', displayName: 'FinTracky User' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
        timeout: 60000,
      },
    });
    if (!cred) throw new Error('No credential created');

    const wrapKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const iv      = crypto.getRandomValues(new Uint8Array(12));
    const ct      = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrapKey, new TextEncoder().encode(pin));
    const rawKey  = await crypto.subtle.exportKey('raw', wrapKey);

    localStorage.setItem('fl_bio_cred_id', _bioB64(cred.rawId));
    localStorage.setItem('fl_bio_vault', JSON.stringify({ iv: _bioB64(iv), ct: _bioB64(ct), key: _bioB64(rawKey) }));
    localStorage.setItem('fl_bio_enabled', '1');
    showToast('Biometric unlock enabled', 'success');
  } catch (e) {
    showToast('Could not set up biometric unlock', 'error');
  }
  syncBiometricSettingUI();
  _syncLockScreenBioButton();
}

function disableBiometric() {
  ['fl_bio_cred_id', 'fl_bio_vault', 'fl_bio_enabled'].forEach(k => localStorage.removeItem(k));
  showToast('Biometric unlock disabled', 'success');
  syncBiometricSettingUI();
  _syncLockScreenBioButton();
}

async function toggleBiometricSetting() {
  if (biometricEnabled()) disableBiometric();
  else await enableBiometric();
}

// ── Settings screen toggle sync ───────────────────────
async function syncBiometricSettingUI() {
  const sw  = document.getElementById('bioToggleSw');
  const lbl = document.getElementById('bioToggleLbl');
  const sup = document.getElementById('bioSupportStatus');
  if (!sw) return;
  const on = biometricEnabled();
  sw.classList.toggle('on', on);
  if (lbl) lbl.textContent = on ? 'On' : 'Off';
  if (sup) {
    if (!biometricSupported())           { sup.textContent = '✗ Not supported in this browser'; sup.style.color = 'var(--red)'; }
    else if (!(await biometricPlatformAvailable())) { sup.textContent = '✗ No fingerprint/face unlock set up on this device'; sup.style.color = 'var(--red)'; }
    else                                  { sup.textContent = '✓ Available on this device'; sup.style.color = 'var(--green)'; }
  }
}

// ── Lock screen quick-unlock button ───────────────────
async function _syncLockScreenBioButton() {
  const row4 = document.getElementById('pinKeypadRow4');
  const backTop = document.getElementById('pinBackBtnTop');
  if (!row4) return;

  const useBioLayout = biometricEnabled() && await biometricPlatformAvailable();
  const confirmBtn = `<button class="pin-key confirm" onclick="if(STATE.pinBuf.length>=4)attemptUnlock(STATE.pinBuf)">&#x21B5;</button>`;
  const zeroBtn     = `<button class="pin-key" onclick="pinKey('0')">0</button>`;
  const backBtn     = `<button class="pin-key del" onclick="pinBack()"><i class="bi bi-backspace"></i></button>`;
  const bioBtn      = `<button class="pin-key bio" onclick="tryBiometricUnlock()" title="Unlock with Biometrics" type="button"><i class="bi bi-fingerprint"></i></button>`;

  if (useBioLayout) {
    // Biometric enabled: backspace moves up next to the eye toggle, freeing
    // the bottom-right keypad slot for a fingerprint shortcut
    row4.innerHTML = confirmBtn + zeroBtn + bioBtn;
    if (backTop) backTop.style.display = '';
  } else {
    // Biometric not enabled: normal layout, backspace stays in the keypad
    row4.innerHTML = backBtn + zeroBtn + confirmBtn;
    if (backTop) backTop.style.display = 'none';
  }
}

async function tryBiometricUnlock() {
  if (!biometricEnabled()) return;
  const credId = localStorage.getItem('fl_bio_cred_id');
  const vault  = JSON.parse(localStorage.getItem('fl_bio_vault') || 'null');
  if (!credId || !vault) return;

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ id: _bioUnb64(credId), type: 'public-key' }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (!assertion) return;

    const wrapKey = await crypto.subtle.importKey('raw', _bioUnb64(vault.key), 'AES-GCM', false, ['decrypt']);
    const ptBuf   = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(_bioUnb64(vault.iv)) }, wrapKey, _bioUnb64(vault.ct));
    const pin     = new TextDecoder().decode(ptBuf);

    if (await verifyPin(pin)) await unlockApp();
    else showToast('Biometric unlock failed — use your PIN', 'error');
  } catch (e) {
    // Cancelled or failed ceremony — user just falls back to typing the PIN
  }
}

// Sync the lock-screen button once on boot (after the load bar / DOM ready)
document.addEventListener('DOMContentLoaded', () => { setTimeout(_syncLockScreenBioButton, 400); });
