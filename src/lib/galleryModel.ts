/**
 * Galerie de projet — règles pures (sans IndexedDB ni interface), testables à part :
 * migration des fiches, arbre des dossiers, recherche, tri, ordre storyboard, noms de fichiers.
 */
import type { GalleryFolder, GalleryImage, GallerySort, GalleryVideo } from '../providers/types';

/** Profondeur maximale de l'arbre (« Histoire » > « Images » > « Scène 1 »… : 6 niveaux). */
export const MAX_FOLDER_DEPTH = 6;

/** Vue courante : un dossier, « toutes les images » ou « non classées » (racine). */
export type FolderView = string | 'all' | 'unfiled';
export const ALL = 'all';
export const UNFILED = 'unfiled';

/**
 * Migration non destructive (idempotente) : ajoute les champs manquants sans toucher aux autres.
 * Les images sans ordre reçoivent un ordre selon la date (la plus récente d'abord, comme l'affichage d'avant).
 * Renvoie les fiches (nouveaux objets seulement pour celles qui changent) et les ids modifiés.
 */
export function migrateGalleryRecords(records: GalleryImage[]): { records: GalleryImage[]; changed: Set<string> } {
  const changed = new Set<string>();
  const out = records.map((g) => {
    if (!g || typeof g !== 'object') return g;
    const patch: Partial<GalleryImage> = {};
    if (g.folderId === undefined) patch.folderId = null;
    if (!Array.isArray(g.tags)) patch.tags = [];
    if (!Array.isArray(g.videoIds)) patch.videoIds = [];
    if (!Object.keys(patch).length) return g;
    changed.add(g.id);
    return { ...g, ...patch };
  });
  // Ordre : par dossier, à la suite des ordres déjà attribués
  const byFolder = new Map<string, GalleryImage[]>();
  for (const g of out) if (g && typeof g.order !== 'number') (byFolder.get(String(g.folderId ?? '')) || byFolder.set(String(g.folderId ?? ''), []).get(String(g.folderId ?? ''))!).push(g);
  for (const [fid, list] of byFolder) {
    const taken = out.filter((g) => g && String(g.folderId ?? '') === fid && typeof g.order === 'number').map((g) => g.order as number);
    let next = taken.length ? Math.max(...taken) + 1 : 0;
    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
    for (const g of list) {
      const i = out.indexOf(g);
      out[i] = { ...g, order: next++ };
      changed.add(g.id);
    }
  }
  return { records: out, changed };
}

/**
 * Vidéos autonomes (v0.10), migration non destructive et idempotente : une vidéo sans dossier
 * prend celui de son image d'origine (sinon la racine), des tags vides et un ordre à la fin de ce
 * dossier (après les images et vidéos déjà ordonnées), dans l'ordre de création. Rien n'est supprimé.
 */
export function migrateVideoRecords(videos: GalleryVideo[], gallery: GalleryImage[]): { records: GalleryVideo[]; changed: Set<string> } {
  const changed = new Set<string>();
  const imgFolder = new Map(gallery.map((g) => [g.id, g.folderId ?? null]));
  const out = videos.map((v) => {
    if (!v || typeof v !== 'object') return v;
    const patch: Partial<GalleryVideo> = {};
    if (v.folderId === undefined) patch.folderId = (v.imageId && imgFolder.get(v.imageId)) ?? null;
    if (!Array.isArray(v.tags)) patch.tags = [];
    if (!Object.keys(patch).length) return v;
    changed.add(v.id);
    return { ...v, ...patch };
  });
  const pending = out.filter((v) => v && typeof v.order !== 'number').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
  for (const v of pending) {
    const i = out.indexOf(v);
    out[i] = { ...v, order: endOrderAll(gallery, out, v.folderId ?? null) };
    changed.add(v.id);
  }
  return { records: out, changed };
}

// ---------------------------------------------------------------- arbre des dossiers

export const childrenOf = (folders: GalleryFolder[], parentId: string | null) => folders.filter((f) => (f.parentId ?? null) === parentId).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

/** Chemin du dossier, de la racine jusqu'à lui (protégé contre les boucles). */
export function pathOf(folders: GalleryFolder[], id: string | null | undefined): GalleryFolder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out: GalleryFolder[] = [];
  const seen = new Set<string>();
  let cur = id ? byId.get(id) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return out;
}

/** Niveau d'un dossier (1 = à la racine). */
export const depthOf = (folders: GalleryFolder[], id: string | null) => (id ? pathOf(folders, id).length : 0);

/** Tous les sous-dossiers (à tous les niveaux) d'un dossier, sans lui. */
export function descendantsOf(folders: GalleryFolder[], id: string): Set<string> {
  const out = new Set<string>();
  const walk = (pid: string) => {
    for (const f of folders) if (f.parentId === pid && !out.has(f.id)) (out.add(f.id), walk(f.id));
  };
  walk(id);
  return out;
}

/** Hauteur du sous-arbre (1 = dossier sans sous-dossier). */
function heightOf(folders: GalleryFolder[], id: string, seen = new Set<string>()): number {
  if (seen.has(id)) return 0;
  seen.add(id);
  const kids = folders.filter((f) => f.parentId === id);
  return 1 + (kids.length ? Math.max(...kids.map((k) => heightOf(folders, k.id, seen))) : 0);
}

/** Peut-on créer un sous-dossier ici ? */
export const canCreateIn = (folders: GalleryFolder[], parentId: string | null) => depthOf(folders, parentId) < MAX_FOLDER_DEPTH;

/** Peut-on déplacer ce dossier dans `parentId` (pas dans lui-même ni un de ses sous-dossiers, 6 niveaux au plus) ? */
export function canMoveFolder(folders: GalleryFolder[], id: string, parentId: string | null): boolean {
  if (parentId === id) return false;
  if (parentId && descendantsOf(folders, id).has(parentId)) return false;
  return depthOf(folders, parentId) + heightOf(folders, id) <= MAX_FOLDER_DEPTH;
}

/** Dossiers visibles dans l'ordre de l'arbre (parcours en profondeur), avec leur niveau. */
export function flattenTree(folders: GalleryFolder[], collapsed: Record<string, boolean> = {}): { folder: GalleryFolder; depth: number; hasChildren: boolean }[] {
  const out: { folder: GalleryFolder; depth: number; hasChildren: boolean }[] = [];
  const seen = new Set<string>();
  const walk = (pid: string | null, depth: number) => {
    for (const f of childrenOf(folders, pid)) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      const hasChildren = folders.some((x) => x.parentId === f.id);
      out.push({ folder: f, depth, hasChildren });
      if (!collapsed[f.id]) walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Nombre d'éléments (images, et vidéos si données) par dossier (sous-dossiers non compris) ; clé '' = racine. */
export function countByFolder(gallery: GalleryImage[], videos: GalleryVideo[] = []): Map<string, number> {
  const m = new Map<string, number>();
  for (const g of [...gallery, ...videos]) m.set(g.folderId || '', (m.get(g.folderId || '') || 0) + 1);
  return m;
}

// ---------------------------------------------------------------- recherche, tri, ordre

export interface GalleryFilters {
  query: string;
  /** Chercher dans tous les dossiers (sinon : le dossier courant). */
  everywhere: boolean;
  tag: string;
  model: string;
  /** Type de média affiché : tout (images + vidéos), images seules ou vidéos seules. */
  mediaType: MediaType;
}
export type MediaType = 'all' | 'images' | 'videos';
export const NO_FILTERS: GalleryFilters = { query: '', everywhere: false, tag: '', model: '', mediaType: 'all' };

export const modelOf = (g: GalleryImage) => g.params?.model || g.workflowName || '';
const norm = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Images du dossier courant (sans filtre). */
export function inView(gallery: GalleryImage[], view: FolderView): GalleryImage[] {
  if (view === ALL) return gallery;
  if (view === UNFILED) return gallery.filter((g) => !g.folderId);
  return gallery.filter((g) => g.folderId === view);
}

/**
 * Recherche (nom + tags + prompt + modèle, tous les mots doivent être trouvés) et filtres combinables.
 * Avec une recherche ou un filtre « partout », tous les dossiers sont parcourus.
 */
export function filterImages(gallery: GalleryImage[], view: FolderView, f: GalleryFilters): GalleryImage[] {
  const words = norm(f.query).split(/\s+/).filter(Boolean);
  if (f.mediaType === 'videos') return [];
  const base = f.everywhere ? gallery : inView(gallery, view);
  return base.filter((g) => {
    if (f.tag && !(g.tags || []).includes(f.tag)) return false;
    if (f.model && modelOf(g) !== f.model) return false;
    if (!words.length) return true;
    const hay = norm([g.name, (g.tags || []).join(' '), g.prompt, modelOf(g), g.providerName].join(' \u0001 '));
    return words.every((w) => hay.includes(w));
  });
}

/** Vidéos du dossier courant (sans filtre). */
export function inViewVideos(videos: GalleryVideo[], view: FolderView): GalleryVideo[] {
  if (view === ALL) return videos;
  if (view === UNFILED) return videos.filter((v) => !v.folderId);
  return videos.filter((v) => v.folderId === view);
}

/** Mêmes recherche et filtres que filterImages, pour les vidéos autonomes. */
export function filterVideos(videos: GalleryVideo[], view: FolderView, f: GalleryFilters): GalleryVideo[] {
  if (f.mediaType === 'images') return [];
  const words = norm(f.query).split(/\s+/).filter(Boolean);
  const base = f.everywhere ? videos : inViewVideos(videos, view);
  return base.filter((v) => {
    if (f.tag && !(v.tags || []).includes(f.tag)) return false;
    if (f.model && (v.model || '') !== f.model) return false;
    if (!words.length) return true;
    const hay = norm([v.name, (v.tags || []).join(' '), v.prompt, v.model].join(' \u0001 '));
    return words.every((w) => hay.includes(w));
  });
}

/** Élément de la grille : une image ou une vidéo autonome. */
export type GalleryEntry = { kind: 'image'; id: string; image: GalleryImage } | { kind: 'video'; id: string; video: GalleryVideo };

/**
 * Images et vidéos triées ENSEMBLE (c'est cette liste que la grille affiche) : ordre manuel,
 * date de création (createdAt, la plus récente d'abord), nom (nom, sinon prompt) ou modèle.
 * sortImages reste pour les listes d'images seules (panneau Images, Studio…).
 */
export function sortEntries(images: GalleryImage[], videos: GalleryVideo[], sort: GallerySort): GalleryEntry[] {
  const all: GalleryEntry[] = [...images.map((image) => ({ kind: 'image' as const, id: image.id, image })), ...videos.map((video) => ({ kind: 'video' as const, id: video.id, video }))];
  const order = (e: GalleryEntry) => (e.kind === 'image' ? e.image.order : e.video.order) ?? 0;
  const date = (e: GalleryEntry) => (e.kind === 'image' ? e.image.createdAt : e.video.createdAt) || 0;
  const label = (e: GalleryEntry) => (e.kind === 'image' ? e.image.name || e.image.prompt : e.video.name || e.video.prompt) || '';
  const model = (e: GalleryEntry) => (e.kind === 'image' ? modelOf(e.image) : e.video.model || '');
  switch (sort) {
    case 'manual':
      return all.sort((a, b) => order(a) - order(b) || date(b) - date(a));
    case 'name':
      return all.sort((a, b) => label(a).localeCompare(label(b), 'fr', { sensitivity: 'base' }) || date(b) - date(a));
    case 'model':
      return all.sort((a, b) => model(a).localeCompare(model(b)) || date(b) - date(a));
    default:
      return all.sort((a, b) => date(b) - date(a));
  }
}

export function sortImages(list: GalleryImage[], sort: GallerySort): GalleryImage[] {
  const out = [...list];
  const label = (g: GalleryImage) => g.name || g.prompt || '';
  switch (sort) {
    case 'manual':
      return out.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || b.createdAt - a.createdAt);
    case 'name':
      return out.sort((a, b) => label(a).localeCompare(label(b), 'fr', { sensitivity: 'base' }) || b.createdAt - a.createdAt);
    case 'model':
      return out.sort((a, b) => modelOf(a).localeCompare(modelOf(b)) || b.createdAt - a.createdAt);
    default:
      return out.sort((a, b) => b.createdAt - a.createdAt);
  }
}

/** Ordre à donner à une image ajoutée à la fin d'un dossier. */
export function endOrder(gallery: GalleryImage[], folderId: string | null): number {
  let max = -1;
  for (const g of gallery) if ((g.folderId || null) === folderId && typeof g.order === 'number' && g.order > max) max = g.order;
  return max + 1;
}
/** Ordre à donner à un élément (image ou vidéo) ajouté à la fin d'un dossier. */
export function endOrderAll(gallery: GalleryImage[], videos: GalleryVideo[], folderId: string | null): number {
  let max = endOrder(gallery, folderId) - 1;
  for (const v of videos) if (v && (v.folderId ?? null) === folderId && typeof v.order === 'number' && v.order > max) max = v.order;
  return max + 1;
}
/** Ordre à donner à une image ajoutée en tête d'un dossier. */
export function startOrder(gallery: GalleryImage[], folderId: string | null): number {
  let min = 0;
  for (const g of gallery) if ((g.folderId || null) === folderId && typeof g.order === 'number' && g.order < min) min = g.order;
  return min - 1;
}

/**
 * Réordonne un dossier : `moving` (dans l'ordre affiché) est placé juste avant `beforeId`
 * (null = à la fin). Renvoie le nouvel ordre (0, 1, 2…) de chaque image du dossier.
 */
export function reorder(orderedIds: string[], moving: string[], beforeId: string | null): Map<string, number> {
  const mv = new Set(moving);
  const rest = orderedIds.filter((id) => !mv.has(id));
  const block = orderedIds.filter((id) => mv.has(id)).concat(moving.filter((id) => !orderedIds.includes(id)));
  let at = beforeId && !mv.has(beforeId) ? rest.indexOf(beforeId) : rest.length;
  if (at < 0) at = rest.length;
  const final = [...rest.slice(0, at), ...block, ...rest.slice(at)];
  return new Map(final.map((id, i) => [id, i]));
}

/** Plage de sélection (Maj+clic) entre deux ids dans la liste affichée. */
export function rangeBetween(ids: string[], a: string, b: string): string[] {
  const i = ids.indexOf(a);
  const j = ids.indexOf(b);
  if (i < 0 || j < 0) return [b];
  return ids.slice(Math.min(i, j), Math.max(i, j) + 1);
}

/** Tous les tags utilisés, du plus fréquent au moins fréquent (auto-complétion). */
export function allTags(gallery: GalleryImage[]): string[] {
  const m = new Map<string, number>();
  for (const g of gallery) for (const t of g.tags || []) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}

export const cleanTag = (t: string) => t.replace(/\s+/g, ' ').replace(/^#/, '').trim().slice(0, 40);

/** Vidéos des images d'une liste (dans l'ordre des images), plus les vidéos dont l'image a disparu si demandé. */
export function videosOf(images: GalleryImage[], videos: GalleryVideo[], withOrphans = false, gallery: GalleryImage[] = []): GalleryVideo[] {
  const byImage = new Map<string, GalleryVideo[]>();
  for (const v of videos) if (v.imageId) (byImage.get(v.imageId) || byImage.set(v.imageId, []).get(v.imageId)!).push(v);
  const out: GalleryVideo[] = [];
  for (const g of images) out.push(...(byImage.get(g.id) || []).sort((a, b) => a.createdAt - b.createdAt));
  if (withOrphans) {
    const ids = new Set(gallery.map((g) => g.id));
    out.push(...videos.filter((v) => !v.imageId || !ids.has(v.imageId)));
  }
  return out;
}

// ---------------------------------------------------------------- noms de fichiers (export)

const WIN_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/**
 * Nom de fichier ou de dossier sûr sous Windows, macOS et Linux : sans caractères interdits
 * (< > : " / \ | ? * et caractères de contrôle), sans point ni espace final, sans nom réservé, 60 caractères au plus.
 * Les accents sont gardés (les archives .zip les enregistrent en UTF-8). Le vrai nom reste dans items.json.
 */
export function safeFileName(s: string, fallback = 'sans-nom'): string {
  let v = (s || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/g, '')
    .trim();
  if (!v || /^\.+$/.test(v)) v = fallback;
  if (WIN_RESERVED.test(v.split('.')[0])) v = '_' + v;
  return v;
}

/** Donne des noms uniques (insensible à la casse, comme Windows) en ajoutant « (2) », « (3) »… */
export function uniqueNamer() {
  const used = new Set<string>();
  return (base: string, ext = '') => {
    let n = base;
    for (let i = 2; used.has((n + ext).toLowerCase()); i++) n = `${base} (${i})`;
    used.add((n + ext).toLowerCase());
    return n + ext;
  };
}

export const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/ogg': 'ogv',
};
export const EXT_MIME: Record<string, string> = Object.fromEntries(Object.entries(MIME_EXT).map(([m, e]) => [e, m]));
