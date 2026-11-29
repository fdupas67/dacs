/**
 * Indicateur de stockage : utilisation et quota du navigateur (navigator.storage.estimate),
 * détail images / vidéos (tailles des fichiers), stockage persistant (navigator.storage.persist),
 * seuils d'alerte 70 % (info), 85 % (avertissement), 95 % (blocage à confirmer avant tout ajout).
 *
 * Mode test : localStorage « dacs:storage-test » = pourcentage simulé (ex. 96), ou l'adresse
 * …?storage-test=96 (0 ou vide pour revenir aux vraies valeurs). Ne lit jamais « dacs:settings ».
 */
import { create } from 'zustand';
import { idb } from './db';
import { IMG_REF, isImageRef } from './imageStore';

export type StorageLevel = 'ok' | 'info' | 'warning' | 'critical' | 'unknown';

export interface StorageInfo {
  /** Estimation disponible ? */
  available: boolean;
  usage: number;
  quota: number;
  /** Pourcentage utilisé (simulé en mode test). */
  pct: number;
  simulated: boolean;
  imagesBytes: number;
  videosBytes: number;
  /** Stockage persistant accordé ? null = inconnu. */
  persisted: boolean | null;
  updatedAt: number;
}

export const TEST_KEY = 'dacs:storage-test';

/** Niveau d'alerte pour un pourcentage. */
export function levelOf(pct: number, available = true): StorageLevel {
  if (!available) return 'unknown';
  if (pct >= 95) return 'critical';
  if (pct >= 85) return 'warning';
  if (pct >= 70) return 'info';
  return 'ok';
}

interface MeterState extends StorageInfo {
  /** Demande de confirmation en cours (stockage presque plein). */
  guard: { action: string; resolve: (ok: boolean) => void } | null;
}

export const useStorageMeter = create<MeterState>(() => ({
  available: false,
  usage: 0,
  quota: 0,
  pct: 0,
  simulated: false,
  imagesBytes: 0,
  videosBytes: 0,
  persisted: null,
  updatedAt: 0,
  guard: null,
}));

/** Source des données de la galerie (branchée par le store, évite une dépendance circulaire). */
let source: () => { imageRefs: string[]; videoBytes: number } = () => ({ imageRefs: [], videoBytes: 0 });
export function setStorageSource(fn: typeof source) {
  source = fn;
}

function forcedPct(): number | null {
  try {
    const q = new URLSearchParams(location.search).get('storage-test');
    if (q !== null) q && Number(q) > 0 ? localStorage.setItem(TEST_KEY, q) : localStorage.removeItem(TEST_KEY);
    const v = Number(localStorage.getItem(TEST_KEY));
    return v > 0 && v <= 100 ? v : null;
  } catch {
    return null;
  }
}

let persistAsked = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;

async function measure() {
  let usage = 0;
  let quota = 0;
  let available = false;
  try {
    const e = await navigator.storage?.estimate?.();
    if (e && e.quota) {
      usage = e.usage || 0;
      quota = e.quota;
      available = true;
    }
  } catch {
    /* indisponible : affiché comme tel */
  }
  let persisted: boolean | null = null;
  try {
    if (navigator.storage?.persisted) persisted = await navigator.storage.persisted();
    if (persisted === false && !persistAsked && navigator.storage?.persist) {
      persistAsked = true;
      persisted = await navigator.storage.persist();
    }
  } catch {
    persisted = null;
  }
  // Détail : taille des fichiers des images de la galerie (lus comme « fichiers », sans charger leur contenu)
  const { imageRefs, videoBytes } = source();
  let imagesBytes = 0;
  try {
    const wanted = new Set(imageRefs.filter(isImageRef).map((r) => r.slice(IMG_REF.length)));
    if (wanted.size) {
      const keys = await idb.keys('blobs');
      const blobs = await idb.all<Blob>('blobs');
      keys.forEach((k, i) => wanted.has(String(k)) && (imagesBytes += blobs[i]?.size || 0));
    }
    for (const r of imageRefs) if (r.startsWith('data:')) imagesBytes += Math.round(r.length * 0.75);
  } catch {
    /* détail indisponible */
  }
  const forced = forcedPct();
  const pct = forced ?? (available ? (100 * usage) / quota : 0);
  useStorageMeter.setState({ available: available || forced !== null, usage, quota, pct, simulated: forced !== null, imagesBytes, videosBytes: videoBytes, persisted, updatedAt: Date.now() });
}

/** Met à jour l'indicateur (après un ajout, une suppression, un import) ; regroupe les appels rapprochés. */
export function refreshStorage(delay = 600): Promise<void> {
  clearTimeout(timer);
  return new Promise((resolve) => {
    timer = setTimeout(async () => {
      if (!running) running = measure().finally(() => (running = null));
      await running;
      resolve();
    }, delay);
  });
}

/**
 * Avant une nouvelle génération ou un ajout : si le stockage dépasse 95 %, demande une confirmation
 * (avec raccourcis vers l'export et la suppression). Renvoie true si l'on peut continuer.
 */
export async function guardStorage(action: string): Promise<boolean> {
  if (!useStorageMeter.getState().updatedAt) await refreshStorage(0);
  const st = useStorageMeter.getState();
  if (levelOf(st.pct, st.available) !== 'critical') return true;
  return new Promise((resolve) => useStorageMeter.setState({ guard: { action, resolve: (ok) => (useStorageMeter.setState({ guard: null }), resolve(ok)) } }));
}
