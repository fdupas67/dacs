/**
 * Galerie de projet — opérations (état en mémoire + IndexedDB) : dossiers, déplacements, ordre,
 * noms, tags, suppressions et vidéos rattachées. Les métadonnées d'origine des images
 * (prompt, modèle, dimensions, seed, réglages, référence, date) ne sont jamais modifiées ici.
 */
import type { GalleryFolder, GalleryImage, GallerySort, GalleryVideo } from '../providers/types';
import { saveGalleryImage, scheduleImageCleanup, useStore } from '../store/store';
import { idb, type BatchOp } from './db';
import { ALL, MAX_FOLDER_DEPTH, UNFILED, canCreateIn, canMoveFolder, childrenOf, cleanTag, descendantsOf, endOrder, reorder, type FolderView } from './galleryModel';
import { refreshStorage } from './storageMeter';
import { uid } from './util';

const st = () => useStore.getState();
const newId = (p: string) => `${p}-${uid()}${Math.random().toString(36).slice(2, 5)}`;

/** Enregistre des fiches (une seule transaction ; une image encore en ligne passe par saveGalleryImage). */
async function writeImages(list: GalleryImage[]) {
  const inline = list.filter((g) => g.dataUrl.startsWith('data:'));
  const refs = list.filter((g) => !g.dataUrl.startsWith('data:'));
  for (let i = 0; i < refs.length; i += 300) await idb.batch(refs.slice(i, i + 300).map((g) => ({ store: 'gallery' as const, key: g.id, value: g })));
  for (const g of inline) await saveGalleryImage(g);
}

/** Applique un changement à des images (en mémoire puis sur le disque). */
async function patchImages(ids: Iterable<string>, fn: (g: GalleryImage) => GalleryImage) {
  const set = new Set(ids);
  const changed: GalleryImage[] = [];
  useStore.setState((s) => ({
    gallery: s.gallery.map((g) => {
      if (!set.has(g.id)) return g;
      const n = fn(g);
      changed.push(n);
      return n;
    }),
  }));
  try {
    await writeImages(changed);
  } catch (e) {
    st().toast('Enregistrement impossible : ' + (e as Error).message, 'error');
  }
  return changed;
}

async function writeFolders(list: GalleryFolder[]) {
  await idb.batch(list.map((f) => ({ store: 'folders' as const, key: f.id, value: f })));
}

// ---------------------------------------------------------------- dossiers

export async function createFolder(name: string, parentId: string | null): Promise<GalleryFolder | null> {
  const folders = st().folders;
  if (!canCreateIn(folders, parentId)) {
    st().toast(`Pas plus de ${MAX_FOLDER_DEPTH} niveaux de dossiers.`, 'error');
    return null;
  }
  const siblings = childrenOf(folders, parentId);
  const f: GalleryFolder = { id: newId('fld'), name: name.trim().slice(0, 80) || 'Nouveau dossier', parentId, order: siblings.length ? Math.max(...siblings.map((x) => x.order)) + 1 : 0, createdAt: Date.now() };
  useStore.setState((s) => ({ folders: [...s.folders, f] }));
  await writeFolders([f]);
  return f;
}

export async function renameFolder(id: string, name: string) {
  const f = st().folders.find((x) => x.id === id);
  if (!f || !name.trim()) return;
  const n = { ...f, name: name.trim().slice(0, 80) };
  useStore.setState((s) => ({ folders: s.folders.map((x) => (x.id === id ? n : x)) }));
  await writeFolders([n]);
}

/** Déplace un dossier dans `parentId`, juste avant `beforeId` (ou à la fin). */
export async function moveFolder(id: string, parentId: string | null, beforeId: string | null = null): Promise<boolean> {
  const folders = st().folders;
  if (!canMoveFolder(folders, id, parentId)) {
    st().toast(`Déplacement impossible : un dossier ne peut pas aller dans lui-même, et l'arbre est limité à ${MAX_FOLDER_DEPTH} niveaux.`, 'error');
    return false;
  }
  const siblings = childrenOf(folders, parentId).map((f) => f.id);
  const order = reorder(siblings, [id], beforeId);
  const changed: GalleryFolder[] = [];
  const next = folders.map((f) => {
    if (f.id === id || order.has(f.id)) {
      const n = { ...f, parentId: f.id === id ? parentId : f.parentId, order: order.get(f.id) ?? f.order };
      changed.push(n);
      return n;
    }
    return f;
  });
  useStore.setState({ folders: next });
  await writeFolders(changed);
  return true;
}

/** Tri mémorisé d'une vue (un dossier, « toutes » ou « non classées »). */
export function sortOf(view: FolderView): GallerySort {
  if (view !== ALL && view !== UNFILED) return st().folders.find((f) => f.id === view)?.sort || 'manual';
  try {
    const m = JSON.parse(localStorage.getItem('dacs:gallery-sort') || '{}');
    return m[view] || (view === ALL ? 'date' : 'manual');
  } catch {
    return view === ALL ? 'date' : 'manual';
  }
}
export async function setSortOf(view: FolderView, sort: GallerySort) {
  if (view !== ALL && view !== UNFILED) {
    const f = st().folders.find((x) => x.id === view);
    if (!f) return;
    const n = { ...f, sort };
    useStore.setState((s) => ({ folders: s.folders.map((x) => (x.id === f.id ? n : x)) }));
    await writeFolders([n]);
    return;
  }
  try {
    const m = JSON.parse(localStorage.getItem('dacs:gallery-sort') || '{}');
    m[view] = sort;
    localStorage.setItem('dacs:gallery-sort', JSON.stringify(m));
  } catch {
    /* préférence d'affichage seulement */
  }
  useStore.setState({}); // rafraîchit l'affichage
}

/** Ce que contient un dossier (avec ses sous-dossiers), pour la confirmation de suppression. */
export function folderContents(id: string) {
  const { folders, gallery } = st();
  const sub = descendantsOf(folders, id);
  const all = new Set([id, ...sub]);
  const images = gallery.filter((g) => g.folderId && all.has(g.folderId));
  return { subfolders: sub.size, images: images.length, videos: images.reduce((n, g) => n + (g.videoIds?.length || 0), 0) };
}

/**
 * Supprime un dossier. « move » (par défaut) : ses images et sous-dossiers remontent dans le
 * dossier parent. « all » : le dossier, ses sous-dossiers, leurs images et leurs vidéos sont supprimés.
 * La confirmation est demandée par l'interface avant l'appel.
 */
export async function deleteFolder(id: string, mode: 'move' | 'all') {
  const { folders, gallery } = st();
  const f = folders.find((x) => x.id === id);
  if (!f) return;
  const parent = f.parentId ?? null;
  if (mode === 'move') {
    const kids = childrenOf(folders, id);
    const base = childrenOf(folders, parent).length;
    const movedFolders = kids.map((k, i) => ({ ...k, parentId: parent, order: base + i }));
    let next = endOrder(gallery, parent);
    const inside = gallery.filter((g) => g.folderId === id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const newOrder = new Map(inside.map((g) => [g.id, next++]));
    useStore.setState((s) => ({ folders: s.folders.filter((x) => x.id !== id).map((x) => movedFolders.find((m) => m.id === x.id) || x) }));
    await idb.batch([{ store: 'folders', key: id, del: true }, ...movedFolders.map((m) => ({ store: 'folders' as const, key: m.id, value: m }))]);
    await patchImages(newOrder.keys(), (g) => ({ ...g, folderId: parent, order: newOrder.get(g.id)! }));
  } else {
    const all = new Set([id, ...descendantsOf(folders, id)]);
    const imgs = gallery.filter((g) => g.folderId && all.has(g.folderId)).map((g) => g.id);
    await deleteImages(imgs, true);
    useStore.setState((s) => ({ folders: s.folders.filter((x) => !all.has(x.id)) }));
    await idb.batch([...all].map((k) => ({ store: 'folders' as const, key: k, del: true })));
  }
  if (st().galleryView === id || !st().folders.some((x) => x.id === st().galleryView)) {
    if (st().galleryView !== ALL && st().galleryView !== UNFILED) useStore.setState({ galleryView: parent || ALL });
  }
}

// ---------------------------------------------------------------- images

/** Déplace des images (dans l'ordre donné) à la fin d'un dossier ; leurs vidéos les suivent. */
export async function moveImages(ids: string[], folderId: string | null) {
  const { gallery } = st();
  let next = endOrder(gallery.filter((g) => !ids.includes(g.id)), folderId);
  const order = new Map(ids.filter((id) => gallery.find((g) => g.id === id && (g.folderId || null) !== folderId)).map((id) => [id, next++]));
  if (!order.size) return 0;
  await patchImages(order.keys(), (g) => ({ ...g, folderId, order: order.get(g.id)! }));
  return order.size;
}

/** Réordonne un dossier (ordre storyboard) : `moving` placées avant `beforeId` (null = à la fin). */
export async function reorderImages(orderedIds: string[], moving: string[], beforeId: string | null) {
  const order = reorder(orderedIds, moving, beforeId);
  const { gallery } = st();
  const changed = [...order].filter(([id, o]) => gallery.find((g) => g.id === id)?.order !== o).map(([id]) => id);
  if (changed.length) await patchImages(changed, (g) => ({ ...g, order: order.get(g.id)! }));
}

export const renameImage = (id: string, name: string) => patchImages([id], (g) => ({ ...g, name: name.trim().slice(0, 120) || undefined }));

export function addTags(ids: string[], tags: string[]) {
  const clean = [...new Set(tags.map(cleanTag).filter(Boolean))];
  if (!clean.length) return Promise.resolve([]);
  return patchImages(ids, (g) => ({ ...g, tags: [...new Set([...(g.tags || []), ...clean])] }));
}
export const removeTag = (ids: string[], tag: string) => patchImages(ids, (g) => ({ ...g, tags: (g.tags || []).filter((t) => t !== tag) }));

/**
 * Supprime des images. `withVideos` : leurs vidéos aussi ; sinon elles restent (visibles dans la vue
 * Vidéos de « Toutes les images », marquées « image supprimée »).
 */
export async function deleteImages(ids: string[], withVideos: boolean) {
  const set = new Set(ids);
  const videoIds = withVideos ? st().videos.filter((v) => set.has(v.imageId)).map((v) => v.id) : [];
  const vset = new Set(videoIds);
  useStore.setState((s) => ({ gallery: s.gallery.filter((g) => !set.has(g.id)), videos: s.videos.filter((v) => !vset.has(v.id)) }));
  const ops: BatchOp[] = [...ids.map((k) => ({ store: 'gallery' as const, key: k, del: true as const })), ...videoIds.map((k) => ({ store: 'videos' as const, key: k, del: true as const }))];
  for (let i = 0; i < ops.length; i += 300) await idb.batch(ops.slice(i, i + 300)).catch((e) => st().toast('Suppression incomplète : ' + (e as Error).message, 'error'));
  scheduleImageCleanup(500);
  refreshStorage();
}

// ---------------------------------------------------------------- vidéos

/** Durée et dimensions d'une vidéo (lues par le navigateur ; 0 si illisible). */
export function probeVideo(blob: Blob): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') return resolve({ duration: 0, width: 0, height: 0 });
    const v = document.createElement('video');
    const url = URL.createObjectURL(blob);
    const done = (r: { duration: number; width: number; height: number }) => {
      URL.revokeObjectURL(url);
      resolve(r);
    };
    const timer = setTimeout(() => done({ duration: 0, width: 0, height: 0 }), 8000);
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => {
      clearTimeout(timer);
      done({ duration: Number.isFinite(v.duration) ? Math.round(v.duration * 100) / 100 : 0, width: v.videoWidth || 0, height: v.videoHeight || 0 });
    };
    v.onerror = () => {
      clearTimeout(timer);
      done({ duration: 0, width: 0, height: 0 });
    };
    v.src = url;
  });
}

export type VideoMetadata = Partial<Omit<GalleryVideo, 'id' | 'imageId' | 'blob'>>;

/**
 * Rattache une vidéo à son image source et l'enregistre (IndexedDB, magasin « videos »).
 * Fonction prévue pour les futurs modèles vidéo : attachVideoToImage(imageId, blob, { model, prompt, settings, seed… }).
 * Durée et dimensions sont lues dans le fichier si elles ne sont pas fournies. Renvoie la vidéo enregistrée.
 */
export async function attachVideoToImage(imageId: string, blob: Blob, metadata: VideoMetadata = {}): Promise<GalleryVideo> {
  const img = st().gallery.find((g) => g.id === imageId);
  if (!img) throw new Error('Image introuvable : la vidéo doit être rattachée à une image de la galerie.');
  const probed = metadata.duration && metadata.width && metadata.height ? null : await probeVideo(blob);
  const video: GalleryVideo = {
    id: newId('vid'),
    imageId,
    mimeType: metadata.mimeType || blob.type || 'video/mp4',
    name: metadata.name || '',
    model: metadata.model || '',
    prompt: metadata.prompt ?? '',
    settings: metadata.settings || {},
    duration: metadata.duration || probed?.duration || 0,
    width: metadata.width || probed?.width || 0,
    height: metadata.height || probed?.height || 0,
    seed: metadata.seed ?? null,
    createdAt: metadata.createdAt || Date.now(),
    size: blob.size,
  };
  const nextImg: GalleryImage = { ...img, videoIds: [...(img.videoIds || []), video.id] };
  // Une seule transaction : la vidéo et sa fiche d'image sont enregistrées ensemble, ou pas du tout
  await idb.batch([
    { store: 'videos', key: video.id, value: { ...video, blob } },
    ...(nextImg.dataUrl.startsWith('data:') ? [] : [{ store: 'gallery' as const, key: img.id, value: nextImg }]),
  ]);
  useStore.setState((s) => ({ videos: [...s.videos, video], gallery: s.gallery.map((g) => (g.id === imageId ? nextImg : g)) }));
  if (nextImg.dataUrl.startsWith('data:')) await saveGalleryImage(nextImg);
  refreshStorage();
  return video;
}

export async function videoBlob(id: string): Promise<Blob | null> {
  const v = await idb.get<GalleryVideo>('videos', id).catch(() => undefined);
  return v?.blob || null;
}

export async function deleteVideo(id: string) {
  const v = st().videos.find((x) => x.id === id);
  useStore.setState((s) => ({ videos: s.videos.filter((x) => x.id !== id) }));
  await idb.del('videos', id);
  if (v) await patchImages([v.imageId], (g) => ({ ...g, videoIds: (g.videoIds || []).filter((x) => x !== id) }));
  refreshStorage();
}

export async function renameVideo(id: string, name: string) {
  const rec = await idb.get<GalleryVideo>('videos', id);
  if (!rec) return;
  const n = { ...rec, name: name.trim().slice(0, 120) };
  await idb.set('videos', id, n);
  useStore.setState((s) => ({ videos: s.videos.map((x) => (x.id === id ? { ...x, name: n.name } : x)) }));
}

/** Relit la galerie depuis IndexedDB (après un import). */
export async function reloadGallery() {
  const gallery = (await idb.all<GalleryImage>('gallery')).filter((g) => g && g.id).sort((a, b) => b.createdAt - a.createdAt);
  const folders = (await idb.all<GalleryFolder>('folders')).filter((f) => f && f.id);
  const videos = (await idb.all<GalleryVideo>('videos')).filter((v) => v && v.id).map(({ blob, ...v }) => ({ ...v, size: v.size ?? blob?.size ?? 0 }));
  useStore.setState({ gallery, folders, videos });
  refreshStorage();
}
