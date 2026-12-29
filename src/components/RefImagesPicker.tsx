/**
 * Sélecteur d'images de référence (panneau Image, Studio de prompts) : ajout par fichier ou
 * glisser-déposer, réutilisation d'une image de la bibliothèque, retrait, et masque optionnel
 * (inpainting). Les images sont stockées dans IndexedDB ; seuls leurs ids sont dans les réglages.
 *
 * Options du panneau Vidéo (absentes ailleurs, où rien ne change) :
 * - `numbered` : chaque vignette affiche son nom d'insertion « @image1 », « @image2 »… et peut être
 *   réordonnée par glisser-déposer ;
 * - `galleryDrop` : la zone accepte aussi les images glissées depuis la galerie du même écran.
 */
import { useRef, useState } from 'react';
import { useT } from '../i18n';
import { fullDataUrl } from '../lib/thumbs';
import { GALLERY_IMAGE_MIME } from './gallery/dnd';
import { useStore } from '../store/store';
import { refVisibleIn } from '../lib/projects';
import type { RefCategory } from '../providers/types';
import { Icon } from './Icon';

interface Props {
  ids: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  /** Masque optionnel (inpainting). */
  maskId?: string;
  onMaskChange?: (id: string) => void;
  hint?: string;
  /** Affiche « @image1 », « @image2 »… sur les vignettes (ordre des ids) et permet de les réordonner. */
  numbered?: boolean;
  /** Accepte aussi les images glissées depuis la galerie (type « application/x-dacs-gallery-image »). */
  galleryDrop?: boolean;
  /** Appelé avec l'id de l'image de galerie d'origine quand une référence est déposée depuis la galerie. */
  onGalleryAdd?: (galleryId: string) => void;
  /** Catégorie de bibliothèque (Storyboard) : les images ajoutées ici la reçoivent, et la liste « réutiliser » ne montre que cette catégorie (+ les images non classées). */
  category?: RefCategory;
  /**
   * Décalage ajouté au numéro affiché sur chaque vignette (Storyboard : plusieurs sélecteurs à la
   * suite — Personnages, Lieux, Objets — partagent une seule numérotation « Réf. N », celle
   * utilisée dans le prompt composé automatiquement, pour que ce que Franck voit corresponde
   * exactement à ce que le modèle reçoit.
   */
  indexOffset?: number;
}

/** Type de glisser-déposer interne : réordonner les références entre elles. */
const REF_MIME = 'application/x-dacs-ref-image';

/** Lit un fichier image en data URL, réduit si très grand (côté max 2048 px). */
async function readImage(file: File): Promise<string> {
  const url = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 2048 / Math.max(img.width, img.height));
      if (k >= 1) return res(url);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      // PNG conservé (transparence utile pour les masques)
      res(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.92));
    };
    img.onerror = () => res(url);
    img.src = url;
  });
}

export function RefImagesPicker({ ids, onChange, max = 8, maskId, onMaskChange, hint, numbered = false, galleryDrop = false, onGalleryAdd, category, indexOffset = 0 }: Props) {
  const t = useT();
  const refImages = useStore((s) => s.refImages);
  const activeProject = useStore((s) => s.settings.activeProjectId);
  const addRefImage = useStore((s) => s.addRefImage);
  const deleteRefImage = useStore((s) => s.deleteRefImage);
  const fileRef = useRef<HTMLInputElement>(null);
  const maskRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const list = ids.filter((id) => refImages[id]);
  // Pool proposé : références du projet actif + références « Communes »
  const library = Object.values(refImages)
    .filter((r) => !ids.includes(r.id) && r.id !== maskId)
    .filter((r) => !category || !r.category || r.category === category)
    .filter((r) => refVisibleIn(r.projectId, activeProject))
    .sort((a, b) => b.createdAt - a.createdAt);

  async function addFiles(files: FileList | File[]) {
    const out = [...list];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('image/')) continue;
      if (out.length >= max) {
        useStore.getState().toast(t('Maximum {n} images de référence.', { n: max }), 'info');
        break;
      }
      out.push(addRefImage(await readImage(f), f.name, category));
    }
    onChange(out);
  }

  /** Image de la galerie déposée : relue en entier (fichier stocké à part si besoin) puis ajoutée. */
  async function addFromGallery(galleryId: string) {
    const st = useStore.getState();
    const g = st.gallery.find((x) => x.id === galleryId);
    if (!g) return;
    if (list.length >= max) return st.toast(t('Maximum {n} images de référence.', { n: max }), 'info');
    const dataUrl = await fullDataUrl(g.dataUrl);
    if (!dataUrl) return st.toast(t('Fichier de cette image introuvable.'), 'error');
    onChange([...list, addRefImage(dataUrl, `galerie-${(g.name || g.prompt || g.id).slice(0, 30)}`, category)]);
    onGalleryAdd?.(g.id);
  }

  /** Réordonne : la référence déplacée prend la place de `beforeId` (ou va à la fin). */
  const move = (id: string, beforeId: string | null) => {
    if (id === beforeId || !list.includes(id)) return;
    const rest = list.filter((x) => x !== id);
    const at = beforeId ? rest.indexOf(beforeId) : -1;
    onChange(at < 0 ? [...rest, id] : [...rest.slice(0, at), id, ...rest.slice(at)]);
  };

  /** Le panneau Vidéo n'éclaire la zone que pour un élément qu'elle accepte. */
  const accepts = (e: React.DragEvent) => {
    const types = Array.from(e.dataTransfer.types);
    return types.includes('Files') || types.includes(GALLERY_IMAGE_MIME) || (numbered && types.includes(REF_MIME));
  };

  const remove = (id: string) => {
    onChange(list.filter((x) => x !== id));
    // Nettoyage de la bibliothèque si l'image n'est plus utilisée nulle part
    setTimeout(() => deleteRefImage(id), 0);
  };

  return (
    <div className="field">
      <label>
        {t('Images de référence')} {list.length > 0 && <span className="badge">{list.length}</span>}
      </label>
      <div
        className={`ref-images ${galleryDrop && drag ? 'drop-ok' : ''}`}
        data-field="ref-images"
        style={{ outline: drag && !galleryDrop ? '2px dashed var(--accent)' : undefined }}
        onDragOver={(e) => {
          if (galleryDrop && !accepts(e)) return;
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={(e) => {
          // Quitter une vignette vers la zone elle-même ne compte pas comme une sortie
          if (galleryDrop && e.currentTarget.contains(e.relatedTarget as Node)) return;
          setDrag(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (galleryDrop) {
            const gid = e.dataTransfer.getData(GALLERY_IMAGE_MIME);
            if (gid) return void addFromGallery(gid);
          }
          if (numbered) {
            const rid = e.dataTransfer.getData(REF_MIME);
            if (rid) return move(rid, null);
          }
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
      >
        {list.map((id, i) => (
          <div
            key={id}
            className="ref-thumb"
            title={refImages[id].name}
            data-ref={numbered ? `image${i + 1 + indexOffset}` : undefined}
            draggable={numbered || undefined}
            onDragStart={numbered ? (e) => (e.dataTransfer.setData(REF_MIME, id), (e.dataTransfer.effectAllowed = 'move')) : undefined}
            onDrop={
              numbered
                ? (e) => {
                    const rid = e.dataTransfer.getData(REF_MIME);
                    if (!rid) return; // fichier ou image de galerie : géré par la zone
                    e.preventDefault();
                    e.stopPropagation();
                    setDrag(false);
                    move(rid, id);
                  }
                : undefined
            }
          >
            <img src={refImages[id].dataUrl} alt={refImages[id].name} draggable={numbered ? false : undefined} />
            {numbered ? <span className="ref-index ref-mention">@image{i + 1 + indexOffset}</span> : <span className="ref-index">{t('Réf. {n}', { n: i + 1 + indexOffset })}</span>}
            <button className="remove-x" aria-label={t('Retirer')} onClick={() => remove(id)}>
              <Icon name="x" size={11} />
            </button>
          </div>
        ))}
        {list.length < max && (
          <button className="ref-add" onClick={() => fileRef.current?.click()} title={t('Ajouter des images (ou glisser-déposer)')}>
            <Icon name="plus" size={18} />
            <span>{t('Ajouter')}</span>
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden data-field="ref-file" onChange={(e) => (e.target.files && addFiles(e.target.files), (e.target.value = ''))} />
      </div>
      {library.length > 0 && list.length < max && (
        <select className="select" style={{ marginTop: 6 }} value="" onChange={(e) => e.target.value && onChange([...list, e.target.value])}>
          <option value="">{t('Réutiliser une image de la bibliothèque…')}</option>
          {library.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      )}
      {hint && <div className="hint">{hint}</div>}

      {onMaskChange && (
        <div style={{ marginTop: 8 }}>
          <div className="row small" style={{ gap: 8 }}>
            <span className="field-label" style={{ margin: 0 }}>
              {t('Masque (optionnel, inpainting)')}
            </span>
            {maskId && refImages[maskId] ? (
              <>
                <img src={refImages[maskId].dataUrl} alt="" style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--border)' }} />
                <button
                  className="btn small ghost"
                  onClick={() => {
                    const id = maskId;
                    onMaskChange('');
                    setTimeout(() => deleteRefImage(id), 0);
                  }}
                >
                  <Icon name="x" size={12} /> {t('Retirer')}
                </button>
              </>
            ) : (
              <button className="btn small" onClick={() => maskRef.current?.click()}>
                <Icon name="upload" size={12} /> {t('Choisir un masque…')}
              </button>
            )}
            <input
              ref={maskRef}
              type="file"
              accept="image/png"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) onMaskChange(addRefImage(await readImage(f), `masque-${f.name}`));
              }}
            />
          </div>
          <div className="hint">{t('PNG de la même taille que la 1re référence ; les zones transparentes seront régénérées.')}</div>
        </div>
      )}
    </div>
  );
}
