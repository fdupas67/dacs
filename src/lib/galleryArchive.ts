/**
 * Export / réimport de la galerie de projet en un seul fichier .zip (format documenté dans
 * docs/format-export-galerie.md) :
 *
 *   DACS-galerie/manifest.json     format, version du format, date, version de DACS, nombres d'éléments
 *   DACS-galerie/folders.json      arbre des dossiers (id, name, parentId, order…)
 *   DACS-galerie/items.json        chaque image : id, nom, dossier, ordre, tags, TOUTES ses métadonnées
 *                                  d'origine, son fichier, et ses vidéos (métadonnées + fichier)
 *   DACS-galerie/<dossiers>/images/<nom>.<ext>
 *   DACS-galerie/<dossiers>/videos/<nom>.<ext>
 *
 * Ce module ne lit QUE la galerie (images, dossiers, vidéos) : jamais localStorage ni « dacs:settings »,
 * donc aucune clé API ni réglage de fournisseur dans l'export.
 */
import { Zip, ZipDeflate, ZipPassThrough, strFromU8, strToU8, unzip } from 'fflate';
import { exportIdentity } from '../config/app-info';
import type { GalleryFolder, GalleryImage, GalleryVideo } from '../providers/types';
import { idb, type BatchOp } from './db';
import { EXT_MIME, MAX_FOLDER_DEPTH, MIME_EXT, childrenOf, descendantsOf, pathOf, safeFileName, uniqueNamer } from './galleryModel';
import { IMG_REF, fingerprintOf, hasStoredImage, markStored } from './imageStore';

export const GALLERY_FORMAT = 'dacs-galerie';
export const GALLERY_FORMAT_VERSION = 1;
export const ROOT = 'DACS-galerie';

/** Fiche d'une vidéo dans une archive (galerie ou sauvegarde complète) : métadonnées sans le fichier, sa taille et son chemin. */
export function archivedVideo(v: GalleryVideo, size: number, file: string) {
  const { blob: _b, ...meta } = v;
  return { ...meta, size, file };
}

/**
 * Fiche vidéo restaurée depuis une archive (galerie ou sauvegarde complète) : toutes les métadonnées
 * (dossier, ordre, tags, poster, prompt, réglages, dates…) sont gardées et normalisées.
 */
export function restoredVideo(v: GalleryVideo & { file: string }, bytes: Uint8Array, over: { id?: string; imageId?: string | null; folderId?: string | null; now?: number } = {}): GalleryVideo {
  const ext = v.file.split('.').pop()?.toLowerCase() || '';
  const { file: _f, blob: _b, ...meta } = v as any;
  return {
    ...meta,
    id: over.id ?? v.id,
    imageId: over.imageId !== undefined ? over.imageId : (v.imageId ?? null),
    ...(over.folderId !== undefined ? { folderId: over.folderId } : {}),
    mimeType: v.mimeType || EXT_MIME[ext] || 'video/mp4',
    name: v.name || '',
    model: v.model || '',
    prompt: v.prompt || '',
    settings: isObj(v.settings) ? v.settings : {},
    duration: Number(v.duration) || 0,
    width: Number(v.width) || 0,
    height: Number(v.height) || 0,
    seed: v.seed ?? null,
    createdAt: Number(v.createdAt) || over.now || Date.now(),
    size: bytes.length,
  };
}

export interface GalleryData {
  gallery: GalleryImage[];
  folders: GalleryFolder[];
  videos: GalleryVideo[];
}

export type ExportScope = { kind: 'all' } | { kind: 'folder'; folderId: string; withSubfolders: boolean } | { kind: 'selection'; ids: string[] };

export interface ExportPlan {
  scope: ExportScope;
  images: GalleryImage[];
  folders: GalleryFolder[];
  videos: GalleryVideo[];
  /**
   * Vidéos sans image exportée avec elles : vidéos autonomes (v0.10) du périmètre et anciennes
   * vidéos dont l'image a été supprimée.
   */
  orphanVideos: GalleryVideo[];
}

/** Ce qu'un export contiendra (les dossiers parents sont inclus pour garder les chemins). */
export function planExport(scope: ExportScope, data: GalleryData): ExportPlan {
  const { gallery, folders, videos } = data;
  let images: GalleryImage[];
  let folderIds: Set<string>;
  if (scope.kind === 'all') {
    images = gallery;
    folderIds = new Set(folders.map((f) => f.id));
  } else if (scope.kind === 'folder') {
    const inside = new Set([scope.folderId, ...(scope.withSubfolders ? descendantsOf(folders, scope.folderId) : [])]);
    images = gallery.filter((g) => g.folderId && inside.has(g.folderId));
    folderIds = new Set(inside);
  } else {
    const ids = new Set(scope.ids);
    images = gallery.filter((g) => ids.has(g.id));
    folderIds = new Set(images.map((g) => g.folderId).filter(Boolean) as string[]);
  }
  const imgIds = new Set(images.map((g) => g.id));
  // Rattachée à une image exportée : seulement les vidéos pas encore classées (anciennes fiches) ;
  // une vidéo autonome suit son propre dossier
  const linked = (v: GalleryVideo) => v.folderId === undefined && !!v.imageId && imgIds.has(v.imageId);
  // Vidéos autonomes du périmètre (et anciennes vidéos sans image, pour l'export complet)
  const inside = scope.kind === 'folder' ? new Set([scope.folderId, ...(scope.withSubfolders ? descendantsOf(folders, scope.folderId) : [])]) : null;
  const selected = scope.kind === 'selection' ? new Set(scope.ids) : null;
  const standalone = videos.filter((v) => !linked(v) && (scope.kind === 'all' || (inside ? !!v.folderId && inside.has(v.folderId) : selected!.has(v.id))));
  for (const v of standalone) if (v.folderId) folderIds.add(v.folderId);
  for (const id of [...folderIds]) for (const p of pathOf(folders, id)) folderIds.add(p.id);
  return {
    scope,
    images,
    folders: folders.filter((f) => folderIds.has(f.id)),
    videos: videos.filter(linked),
    orphanVideos: standalone,
  };
}

export interface ExportIO {
  imageBlob: (ref: string) => Promise<Blob | null>;
  videoBlob: (id: string) => Promise<Blob | null>;
}
export interface ExportOptions {
  dacsVersion: string;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  /** Taille des lots entre deux pauses (l'interface reste fluide). */
  batch?: number;
}
export interface ExportResult {
  blob: Blob;
  counts: { images: number; videos: number; folders: number };
  errors: string[];
}

const pause = () => new Promise((r) => setTimeout(r, 0));
const abortErr = () => new DOMException('Export annulé', 'AbortError');

/** Construit l'archive par lots (progression, annulation), sans figer l'interface. */
export async function buildGalleryZip(plan: ExportPlan, io: ExportIO, opts: ExportOptions): Promise<ExportResult> {
  const chunks: Uint8Array[] = [];
  let finish!: () => void;
  let fail!: (e: unknown) => void;
  const done = new Promise<void>((res, rej) => ((finish = res), (fail = rej)));
  const zip = new Zip((err, chunk, final) => {
    if (err) return fail(err);
    chunks.push(chunk);
    if (final) finish();
  });
  const add = (path: string, data: Uint8Array, compress: boolean) => {
    const f = compress ? new ZipDeflate(path, { level: 6 }) : new ZipPassThrough(path);
    zip.add(f);
    f.push(data, true);
  };

  // Chemins des dossiers : noms assainis, uniques entre frères
  const dirOf = new Map<string, string>();
  const namerByParent = new Map<string, (b: string) => string>();
  const walk = (pid: string | null, base: string) => {
    for (const f of childrenOf(plan.folders, pid)) {
      const key = pid || '';
      if (!namerByParent.has(key)) namerByParent.set(key, uniqueNamer());
      const dir = `${base}/${namerByParent.get(key)!(safeFileName(f.name, 'dossier'))}`;
      dirOf.set(f.id, dir);
      walk(f.id, dir);
    }
  };
  walk(null, ROOT);
  const filesNamer = new Map<string, (b: string, ext?: string) => string>();
  const fileName = (dir: string, base: string, ext: string) => {
    if (!filesNamer.has(dir)) filesNamer.set(dir, uniqueNamer());
    return `${dir}/${filesNamer.get(dir)!(base, '.' + ext)}`;
  };

  const errors: string[] = [];
  const total = plan.images.length + plan.videos.length + plan.orphanVideos.length;
  let count = 0;
  const step = opts.batch || 8;
  const tick = async () => {
    count++;
    opts.onProgress?.(count, total);
    if (count % step === 0) await pause();
    if (opts.signal?.aborted) throw abortErr();
  };
  const videosByImage = new Map<string, GalleryVideo[]>();
  for (const v of plan.videos) if (v.imageId) (videosByImage.get(v.imageId) || videosByImage.set(v.imageId, []).get(v.imageId)!).push(v);

  const writeVideo = async (v: GalleryVideo, dir: string) => {
    const b = await io.videoBlob(v.id);
    if (!b) {
      errors.push(`Vidéo « ${v.name || v.id} » : fichier introuvable, ignorée.`);
      return null;
    }
    const ext = MIME_EXT[v.mimeType || b.type] || 'mp4';
    const path = fileName(dir, safeFileName(v.name || v.id, v.id), ext);
    add(path, new Uint8Array(await b.arrayBuffer()), false);
    return archivedVideo(v, b.size, path.slice(ROOT.length + 1));
  };

  const items: any[] = [];
  let nVideos = 0;
  opts.onProgress?.(0, total);
  for (const g of plan.images) {
    if (opts.signal?.aborted) throw abortErr();
    const dir = (g.folderId && dirOf.get(g.folderId)) || ROOT;
    const b = await io.imageBlob(g.dataUrl);
    if (!b) {
      errors.push(`Image « ${g.name || g.prompt.slice(0, 40) || g.id} » : fichier introuvable, ignorée.`);
      await tick();
      continue;
    }
    const ext = MIME_EXT[b.type] || 'png';
    const path = fileName(`${dir}/images`, safeFileName(g.name || g.id, g.id), ext);
    // Les images sont déjà compressées : stockées telles quelles
    add(path, new Uint8Array(await b.arrayBuffer()), false);
    const { dataUrl, ...meta } = g;
    const vids: any[] = [];
    for (const v of (videosByImage.get(g.id) || []).sort((a, z) => a.createdAt - z.createdAt)) {
      const r = await writeVideo(v, `${dir}/videos`);
      if (r) (vids.push(r), nVideos++);
      await tick();
    }
    items.push({ ...meta, folderId: g.folderId ?? null, tags: g.tags || [], videoIds: vids.map((v) => v.id), file: path.slice(ROOT.length + 1), mime: b.type || 'image/png', blobId: dataUrl.startsWith(IMG_REF) ? dataUrl.slice(IMG_REF.length) : undefined, videos: vids });
    await tick();
  }
  const orphans: any[] = [];
  for (const v of plan.orphanVideos) {
    // Vidéo autonome : rangée dans le dossier de son classement ; sinon dans « videos-sans-image »
    const r = await writeVideo(v, (v.folderId && dirOf.get(v.folderId) ? `${dirOf.get(v.folderId)}/videos` : `${ROOT}/videos-sans-image`));
    if (r) (orphans.push(r), nVideos++);
    await tick();
  }
  const counts = { images: items.length, videos: nVideos, folders: plan.folders.length };
  const scope =
    plan.scope.kind === 'folder'
      ? { kind: 'folder', folderId: plan.scope.folderId, folderName: plan.folders.find((f) => f.id === (plan.scope as any).folderId)?.name, withSubfolders: plan.scope.withSubfolders }
      : plan.scope.kind === 'selection'
        ? { kind: 'selection' }
        : { kind: 'all' };
  const manifest = { format: GALLERY_FORMAT, formatVersion: GALLERY_FORMAT_VERSION, ...exportIdentity(), exportedAt: new Date().toISOString(), dacsVersion: opts.dacsVersion, scope, counts };
  add(`${ROOT}/manifest.json`, strToU8(JSON.stringify(manifest, null, 2)), true);
  add(`${ROOT}/folders.json`, strToU8(JSON.stringify({ formatVersion: GALLERY_FORMAT_VERSION, folders: plan.folders.map((f) => ({ ...f, path: dirOf.get(f.id)?.slice(ROOT.length + 1) })) }, null, 2)), true);
  add(`${ROOT}/items.json`, strToU8(JSON.stringify({ formatVersion: GALLERY_FORMAT_VERSION, items, orphanVideos: orphans }, null, 1)), true);
  zip.end();
  await done;
  return { blob: new Blob(chunks as Uint8Array<ArrayBuffer>[], { type: 'application/zip' }), counts, errors };
}

// ================================================================== import

export interface ParsedGallery {
  manifest: { format: string; formatVersion: number; exportedAt?: string; dacsVersion?: string; counts?: { images: number; videos: number; folders: number }; scope?: any };
  folders: GalleryFolder[];
  items: (GalleryImage & { file: string; mime?: string; videos?: (GalleryVideo & { file: string })[] })[];
  orphanVideos: (GalleryVideo & { file: string })[];
  files: Record<string, Uint8Array>;
  base: string;
}

/** Erreur lisible (fichier refusé). */
export class GalleryImportError extends Error {}

function unzipAsync(data: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => unzip(data, (err, files) => (err ? reject(err) : resolve(files))));
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Lit et valide l'archive (manifest d'abord). Lève GalleryImportError avec un message clair. */
export async function readGalleryZip(data: Uint8Array): Promise<ParsedGallery> {
  let files: Record<string, Uint8Array>;
  try {
    files = await unzipAsync(data);
  } catch {
    throw new GalleryImportError("Ce fichier n'est pas une archive .zip lisible.");
  }
  const mPath = Object.keys(files).find((p) => /(^|\/)manifest\.json$/.test(p) && !p.slice(0, -'manifest.json'.length).replace(/\/$/, '').includes('/'));
  if (!mPath) throw new GalleryImportError("Archive refusée : pas de manifest.json. Ce n'est pas un export de la galerie DACS (les sauvegardes complètes s'importent dans Réglages → Données).");
  const base = mPath.slice(0, mPath.length - 'manifest.json'.length);
  const json = (name: string) => {
    const bytes = files[base + name];
    if (!bytes) throw new GalleryImportError(`Archive incomplète : ${name} manque.`);
    try {
      return JSON.parse(strFromU8(bytes));
    } catch {
      throw new GalleryImportError(`Archive endommagée : ${name} n'est pas un JSON valide.`);
    }
  };
  const manifest = json('manifest.json');
  if (!isObj(manifest) || manifest.format !== GALLERY_FORMAT) throw new GalleryImportError("Archive refusée : manifest.json ne décrit pas un export de galerie DACS (format « dacs-galerie » attendu).");
  if (typeof manifest.formatVersion !== 'number' || manifest.formatVersion < 1) throw new GalleryImportError('Archive refusée : version de format absente ou invalide dans manifest.json.');
  if (manifest.formatVersion > GALLERY_FORMAT_VERSION)
    throw new GalleryImportError(`Cette archive utilise le format ${manifest.formatVersion}, plus récent que celui de cette version de DACS (${GALLERY_FORMAT_VERSION}). Mettez DACS à jour pour l'importer.`);
  const fj = json('folders.json');
  const ij = json('items.json');
  const folders = Array.isArray(fj?.folders) ? fj.folders : null;
  const items = Array.isArray(ij?.items) ? ij.items : null;
  if (!folders || !items) throw new GalleryImportError('Archive endommagée : folders.json ou items.json n’a pas la structure attendue.');
  for (const f of folders) if (!isObj(f) || typeof f.id !== 'string' || typeof f.name !== 'string') throw new GalleryImportError('Archive endommagée : un dossier de folders.json est invalide.');
  for (const it of items) if (!isObj(it) || typeof it.id !== 'string' || typeof it.file !== 'string') throw new GalleryImportError('Archive endommagée : une image de items.json est invalide (id ou fichier manquant).');
  return {
    manifest: manifest as ParsedGallery['manifest'],
    folders: folders.map((f: any) => ({ id: f.id, name: f.name, parentId: typeof f.parentId === 'string' ? f.parentId : null, order: Number(f.order) || 0, createdAt: Number(f.createdAt) || Date.now(), ...(f.sort ? { sort: f.sort } : {}) })),
    items,
    orphanVideos: Array.isArray(ij.orphanVideos) ? ij.orphanVideos.filter((v: any) => isObj(v) && typeof v.id === 'string' && typeof v.file === 'string') : [],
    files,
    base,
  };
}

export type ConflictChoice = 'skip' | 'replace' | 'both';

export interface ImportOptions {
  /** Ranger tout l'import dans un nouveau dossier (nom donné). */
  intoNewFolder?: string | null;
  /** Choix par image en conflit (même id déjà présent). */
  choices?: Record<string, ConflictChoice>;
  /** Choix pour les conflits sans choix individuel (« appliquer à tous »). */
  defaultChoice?: ConflictChoice;
  now?: number;
}

export interface ImportPlan {
  newFolders: GalleryFolder[];
  images: { record: GalleryImage; blobId: string; bytes: Uint8Array; mime: string; replaces?: GalleryImage }[];
  videos: { record: GalleryVideo; bytes: Uint8Array }[];
  /** Vidéos de l'ancienne version d'une image remplacée. */
  deleteVideoIds: string[];
  report: { images: number; videos: number; folders: number; mergedFolders: number; skipped: number; replaced: number; kept: number; errors: string[] };
}

/** Images de l'archive dont l'id existe déjà dans la galerie. */
export const conflictsOf = (parsed: ParsedGallery, gallery: GalleryImage[]) => {
  const have = new Set(gallery.map((g) => g.id));
  return parsed.items.filter((it) => have.has(it.id));
};

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
  return btoa(bin);
}

const genId = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase('fr') === b.trim().toLocaleLowerCase('fr');

/**
 * Prépare l'import (sans rien écrire) : dossiers fusionnés par chemin (ou rangés dans un nouveau
 * dossier), conflits d'id résolus (ignorer / remplacer / garder les deux), ids des fichiers calculés.
 */
export function planImport(parsed: ParsedGallery, current: GalleryData, opts: ImportOptions = {}): ImportPlan {
  const now = opts.now ?? Date.now();
  const report: ImportPlan['report'] = { images: 0, videos: 0, folders: 0, mergedFolders: 0, skipped: 0, replaced: 0, kept: 0, errors: [] };
  const allFolders = [...current.folders];
  const usedFolderIds = new Set(allFolders.map((f) => f.id));
  const newFolders: GalleryFolder[] = [];
  const folderMap = new Map<string, string>();
  const depth = (id: string | null) => (id ? pathOf(allFolders, id).length : 0);
  const addFolder = (f: GalleryFolder) => {
    allFolders.push(f);
    newFolders.push(f);
    usedFolderIds.add(f.id);
    report.folders++;
  };
  const nextOrder = (pid: string | null) => {
    const sib = childrenOf(allFolders, pid);
    return sib.length ? Math.max(...sib.map((x) => x.order)) + 1 : 0;
  };

  let baseParent: string | null = null;
  if (opts.intoNewFolder) {
    const f: GalleryFolder = { id: genId('fld'), name: opts.intoNewFolder.trim().slice(0, 80) || 'Import', parentId: null, order: nextOrder(null), createdAt: now };
    addFolder(f);
    baseParent = f.id;
  }

  // Dossiers, parents d'abord ; ceux de même nom au même endroit sont fusionnés
  const pending = [...parsed.folders];
  const known = new Set(parsed.folders.map((f) => f.id));
  const placed = new Set<string>();
  let guard = 0;
  while (pending.length && guard++ < 10000) {
    const f = pending.shift()!;
    const parentKnown = f.parentId && known.has(f.parentId) && f.parentId !== f.id;
    if (parentKnown && !placed.has(f.parentId!)) {
      pending.push(f);
      continue;
    }
    let target: string | null = parentKnown ? folderMap.get(f.parentId!)! : baseParent;
    if (depth(target) >= MAX_FOLDER_DEPTH) {
      report.errors.push(`Dossier « ${f.name} » : trop profond (${MAX_FOLDER_DEPTH} niveaux au plus), son contenu va dans le dossier parent.`);
      folderMap.set(f.id, target!);
      placed.add(f.id);
      continue;
    }
    const twin = allFolders.find((x) => (x.parentId ?? null) === target && sameName(x.name, f.name));
    if (twin) {
      folderMap.set(f.id, twin.id);
      if (!newFolders.includes(twin)) report.mergedFolders++;
    } else {
      const id = usedFolderIds.has(f.id) ? genId('fld') : f.id;
      addFolder({ ...f, id, parentId: target, order: opts.intoNewFolder || allFolders.some((x) => (x.parentId ?? null) === target && x.order === f.order) ? nextOrder(target) : f.order });
      folderMap.set(f.id, id);
    }
    placed.add(f.id);
  }

  const have = new Map(current.gallery.map((g) => [g.id, g]));
  const usedImageIds = new Set(current.gallery.map((g) => g.id));
  const usedVideoIds = new Set(current.videos.map((v) => v.id));
  const images: ImportPlan['images'] = [];
  const videos: ImportPlan['videos'] = [];
  const deleteVideoIds: string[] = [];
  // Ordre : à la suite des images déjà présentes dans le dossier d'arrivée (ordre relatif conservé)
  const offset = new Map<string, number>();
  const offsetFor = (fid: string | null) => {
    const k = fid || '';
    if (!offset.has(k)) {
      const existing = current.gallery.filter((g) => (g.folderId || null) === fid && !(parsed.items.some((it) => it.id === g.id) && (opts.choices?.[g.id] || opts.defaultChoice) === 'replace'));
      const minImported = Math.min(0, ...parsed.items.map((it) => Number(it.order) || 0));
      offset.set(k, existing.length ? Math.max(...existing.map((g) => g.order ?? 0)) + 1 - minImported : 0);
    }
    return offset.get(k)!;
  };

  const fileOf = (p: string) => parsed.files[parsed.base + p] || parsed.files[p];
  const takeVideo = (v: GalleryVideo & { file: string }, imageId: string | null | undefined): GalleryVideo | null => {
    const bytes = fileOf(v.file);
    if (!bytes) {
      report.errors.push(`Vidéo « ${v.name || v.id} » : fichier ${v.file} absent de l'archive.`);
      return null;
    }
    const id = usedVideoIds.has(v.id) ? genId('vid') : v.id;
    usedVideoIds.add(id);
    const record = restoredVideo(v, bytes, {
      id,
      imageId: imageId ?? null,
      // Classement (v0.10) : dossier converti vers celui créé ou fusionné à l'import
      ...(v.folderId !== undefined ? { folderId: v.folderId && folderMap.has(v.folderId) ? folderMap.get(v.folderId)! : baseParent } : {}),
      now,
    });
    videos.push({ record, bytes });
    report.videos++;
    return record;
  };

  for (const it of parsed.items) {
    const bytes = fileOf(it.file);
    if (!bytes) {
      report.errors.push(`Image « ${it.name || it.id} » : fichier ${it.file} absent de l'archive, ignorée.`);
      continue;
    }
    const existing = have.get(it.id);
    const choice: ConflictChoice | undefined = existing ? opts.choices?.[it.id] || opts.defaultChoice || 'skip' : undefined;
    if (choice === 'skip') {
      report.skipped++;
      continue;
    }
    let id = it.id;
    if (choice === 'both') {
      id = genId('img');
      report.kept++;
    } else if (choice === 'replace') {
      report.replaced++;
      deleteVideoIds.push(...current.videos.filter((v) => v.imageId === it.id).map((v) => v.id));
      for (const v of current.videos) if (v.imageId === it.id) usedVideoIds.delete(v.id);
    } else if (usedImageIds.has(id)) id = genId('img');
    usedImageIds.add(id);
    const ext = it.file.split('.').pop()?.toLowerCase() || '';
    const mime = it.mime || EXT_MIME[ext] || 'image/png';
    const blobId = fingerprintOf(`data:${mime};base64,${bytesToBase64(bytes)}`);
    const folderId = it.folderId && folderMap.has(it.folderId) ? folderMap.get(it.folderId)! : baseParent;
    const vids = (Array.isArray(it.videos) ? it.videos : []).map((v) => takeVideo(v, id)).filter(Boolean) as GalleryVideo[];
    const { file: _f, mime: _m, blobId: _bid, videos: _v, ...meta } = it as any;
    const record: GalleryImage = {
      ...meta,
      id,
      dataUrl: IMG_REF + blobId,
      prompt: typeof it.prompt === 'string' ? it.prompt : '',
      params: isObj(it.params) ? it.params : ({} as any),
      providerId: it.providerId || '',
      providerName: it.providerName || '',
      createdAt: Number(it.createdAt) || now,
      folderId,
      // Une image remplacée garde sa place ; les autres viennent à la suite de l'existant
      order: (Number(it.order) || 0) + (choice === 'replace' ? 0 : offsetFor(folderId)),
      tags: Array.isArray(it.tags) ? it.tags.filter((t: unknown) => typeof t === 'string') : [],
      videoIds: vids.map((v) => v.id),
    };
    if (!record.name) delete record.name;
    images.push({ record, blobId, bytes, mime, replaces: choice === 'replace' ? existing : undefined });
    report.images++;
  }
  // Vidéos dont l'image avait été supprimée (export complet) : importées si elles manquent
  for (const v of parsed.orphanVideos) {
    if (current.videos.some((x) => x.id === v.id)) {
      report.skipped++;
      continue;
    }
    takeVideo(v, v.imageId);
  }
  return { newFolders, images, videos, deleteVideoIds, report };
}

export interface ApplyIO {
  batch: (ops: BatchOp[]) => Promise<void>;
  get: <T>(store: 'gallery' | 'videos', key: string) => Promise<T | undefined>;
  hasImage: (id: string) => Promise<boolean>;
}
const defaultIO: ApplyIO = { batch: idb.batch, get: (s, k) => idb.get(s, k), hasImage: hasStoredImage };

/**
 * Écrit l'import par lots, chacun dans une transaction. Si un lot échoue (stockage plein…),
 * les lots déjà écrits sont annulés : la galerie existante reste exactement comme avant.
 */
export async function applyImport(plan: ImportPlan, onProgress?: (done: number, total: number) => void, io: ApplyIO = defaultIO, batchSize = 12): Promise<void> {
  const undo: BatchOp[][] = [];
  const total = plan.images.length + plan.videos.length;
  let done = 0;
  const writtenBlobs = new Set<string>();
  const videosByImage = new Map<string, ImportPlan['videos']>();
  for (const v of plan.videos) if (v.record.imageId) (videosByImage.get(v.record.imageId) || videosByImage.set(v.record.imageId, []).get(v.record.imageId)!).push(v);
  const imageIds = new Set(plan.images.map((i) => i.record.id));
  const orphanVideos = plan.videos.filter((v) => !v.record.imageId || !imageIds.has(v.record.imageId));
  try {
    // 1er lot : dossiers et suppression des vidéos des images remplacées (gardées pour l'annulation)
    const first: BatchOp[] = plan.newFolders.map((f) => ({ store: 'folders' as const, key: f.id, value: f }));
    const firstUndo: BatchOp[] = plan.newFolders.map((f) => ({ store: 'folders' as const, key: f.id, del: true as const }));
    for (const id of plan.deleteVideoIds) {
      const old = await io.get<GalleryVideo>('videos', id);
      first.push({ store: 'videos', key: id, del: true });
      if (old) firstUndo.push({ store: 'videos', key: id, value: old });
    }
    await io.batch(first);
    undo.push(firstUndo);
    for (let i = 0; i < plan.images.length; i += batchSize) {
      const ops: BatchOp[] = [];
      const back: BatchOp[] = [];
      for (const im of plan.images.slice(i, i + batchSize)) {
        if (!writtenBlobs.has(im.blobId) && !(await io.hasImage(im.blobId))) {
          ops.push({ store: 'blobs', key: im.blobId, value: new Blob([im.bytes as Uint8Array<ArrayBuffer>], { type: im.mime }) });
          back.push({ store: 'blobs', key: im.blobId, del: true });
          writtenBlobs.add(im.blobId);
        }
        ops.push({ store: 'gallery', key: im.record.id, value: im.record });
        const prev = im.replaces ? await io.get<GalleryImage>('gallery', im.record.id) : undefined;
        back.push(prev ? { store: 'gallery', key: im.record.id, value: prev } : { store: 'gallery', key: im.record.id, del: true });
        for (const v of videosByImage.get(im.record.id) || []) {
          ops.push({ store: 'videos', key: v.record.id, value: { ...v.record, blob: new Blob([v.bytes as Uint8Array<ArrayBuffer>], { type: v.record.mimeType }) } });
          back.push({ store: 'videos', key: v.record.id, del: true });
        }
      }
      await io.batch(ops);
      undo.push(back);
      done += Math.min(batchSize, plan.images.length - i);
      onProgress?.(done, total);
      await pause();
    }
    if (orphanVideos.length) {
      await io.batch(orphanVideos.map((v) => ({ store: 'videos' as const, key: v.record.id, value: { ...v.record, blob: new Blob([v.bytes as Uint8Array<ArrayBuffer>], { type: v.record.mimeType }) } })));
      undo.push(orphanVideos.map((v) => ({ store: 'videos' as const, key: v.record.id, del: true as const })));
    }
    onProgress?.(total, total);
    writtenBlobs.forEach(markStored);
  } catch (e) {
    // Annulation : les lots déjà écrits sont défaits, du plus récent au plus ancien
    for (const ops of undo.reverse()) await io.batch(ops).catch(() => {});
    throw new GalleryImportError(`Import interrompu (${(e as Error)?.message || e}) : rien n'a été modifié dans votre galerie.`);
  }
}
