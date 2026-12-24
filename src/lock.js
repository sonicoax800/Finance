// App lock: Face ID / Touch ID / Windows Hello through the browser's passkey support,
// or a PIN. Settings live on this device only (localStorage), never in OneDrive.
// One lock per person on this device
let KEY = 'mfs-lock';
export function setLockUser(owner) {
  const k = 'mfs-lock:' + owner;
  try { const old = localStorage.getItem('mfs-lock'); if (old && !localStorage.getItem(k)) { localStorage.setItem(k, old); localStorage.removeItem('mfs-lock'); } } catch { /* */ }
  KEY = k;
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function lockSettings() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
export function saveLock(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
export function clearLock() { localStorage.removeItem(KEY); }
export const lockEnabled = () => { const s = lockSettings(); return !!(s.credId || s.pinHash); };

export async function biometricAvailable() {
  try { return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}

export async function enrolBiometric(name) {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name, id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'owner', displayName: name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
    },
  });
  const s = lockSettings(); s.credId = b64(cred.rawId); saveLock(s);
}

export async function verifyBiometric() {
  const s = lockSettings();
  if (!s.credId) return false;
  try {
    const r = await navigator.credentials.get({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: unb64(s.credId) }], userVerification: 'required', timeout: 60000,
    } });
    // The device only returns an assertion after Face ID / Touch ID / Windows Hello succeeds.
    return !!r && (new Uint8Array(r.response.authenticatorData)[32] & 0x04) !== 0;
  } catch { return false; }
}

async function hashPin(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, key, 256);
  return b64(bits);
}
export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const s = lockSettings(); s.pinSalt = b64(salt); s.pinHash = await hashPin(pin, salt); s.fails = 0; saveLock(s);
}
export async function checkPin(pin) {
  const s = lockSettings();
  if (!s.pinHash) return false;
  const ok = (await hashPin(pin, unb64(s.pinSalt))) === s.pinHash;
  s.fails = ok ? 0 : (s.fails || 0) + 1; saveLock(s);
  return ok;
}
