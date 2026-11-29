/**
 * Stockage durable des images générées : chaque image est un fichier binaire (Blob) dans le
 * magasin IndexedDB « blobs », identifié par une empreinte de son contenu (une même image vue dans
 * le chat et dans la galerie n'est stockée qu'une fois). Les conversations et la galerie enregistrées
 * ne gardent qu'une référence « dacs-img:<id> » ; au chargement, la référence redevient une image
 * affichable (data URL en mémoire, comme avant, pour que l'affichage, le téléchargement et les
 * exports PDF/Word fonctionnent sans changement).
 */
import { dataUrlToBlob } from '../providers/http';
import type { Conversation, GalleryImage } from '../providers/types';
import { idb } from './db';

export const IMG_REF = 'dacs-img:';
export const isImageRef = (s: unknown): s is string => typeof s === 'string' && s.startsWith(IMG_REF);
const isDataUrl = (s: unknown): s is string => typeof s === 'string' && s.startsWith('data:');

/** data URL → id (images déjà enregistrées ou relues), pour ne jamais recalculer ni réécrire. */
const urlToId = new Map<string, string>();
/** Ids présents dans le magasin « blobs ». */
const known = new Set<string>();
let knownLoaded: Promise<void> | null = null;

function ensureKnown() {
  if (!knownLoaded)
    knownLoaded = idb
      .keys('blobs')
      .then((keys) => keys.forEach((k) => known.add(String(k))))
      .catch(() => {
        knownLoaded = null;
      });
  return knownLoaded || Promise.resolve();
}

/** Empreinte rapide du contenu (fonctionne aussi hors contexte sécurisé, ex. accès par IP en http). */
function fingerprint(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${s.length.toString(36)}-${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}`;
}

/** Id qu'aurait cette image, sans la garder en mémoire (calcul seul). */
export const fingerprintOf = (dataUrl: string) => urlToId.get(dataUrl) || fingerprint(dataUrl);

/** Oublie la correspondance data URL → id (libère la mémoire quand seule la référence est gardée). */
export function forgetDataUrl(dataUrl: string) {
  urlToId.delete(dataUrl);
}

/** Le fichier d'image existe-t-il dans le stockage ? */
export async function hasStoredImage(id: string): Promise<boolean> {
  await ensureKnown();
  return known.has(id);
}

/** Marque un fichier comme enregistré (après une écriture groupée). */
export function markStored(id: string) {
  known.add(id);
}

/** Id stable d'une image (data URL). */
export function imageIdOf(dataUrl: string): string {
  let id = urlToId.get(dataUrl);
  if (!id) {
    id = fingerprint(dataUrl);
    urlToId.set(dataUrl, id);
  }
  return id;
}

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

/** Enregistre l'image (si ce n'est pas déjà fait) et renvoie sa référence. Lève une erreur si le stockage refuse. */
export async function storeImage(dataUrl: string): Promise<string> {
  if (!isDataUrl(dataUrl)) return dataUrl;
  const id = imageIdOf(dataUrl);
  await ensureKnown();
  if (!known.has(id)) {
    await idb.set('blobs', id, dataUrlToBlob(dataUrl));
    known.add(id);
  }
  return IMG_REF + id;
}

/** Relit une image depuis sa référence (data URL), ou null si le fichier n'existe plus. */
export async function loadImage(ref: string): Promise<string | null> {
  if (!isImageRef(ref)) return ref;
  const id = ref.slice(IMG_REF.length);
  try {
    const blob = await idb.get<Blob>('blobs', id);
    if (!blob) return null;
    const url = await blobToDataUrl(blob);
    urlToId.set(url, id);
    known.add(id);
    return url;
  } catch {
    return null;
  }
}

/** Erreur d'écriture (stockage plein…) : signalée par l'appelant, l'image reste en ligne (aucune perte). */
export type StorageErrorHandler = (e: unknown) => void;

/** Conversation à enregistrer : images remplacées par leurs références (fichiers stockés à part). */
export async function dehydrateConversation(c: Conversation, onError: StorageErrorHandler): Promise<Conversation> {
  if (!c.messages.some((m) => m.images?.some(isDataUrl))) return c;
  const messages = await Promise.all(
    c.messages.map(async (m) => {
      if (!m.images?.some(isDataUrl)) return m;
      const images = await Promise.all(
        m.images.map(async (u) => {
          try {
            return await storeImage(u);
          } catch (e) {
            onError(e);
            return u; // garde l'image en ligne plutôt que de la perdre
          }
        }),
      );
      return { ...m, images };
    }),
  );
  return { ...c, messages };
}

/** Conversation relue : références remplacées par les images (les fichiers manquants restent en référence). */
export async function hydrateConversation(c: Conversation): Promise<Conversation> {
  if (!c.messages?.some((m) => m.images?.some(isImageRef))) return c;
  const messages = await Promise.all(
    c.messages.map(async (m) => (m.images?.some(isImageRef) ? { ...m, images: await Promise.all(m.images.map(async (u) => (await loadImage(u)) || u)) } : m)),
  );
  return { ...c, messages };
}

/** La conversation enregistrée contient-elle encore des images en ligne (ancien format) ? */
export const hasInlineImages = (c: Conversation) => c.messages?.some((m) => m.images?.some(isDataUrl));

/** Fiche de galerie à enregistrer (image stockée à part). */
export async function dehydrateGalleryImage(g: GalleryImage, onError: StorageErrorHandler): Promise<GalleryImage> {
  if (!isDataUrl(g.dataUrl)) return g;
  try {
    return { ...g, dataUrl: await storeImage(g.dataUrl) };
  } catch (e) {
    onError(e);
    return g;
  }
}

export async function hydrateGalleryImage(g: GalleryImage): Promise<GalleryImage> {
  return isImageRef(g.dataUrl) ? { ...g, dataUrl: (await loadImage(g.dataUrl)) || g.dataUrl } : g;
}

/**
 * Supprime les fichiers que plus aucune conversation ni image de la galerie n'utilise.
 * `inUse` = toutes les images encore présentes (data URL ou références non relues).
 */
export async function collectGarbage(inUse: Iterable<string>): Promise<number> {
  await ensureKnown();
  const keep = new Set<string>();
  for (const u of inUse) {
    if (isImageRef(u)) keep.add(u.slice(IMG_REF.length));
    else if (isDataUrl(u)) keep.add(fingerprintOf(u));
  }
  let removed = 0;
  for (const k of await idb.keys('blobs')) {
    const id = String(k);
    if (keep.has(id)) continue;
    await idb.del('blobs', id);
    known.delete(id);
    removed++;
  }
  if (removed) for (const [u, id] of urlToId) if (!keep.has(id)) urlToId.delete(u);
  // Miniatures dont l'image n'existe plus
  try {
    for (const k of await idb.keys('thumbs')) if (!keep.has(String(k))) await idb.del('thumbs', String(k));
  } catch {
    /* miniatures : sans gravité */
  }
  return removed;
}

/** Nombre d'images stockées (pour l'affichage dans Réglages → Données). */
export async function storedImageCount(): Promise<number> {
  try {
    return (await idb.keys('blobs')).length;
  } catch {
    return 0;
  }
}

/** Vide le magasin des images (effacement total). */
export async function clearImageStore() {
  await idb.clear('blobs');
  await idb.clear('thumbs').catch(() => {});
  known.clear();
  urlToId.clear();
}
