/**
 * Mini-wrapper IndexedDB (clé → valeur) pour les conversations et la galerie d'images,
 * trop volumineuses pour localStorage.
 */
// Nom historique conservé volontairement : le changer ferait perdre les conversations déjà enregistrées.
const DB_NAME = 'studio-ia';
// Version 2 : ajout de la bibliothèque d'images de référence (les données existantes sont conservées)
// Version 3 : magasin « blobs » — les images générées y sont gardées comme fichiers binaires (Blob)
const VERSION = 3;
export const STORES = ['conversations', 'gallery', 'refimages', 'blobs'] as const;
type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const r = fn(t.objectStore(store));
        t.oncomplete = () => resolve(r ? (r as IDBRequest<T>).result : (undefined as T));
        t.onerror = () => reject(t.error);
        // Écriture refusée (stockage plein…) : la transaction est annulée, on le signale
        t.onabort = () => reject(t.error || new DOMException('Transaction annulée', 'AbortError'));
      }),
  );
}

export const idb = {
  get: <T>(store: StoreName, key: string) => tx<T>(store, 'readonly', (s) => s.get(key)),
  set: (store: StoreName, key: string, value: unknown) => tx(store, 'readwrite', (s) => s.put(value, key)),
  del: (store: StoreName, key: string) => tx(store, 'readwrite', (s) => s.delete(key)),
  all: <T>(store: StoreName) => tx<T[]>(store, 'readonly', (s) => s.getAll()),
  keys: (store: StoreName) => tx<IDBValidKey[]>(store, 'readonly', (s) => s.getAllKeys()),
  clear: (store: StoreName) => tx(store, 'readwrite', (s) => s.clear()),
};

/** Estimation de l'espace utilisé par le navigateur pour ce site. */
export async function storageEstimate() {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usage: e.usage || 0, quota: e.quota || 0 } : null;
  } catch {
    return null;
  }
}
