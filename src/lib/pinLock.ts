// Verrou PIN local de l'application (pas une authentification serveur, pas un 2FA).
// Volontairement stocké en dehors de `Settings` / du store Zustand, dans sa propre
// clé localStorage : ça garantit qu'il ne peut jamais se retrouver dans un export
// de configuration ou une sauvegarde complète (même erreur que la clé ElevenLabs,
// corrigée ailleurs — ici on l'évite par construction plutôt que par un filtre à
// chaque export).

const STORAGE_KEY = 'dacs:pinlock';

export interface PinLockState {
  enabled: boolean;
  hash: string; // SHA-256(salt + pin), en hexadécimal
  salt: string;
  autoLockMinutes: number; // 0 = verrouillage immédiat au passage en arrière-plan
}

const DEFAULT_STATE: PinLockState = {
  enabled: false,
  hash: '',
  salt: '',
  autoLockMinutes: 0,
};

export function getPinLock(): PinLockState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_STATE, ...parsed };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function save(state: PinLockState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(salt + pin);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function setPin(pin: string, autoLockMinutes: number): Promise<void> {
  const salt = crypto.randomUUID();
  const hash = await hashPin(pin, salt);
  save({ enabled: true, hash, salt, autoLockMinutes });
}

export async function checkPin(pin: string): Promise<boolean> {
  const state = getPinLock();
  if (!state.enabled || !state.hash || !state.salt) return false;
  const candidate = await hashPin(pin, state.salt);
  return candidate === state.hash;
}

export function disablePin(): void {
  save({ ...DEFAULT_STATE });
}

export function setAutoLockMinutes(minutes: number): void {
  const state = getPinLock();
  save({ ...state, autoLockMinutes: minutes });
}
