/**
 * Miniatures de la galerie : petites images (≈ 384 px, WebP) créées une fois puis gardées dans le
 * magasin IndexedDB « thumbs ». La grille n'affiche que ces miniatures (adresses blob: légères) :
 * aucune image complète n'est gardée en mémoire pour l'affichage. L'image complète est relue
 * seulement pour une action (zoom, référence, chat, téléchargement, export).
 */
import { dataUrlToBlob } from '../providers/http';
import { idb } from './db';
import { IMG_REF, isImageRef, loadImage } from './imageStore';

const THUMB_W = 384;
const urls = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

const idOf = (ref: string) => (isImageRef(ref) ? ref.slice(IMG_REF.length) : null);

/** Réduit une image ; renvoie null si inutile (déjà petite) ou impossible (SVG…). */
async function shrink(blob: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== 'function' || blob.type === 'image/svg+xml') return null;
  const bmp = await createImageBitmap(blob);
  try {
    if (bmp.width <= THUMB_W * 1.25) return null;
    const w = THUMB_W;
    const h = Math.max(1, Math.round((bmp.height * w) / bmp.width));
    if (typeof OffscreenCanvas !== 'undefined') {
      const c = new OffscreenCanvas(w, h);
      c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
      return await c.convertToBlob({ type: 'image/webp', quality: 0.8 });
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
    return await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.8));
  } finally {
    bmp.close?.();
  }
}

/** Adresse de la miniature d'une image (référence « dacs-img: » ou data URL), ou null si le fichier manque. */
export function thumbUrl(ref: string): Promise<string | null> {
  if (!ref) return Promise.resolve(null);
  const id = idOf(ref);
  if (!id) return Promise.resolve(ref.startsWith('data:') ? ref : null);
  const done = urls.get(id);
  if (done) return Promise.resolve(done);
  if (!pending.has(id))
    pending.set(
      id,
      (async () => {
        try {
          let thumb = await idb.get<Blob>('thumbs', id).catch(() => undefined);
          if (!thumb) {
            const full = await idb.get<Blob>('blobs', id);
            if (!full) return null;
            const small = await shrink(full).catch(() => null);
            thumb = small || full;
            if (small) idb.set('thumbs', id, small).catch(() => {});
          }
          const u = URL.createObjectURL(thumb);
          urls.set(id, u);
          return u;
        } catch {
          return null;
        } finally {
          pending.delete(id);
        }
      })(),
    );
  return pending.get(id)!;
}

/** Image complète en data URL (pour les actions qui l'attendent sous cette forme). */
export async function fullDataUrl(ref: string): Promise<string | null> {
  if (!ref) return null;
  if (ref.startsWith('data:')) return ref;
  return loadImage(ref);
}

/** Image complète en adresse blob: (zoom) — à libérer avec URL.revokeObjectURL. */
export async function fullObjectUrl(ref: string): Promise<string | null> {
  if (ref.startsWith('data:')) return URL.createObjectURL(dataUrlToBlob(ref));
  const id = idOf(ref);
  if (!id) return null;
  const b = await idb.get<Blob>('blobs', id).catch(() => undefined);
  return b ? URL.createObjectURL(b) : null;
}

/** Fichier de l'image (export). */
export async function imageBlob(ref: string): Promise<Blob | null> {
  if (ref.startsWith('data:')) return dataUrlToBlob(ref);
  const id = idOf(ref);
  return id ? (await idb.get<Blob>('blobs', id).catch(() => undefined)) || null : null;
}
