/**
 * Sélecteur d'images de référence (panneau Image, Studio de prompts) : ajout par fichier ou
 * glisser-déposer, réutilisation d'une image de la bibliothèque, retrait, et masque optionnel
 * (inpainting). Les images sont stockées dans IndexedDB ; seuls leurs ids sont dans les réglages.
 */
import { useRef, useState } from 'react';
import { useT } from '../i18n';
import { useStore } from '../store/store';
import { Icon } from './Icon';

interface Props {
  ids: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  /** Masque optionnel (inpainting). */
  maskId?: string;
  onMaskChange?: (id: string) => void;
  hint?: string;
}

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

export function RefImagesPicker({ ids, onChange, max = 8, maskId, onMaskChange, hint }: Props) {
  const t = useT();
  const refImages = useStore((s) => s.refImages);
  const addRefImage = useStore((s) => s.addRefImage);
  const deleteRefImage = useStore((s) => s.deleteRefImage);
  const fileRef = useRef<HTMLInputElement>(null);
  const maskRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const list = ids.filter((id) => refImages[id]);
  const library = Object.values(refImages).filter((r) => !ids.includes(r.id) && r.id !== maskId).sort((a, b) => b.createdAt - a.createdAt);

  async function addFiles(files: FileList | File[]) {
    const out = [...list];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('image/')) continue;
      if (out.length >= max) {
        useStore.getState().toast(t('Maximum {n} images de référence.', { n: max }), 'info');
        break;
      }
      out.push(addRefImage(await readImage(f), f.name));
    }
    onChange(out);
  }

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
        className="ref-images"
        data-field="ref-images"
        style={{ outline: drag ? '2px dashed var(--accent)' : undefined }}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
      >
        {list.map((id, i) => (
          <div key={id} className="ref-thumb" title={refImages[id].name}>
            <img src={refImages[id].dataUrl} alt={refImages[id].name} />
            <span className="ref-index">{t('Réf. {n}', { n: i + 1 })}</span>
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
