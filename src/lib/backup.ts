/**
 * Sauvegarde complète en archive .zip : « dacs.json » (conversations, galerie, réglages éventuels),
 * un dossier « images/ » avec chaque image en fichier (plus léger que du base64 dans le JSON) et un
 * dossier « videos/ » avec les vidéos de la galerie (fiches complètes dans dacs.json, au même format
 * que l'export « Galerie de projet »). Dans le JSON, une image est remplacée par « zip:images/<id>.<ext> ».
 * L'import accepte cette archive, les anciens exports JSON (avec ou sans images) et l'ancien export
 * JSON de la galerie.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { splitDataUrl } from '../providers/http';
import type { Conversation, GalleryFolder, GalleryImage, GalleryVideo } from '../providers/types';
import { archivedVideo, restoredVideo } from './galleryArchive';
import { MIME_EXT as MEDIA_EXT } from './galleryModel';
import { blobToDataUrl, imageIdOf, isImageRef, loadImage } from './imageStore';
import { download } from './util';

const ZIP_REF = 'zip:';
const MIME_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif' };
const EXT_MIME: Record<string, string> = Object.fromEntries(Object.entries(MIME_EXT).map(([m, e]) => [e, m]));

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface BackupContent {
  conversations: Conversation[];
  gallery: GalleryImage[];
  settings?: any;
  /** Dossiers de la galerie (sauvegardes v0.7 et suivantes). */
  galleryFolders?: GalleryFolder[];
  /** Nombre d'images restaurées depuis l'archive. */
  images: number;
  /** Vidéos de la galerie (sauvegardes v1.0 et suivantes), avec leur fichier. */
  videos: { record: GalleryVideo; blob: Blob }[];
}

/** Vidéos à inclure dans une sauvegarde : leurs fiches et la lecture de leur fichier. */
export interface BackupVideos {
  list: GalleryVideo[];
  blob: (id: string) => Promise<Blob | null>;
}

/** Construit l'archive .zip (images en fichiers, jamais en base64 dans le JSON). */
export async function buildBackupZip(conversations: Conversation[], gallery: GalleryImage[], extra: Record<string, unknown> = {}, videos?: BackupVideos): Promise<Blob> {
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
  const toRef = async (u: string): Promise<string> => {
    let url = u;
    if (isImageRef(u)) url = (await loadImage(u)) || '';
    if (!url.startsWith('data:')) return u;
    const { mime, data } = splitDataUrl(url);
    const name = `images/${imageIdOf(url)}.${MIME_EXT[mime] || 'png'}`;
    // Les images sont déjà compressées : stockées telles quelles dans l'archive
    if (!files[name]) files[name] = [base64ToBytes(data), { level: 0 }];
    return ZIP_REF + name;
  };
  const convs = await Promise.all(
    conversations.map(async (c) => ({
      ...c,
      messages: await Promise.all(c.messages.map(async (m) => (m.images?.length ? { ...m, images: await Promise.all(m.images.map(toRef)) } : m))),
    })),
  );
  const gal = await Promise.all(gallery.map(async (g) => ({ ...g, dataUrl: await toRef(g.dataUrl) })));
  // Vidéos : fichiers stockés tels quels (déjà compressés), fiches au format de l'archive de galerie
  const vids: ReturnType<typeof archivedVideo>[] = [];
  for (const v of videos?.list || []) {
    const b = await videos!.blob(v.id);
    if (!b) continue;
    const name = `videos/${v.id}.${MEDIA_EXT[v.mimeType || b.type] || 'mp4'}`;
    files[name] = [new Uint8Array(await b.arrayBuffer()), { level: 0 }];
    vids.push(archivedVideo(v, b.size, name));
  }
  const json = { app: 'dacs', version: 2, kind: 'backup', exportedAt: Date.now(), conversations: convs, gallery: gal, ...(vids.length ? { videos: vids } : {}), ...extra };
  files['dacs.json'] = strToU8(JSON.stringify(json, null, 1));
  const zipped = zipSync(files as any, { level: 6 });
  return new Blob([zipped as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

export async function exportBackupZip(conversations: Conversation[], gallery: GalleryImage[], extra: Record<string, unknown> = {}, label = 'sauvegarde', videos?: BackupVideos) {
  const blob = await buildBackupZip(conversations, gallery, extra, videos);
  download(`dacs-${label}-${new Date().toISOString().slice(0, 10)}.zip`, blob, 'application/zip');
  return blob.size;
}

/** Fiche de galerie plausible (ancien export JSON de la galerie). */
const looksLikeGallery = (x: any) => x && typeof x.id === 'string' && typeof x.dataUrl === 'string' && typeof x.prompt === 'string' && !Array.isArray(x.messages);

function fromJson(data: any): BackupContent {
  // Ancien export de la galerie : un simple tableau d'images
  if (Array.isArray(data) && data.length && data.every(looksLikeGallery)) return { conversations: [], gallery: data, images: data.length, videos: [] };
  const list: any[] = Array.isArray(data) ? data : data?.conversations || [];
  const conversations = list.filter((c) => c && Array.isArray(c.messages)) as Conversation[];
  const gallery = Array.isArray(data?.gallery) ? (data.gallery as any[]).filter(looksLikeGallery) : [];
  const hasVideos = Array.isArray(data?.videos) && data.videos.length > 0;
  if (!conversations.length && !gallery.length && !data?.settings && !hasVideos) throw new Error('Aucune conversation reconnue dans ce fichier');
  return { conversations, gallery, settings: data?.settings, images: 0, galleryFolders: Array.isArray(data?.galleryFolders) ? data.galleryFolders : undefined, videos: [] };
}

/** Lit une sauvegarde : archive .zip (nouveau format) ou JSON (anciens exports, avec ou sans images). */
export async function parseBackupFile(file: File): Promise<BackupContent> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const isZip = buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b;
  if (!isZip) {
    let data: any;
    try {
      data = JSON.parse(new TextDecoder().decode(buf));
    } catch (e) {
      throw new Error(`Fichier illisible (ni archive .zip ni JSON) : ${(e as Error).message}`);
    }
    return fromJson(data);
  }
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(buf);
  } catch (e) {
    throw new Error(`Archive .zip illisible : ${(e as Error).message}`);
  }
  const jsonName = Object.keys(entries).find((n) => /(^|\/)dacs\.json$/.test(n));
  if (!jsonName) throw new Error("Cette archive ne contient pas de fichier dacs.json (ce n'est pas une sauvegarde DACS).");
  const base = jsonName.slice(0, jsonName.length - 'dacs.json'.length);
  const data = JSON.parse(strFromU8(entries[jsonName]));
  const content = fromJson(data);
  // Vidéos de la galerie : fichier relu dans l'archive, fiche restaurée comme à l'import de galerie
  for (const v of Array.isArray(data?.videos) ? data.videos : []) {
    if (!v || typeof v.id !== 'string' || typeof v.file !== 'string') continue;
    const bytes = entries[base + v.file] || entries[v.file];
    if (!bytes) continue;
    const record = restoredVideo(v, bytes);
    content.videos.push({ record, blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: record.mimeType }) });
  }
  // Une même image peut être demandée plusieurs fois en parallèle : on garde la lecture en cours
  const cache = new Map<string, Promise<string>>();
  let images = 0;
  const resolve = (u: string): Promise<string> => {
    if (typeof u !== 'string' || !u.startsWith(ZIP_REF)) return Promise.resolve(u);
    const name = u.slice(ZIP_REF.length);
    if (!cache.has(name)) {
      const bytes = entries[base + name] || entries[name];
      if (!bytes) return Promise.resolve(u);
      const ext = name.split('.').pop()?.toLowerCase() || 'png';
      images++;
      cache.set(name, blobToDataUrl(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: EXT_MIME[ext] || 'image/png' })));
    }
    return cache.get(name)!;
  };
  content.conversations = await Promise.all(
    content.conversations.map(async (c) => ({ ...c, messages: await Promise.all(c.messages.map(async (m) => (m.images?.length ? { ...m, images: await Promise.all(m.images.map(resolve)) } : m))) })),
  );
  content.gallery = await Promise.all(content.gallery.map(async (g) => ({ ...g, dataUrl: await resolve(g.dataUrl) })));
  content.images = images;
  return content;
}
