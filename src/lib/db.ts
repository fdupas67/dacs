/**
 * Mini-wrapper IndexedDB (clé → valeur) pour les conversations et la galerie d'images,
 * trop volumineuses pour localStorage.
 */
// Nom historique conservé volontairement : le changer ferait perdre les conversations déjà enregistrées.
const DB_NAME = 'studio-ia';
// Version 2 : ajout de la bibliothèque d'images de référence (les données existantes sont conservées)
// Version 3 : magasin « blobs » — les images générées y sont gardées comme fichiers binaires (Blob)
// Version 4 : galerie de projet — dossiers, vidéos rattachées aux images, miniatures (rien n'est effacé)
const VERSION = 4;
export const STORES = ['conversations', 'gallery', 'refimages', 'blobs', 'folders', 'videos', 'thumbs'] as const;
export type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      // Mise à niveau : on AJOUTE seulement les magasins manquants, les données existantes restent intactes
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      req.onsuccess = () => {
        const db = req.result;
        // Un autre onglet passe à une version plus récente : on libère la base pour ne pas le bloquer
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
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

/** Une écriture d'un lot : mettre (put) ou supprimer (del) une clé d'un magasin. */
export type BatchOp = { store: StoreName; key: string; value: unknown } | { store: StoreName; key: string; del: true };

/**
 * Écrit un lot dans UNE transaction sur plusieurs magasins : tout est enregistré, ou rien
 * (si une écriture échoue, par exemple stockage plein, le navigateur annule tout le lot).
 */
function batch(ops: BatchOp[]): Promise<void> {
  if (!ops.length) return Promise.resolve();
  const stores = [...new Set(ops.map((o) => o.store))];
  return open().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const t = db.transaction(stores, 'readwrite');
        for (const o of ops) {
          const s = t.objectStore(o.store);
          if ('del' in o) s.delete(o.key);
          else s.put(o.value, o.key);
        }
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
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
  batch,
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
