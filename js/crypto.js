// js/crypto.js — AES-256-GCM encryption, PIN management, phrase-keyed backup
'use strict';

const CR = {
  async deriveKey(pin, saltB64) {
    const enc  = new TextEncoder();
    const salt = saltB64
      ? Uint8Array.from(atob(saltB64), c => c.charCodeAt(0))
      : crypto.getRandomValues(new Uint8Array(16));
    const km = await crypto.subtle.importKey(
      'raw', enc.encode(pin.padEnd(16,'0')), 'PBKDF2', false, ['deriveKey']
    );
    const key = await crypto.subtle.deriveKey(
      { name:'PBKDF2', salt, iterations:150000, hash:'SHA-256' },
      km, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']
    );
    return { key, saltB64: btoa(String.fromCharCode(...salt)) };
  },

  async encrypt(plaintext, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
      { name:'AES-GCM', iv }, key, new TextEncoder().encode(plaintext)
    );
    return {
      iv: btoa(String.fromCharCode(...iv)),
      ct: btoa(String.fromCharCode(...new Uint8Array(ct))),
    };
  },

  async decrypt(ivB64, ctB64, key) {
    const iv = Uint8Array.from(atob(ivB64), c => c.charCodeAt(0));
    const ct = Uint8Array.from(atob(ctB64), c => c.charCodeAt(0));
    const pt = await crypto.subtle.decrypt({ name:'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(pt);
  },
};

// ── Derive key from security phrase ──────────────────
// Used for: recovery, encrypted backup (phrase-keyed NOT pin-keyed)
// This means encrypted backups survive PIN resets as long as phrase is known
async function derivePhraseKey(phrase) {
  const enc = new TextEncoder();
  const raw = await crypto.subtle.importKey(
    'raw', enc.encode(phrase.padEnd(16,'_')), 'PBKDF2', false, ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name:'PBKDF2', salt:enc.encode('fl_phrase_salt_v3'), iterations:100000, hash:'SHA-256' },
    raw, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']
  );
}

// ── Generate a cryptographically random security phrase ──
// Format: XXXXXX-XXXXXX-XXXXXX-XXXXXX (24 alphanumeric chars + 3 dashes)
function generateSecurityPhrase() {
  const chars   = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I/O/1/0 to avoid confusion
  const bytes   = crypto.getRandomValues(new Uint8Array(24));
  let phrase    = '';
  for (let i = 0; i < 24; i++) {
    if (i > 0 && i % 6 === 0) phrase += '-';
    phrase += chars[bytes[i] % chars.length];
  }
  return phrase; // e.g. ABCD3F-GH4JKL-MN5PQR-ST6UVW
}

// ── PIN helpers ───────────────────────────────────────
function hasPinSet() { return !!localStorage.getItem('fl_pin_salt') || localStorage.getItem('fl_nopin') === '1'; }

async function verifyPin(pin) {
  const meta = JSON.parse(localStorage.getItem('fl_pin_salt') || 'null');
  if (!meta) return false;
  try {
    const { key } = await CR.deriveKey(pin, meta.salt);
    const p = await CR.decrypt(meta.checkIv, meta.checkCt, key);
    if (p !== 'finledger_ok') return false;
    STATE.cryptoKey = key;
    // Run IDB migration on first successful unlock
    await migrateFromLocalStorage();
    return true;
  } catch { return false; }
}

async function setupPin(pin, phrase) {
  const { key, saltB64 } = await CR.deriveKey(pin, null);
  const { iv, ct }       = await CR.encrypt('finledger_ok', key);
  const meta = { salt: saltB64, checkIv: iv, checkCt: ct, pinLength: pin.length };
  if (phrase) {
    const pk  = await derivePhraseKey(phrase);
    const enc = await CR.encrypt(pin, pk);
    meta.phraseIv  = enc.iv;
    meta.phraseCt  = enc.ct;
    meta.hasPhrase = true;
    // Also store encrypted backup key derived from phrase
    // so encrypted backups can always be decrypted with phrase regardless of PIN
    const backupKey = await derivePhraseKey(phrase + '_backup_v1');
    meta.backupKeyReady = true;
    // Store phrase hash for backup key derivation (phrase itself not stored)
    const phHash = await CR.encrypt('backup_ok', backupKey);
    meta.bkCheckIv = phHash.iv;
    meta.bkCheckCt = phHash.ct;
  }
  localStorage.setItem('fl_pin_salt', JSON.stringify(meta));
  STATE.cryptoKey = key;
}
