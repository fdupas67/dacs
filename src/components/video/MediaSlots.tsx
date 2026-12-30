/**
 * Emplacements d'entrée média d'un workflow vidéo ComfyUI : un slot par Load Image / Load Video /
 * Load Audio réellement câblé (voir detectMediaSlots). Chaque slot peut recevoir un média
 * (upload, glisser depuis la galerie, bibliothèque de référence pour les images) ou rester vide —
 * un slot vide est délié à la génération, donc aucune image/vidéo/audio « fantôme » n'est envoyée.
 */
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import type { MediaSlot } from '../../providers/images/comfyWorkflow';
import { useStore } from '../../store/store';
import { fullDataUrl } from '../../lib/thumbs';
import { videoBlob } from '../../lib/galleryOps';
import { GALLERY_IMAGE_MIME, GALLERY_VIDEO_MIME } from '../gallery/dnd';
import { Icon } from '../Icon';

/** Média assigné à un slot (non persisté). Image : dataUrl. Vidéo/audio : blob + objectURL d'aperçu. */
export interface SlotMedia {
  kind: 'image' | 'video' | 'audio';
  dataUrl?: string;
  blob?: Blob;
  url?: string;
  name?: string;
  /** Dimensions réelles de l'image (pour vérifier qu'on envoie la pleine résolution). */
  w?: number;
  h?: number;
}

/** Clé stable d'un slot. */
export const slotKey = (s: MediaSlot) => `${s.consumerNodeId}:${s.consumerField}`;

/** Lit un fichier image en data URL (sans redimensionner : les références peuvent être en haute définition). */
function readFileDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Dimensions réelles d'une image (pour afficher la taille envoyée et détecter les images trop petites). */
function measure(src: string): Promise<{ w?: number; h?: number }> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => res({});
    img.src = src;
  });
}

/** Côté minimal accepté par la plupart des modèles vidéo (ex. Wan R2V exige ≥ 240 px). */
const MIN_IMG_SIDE = 240;

export function MediaSlots({ slots, values, onChange }: { slots: MediaSlot[]; values: Record<string, SlotMedia>; onChange: (key: string, media: SlotMedia | null) => void }) {
  const t = useT();
  // Révocation des objectURL d'aperçu à l'unmount
  const urlsRef = useRef<Record<string, string | undefined>>({});
  useEffect(() => {
    urlsRef.current = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.url]));
  }, [values]);
  useEffect(() => () => Object.values(urlsRef.current).forEach((u) => u && URL.revokeObjectURL(u)), []);

  const kindLabel = (k: MediaSlot['kind']) => (k === 'image' ? t('Image') : k === 'video' ? t('Vidéo') : t('Audio'));
  const prompttag = (s: MediaSlot) => `@${s.kind}${s.index}`;

  return (
    <div className="field">
      <label>{t('Entrées du workflow')}</label>
      <div className="hint" style={{ marginBottom: 8 }}>
        {t('Un emplacement par entrée réellement reliée dans le workflow. Remplissez-les ou laissez-les vides : un emplacement vide est délié (aucun média fantôme). Les images se citent @image1, @image2… dans le prompt.')}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {slots.map((s) => {
          const key = slotKey(s);
          const media = values[key];
          return <SlotRow key={key} slot={s} media={media} label={`${prompttag(s)} · ${s.role}`} kindLabel={kindLabel(s.kind)} onChange={(m) => onChange(key, m)} readFileDataUrl={readFileDataUrl} />;
        })}
      </div>
    </div>
  );
}

function SlotRow({ slot, media, label, kindLabel, onChange, readFileDataUrl }: { slot: MediaSlot; media?: SlotMedia; label: string; kindLabel: string; onChange: (m: SlotMedia | null) => void; readFileDataUrl: (f: File) => Promise<string> }) {
  const t = useT();
  const s = useStore();
  const [over, setOver] = useState(false);
  const accept = slot.kind === 'image' ? 'image/*' : slot.kind === 'video' ? 'video/*' : 'audio/*';

  const setFromFile = async (file: File) => {
    if (!file.type.startsWith(slot.kind + '/')) return s.toast(t('Type de fichier incorrect pour cet emplacement.'), 'info');
    if (slot.kind === 'image') {
      const dataUrl = await readFileDataUrl(file);
      onChange({ kind: 'image', dataUrl, name: file.name, ...(await measure(dataUrl)) });
    } else onChange({ kind: slot.kind, blob: file, url: URL.createObjectURL(file), name: file.name });
  };

  const accepts = (e: React.DragEvent) => {
    const ty = Array.from(e.dataTransfer.types);
    return ty.includes('Files') || (slot.kind === 'image' && ty.includes(GALLERY_IMAGE_MIME)) || (slot.kind === 'video' && ty.includes(GALLERY_VIDEO_MIME));
  };
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    // Priorité au glisser depuis la galerie DACS : on résout l'id vers l'image/vidéo COMPLÈTE.
    // (Sous Windows/Chrome, une vignette déposée arrive aussi comme un fichier « blob: » = la
    //  miniature 384 px ; il ne faut surtout pas l'utiliser à la place de la pleine résolution.)
    if (slot.kind === 'image') {
      const gid = e.dataTransfer.getData(GALLERY_IMAGE_MIME);
      if (gid) {
        const g = useStore.getState().gallery.find((x) => x.id === gid);
        const dataUrl = g ? await fullDataUrl(g.dataUrl) : null;
        if (dataUrl) onChange({ kind: 'image', dataUrl, name: g?.name || 'galerie', ...(await measure(dataUrl)) });
        return;
      }
    }
    if (slot.kind === 'video') {
      const vid = e.dataTransfer.getData(GALLERY_VIDEO_MIME);
      if (vid) {
        const blob = await videoBlob(vid);
        if (!blob) return void s.toast(t('Fichier de cette vidéo introuvable.'), 'error');
        const rec = useStore.getState().videos.find((v) => v.id === vid);
        const name = (rec?.name || 'galerie').slice(0, 40);
        onChange({ kind: 'video', blob, url: URL.createObjectURL(blob), name: /\.(mp4|webm|mov)$/i.test(name) ? name : name + '.mp4' });
        return;
      }
    }
    // Sinon : vrai fichier déposé depuis l'ordinateur
    const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith(slot.kind + '/'));
    if (f) void setFromFile(f);
  };

  return (
    <div
      className="card"
      style={{ padding: 8, outline: over ? '2px dashed var(--accent)' : undefined }}
      onDragOver={(e) => accepts(e) && (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => accepts(e) && void onDrop(e)}
    >
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <span className="badge">{label}</span>
        <span className="grow" />
        {media && (
          <button className="icon-btn sm" title={t('Délier (laisser vide)')} onClick={() => onChange(null)}>
            <Icon name="x" size={14} />
          </button>
        )}
      </div>
      <div className="row" style={{ gap: 8, alignItems: 'center', marginTop: 6 }}>
        {media ? (
          <>
            {media.kind === 'image' && <img src={media.dataUrl} alt="" style={{ height: 60, borderRadius: 6 }} />}
            {media.kind === 'video' && <video src={media.url} style={{ height: 60, borderRadius: 6 }} controls muted />}
            {media.kind === 'audio' && (
              <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                <Icon name="volume" size={16} />
                <audio src={media.url} controls style={{ height: 32 }} />
              </div>
            )}
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="ellipsis small">{media.name}</div>
              {media.kind === 'image' && media.w ? (
                Math.min(media.w, media.h || 0) < MIN_IMG_SIDE ? (
                  <div className="small" style={{ color: 'var(--danger, #c0392b)' }}>{t('{w}×{h} — trop petite (min {min} px)', { w: media.w, h: media.h || 0, min: MIN_IMG_SIDE })}</div>
                ) : (
                  <div className="hint">{t('{w}×{h} (pleine résolution)', { w: media.w, h: media.h || 0 })}</div>
                )
              ) : null}
            </div>
          </>
        ) : (
          <>
            <label className="btn small" style={{ cursor: 'pointer' }}>
              <Icon name={slot.kind === 'image' ? 'image' : slot.kind === 'video' ? 'video' : 'volume'} size={14} /> {t('Choisir…')}
              <input type="file" accept={accept} style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void setFromFile(f); }} />
            </label>
            <span className="hint grow" style={{ minWidth: 0 }}>
              {slot.kind === 'image' ? t('{k} — glissez une image de la galerie ou vide = délié', { k: kindLabel }) : slot.kind === 'video' ? t('{k} — glissez une vidéo de la galerie ou vide = délié', { k: kindLabel }) : t('{k} — vide = délié', { k: kindLabel })}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
