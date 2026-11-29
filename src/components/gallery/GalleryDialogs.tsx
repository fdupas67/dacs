/** Fenêtres de la galerie : déplacer vers…, tags, suppression (dossier, images), lecteur vidéo, ajout de vidéo. */
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { allTags, cleanTag, flattenTree, pathOf } from '../../lib/galleryModel';
import { addTags, attachVideoToImage, deleteFolder, deleteImages, deleteVideo, folderContents, removeTag, renameVideo, videoBlob } from '../../lib/galleryOps';
import { guardStorage } from '../../lib/storageMeter';
import { download, formatBytes } from '../../lib/util';
import type { GalleryVideo } from '../../providers/types';
import { useStore } from '../../store/store';
import { Icon } from '../Icon';
import { Modal } from '../ui';

/** Liste déroulante des dossiers (indentés), avec la racine « Non classées ». */
export function FolderSelect({ value, onChange, field, exclude }: { value: string | null; onChange: (v: string | null) => void; field?: string; exclude?: Set<string> }) {
  const t = useT();
  const folders = useStore((s) => s.folders);
  return (
    <select className="select" value={value || ''} onChange={(e) => onChange(e.target.value || null)} data-field={field}>
      <option value="">{t('Non classées (racine)')}</option>
      {flattenTree(folders).map(({ folder: f, depth }) =>
        exclude?.has(f.id) ? null : (
          <option key={f.id} value={f.id}>
            {'   '.repeat(depth) + (depth ? '└ ' : '') + f.name}
          </option>
        ),
      )}
    </select>
  );
}

export function MoveToModal({ count, initial, onMove, onClose }: { count: number; initial: string | null; onMove: (folderId: string | null) => void; onClose: () => void }) {
  const t = useT();
  const [target, setTarget] = useState<string | null>(initial);
  return (
    <Modal
      title={t('Déplacer {n} image(s) vers…', { n: count })}
      icon="move"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button className="btn primary" onClick={() => onMove(target)} data-action="move-confirm">
            <Icon name="check" size={14} /> {t('Déplacer')}
          </button>
        </>
      }
    >
      <div className="field">
        <label>{t('Dossier de destination')}</label>
        <FolderSelect value={target} onChange={setTarget} field="move-target" />
        <div className="hint">{t('Les images gardent leurs métadonnées ; leurs vidéos les suivent.')}</div>
      </div>
    </Modal>
  );
}

export function TagsModal({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const t = useT();
  const gallery = useStore((s) => s.gallery);
  const [text, setText] = useState('');
  const sel = gallery.filter((g) => ids.includes(g.id));
  const present = [...new Set(sel.flatMap((g) => g.tags || []))].sort();
  const suggestions = allTags(gallery).filter((x) => !present.includes(x));
  const add = async () => {
    const tags = text.split(',').map(cleanTag).filter(Boolean);
    if (!tags.length) return;
    await addTags(ids, tags);
    setText('');
  };
  return (
    <Modal title={t('Tags de {n} image(s)', { n: ids.length })} icon="tag" onClose={onClose} footer={<button className="btn primary" onClick={onClose}>{t('Terminé')}</button>}>
      <div className="field">
        <label>{t('Ajouter des tags (séparés par des virgules)')}</label>
        <div className="row">
          <input
            className="input grow"
            list="gallery-tag-list"
            value={text}
            autoFocus
            placeholder={t('ex. nuit, extérieur, personnage A')}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            data-field="tag-input"
          />
          <datalist id="gallery-tag-list">
            {suggestions.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
          <button className="btn" onClick={add} disabled={!text.trim()} data-action="tag-add">
            <Icon name="plus" size={14} /> {t('Ajouter')}
          </button>
        </div>
      </div>
      {suggestions.length > 0 && (
        <div className="tag-chips" style={{ marginBottom: 10 }}>
          {suggestions.slice(0, 16).map((x) => (
            <button key={x} className="tag-chip ghost" onClick={() => addTags(ids, [x])} title={t('Ajouter ce tag')}>
              + {x}
            </button>
          ))}
        </div>
      )}
      <div className="field">
        <label>{t('Tags présents')}</label>
        {present.length ? (
          <div className="tag-chips">
            {present.map((x) => (
              <span key={x} className="tag-chip">
                {x}
                <span className="hint">{sel.filter((g) => g.tags?.includes(x)).length}/{sel.length}</span>
                <button className="icon-btn sm" title={t('Retirer ce tag')} onClick={() => removeTag(ids, x)}>
                  <Icon name="x" size={11} />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <div className="hint">{t('Aucun tag.')}</div>
        )}
      </div>
    </Modal>
  );
}

/** Suppression d'un dossier : déplacer le contenu vers le parent (par défaut) ou tout supprimer (confirmation explicite). */
export function DeleteFolderModal({ folderId, onClose }: { folderId: string; onClose: () => void }) {
  const t = useT();
  const folders = useStore((s) => s.folders);
  const f = folders.find((x) => x.id === folderId);
  const [mode, setMode] = useState<'move' | 'all'>('move');
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!f) return null;
  const c = folderContents(folderId);
  const parent = f.parentId ? folders.find((x) => x.id === f.parentId)?.name : null;
  const empty = !c.images && !c.subfolders;
  return (
    <Modal
      title={t('Supprimer le dossier « {name} »', { name: f.name })}
      icon="trash"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button
            className="btn danger"
            disabled={busy || (mode === 'all' && !empty && !sure)}
            data-action="folder-delete-confirm"
            onClick={async () => {
              setBusy(true);
              await deleteFolder(folderId, empty ? 'move' : mode);
              useStore.getState().toast(mode === 'all' && !empty ? t('Dossier et contenu supprimés') : t('Dossier supprimé, contenu conservé'), 'success');
              onClose();
            }}
          >
            <Icon name="trash" size={14} /> {t('Supprimer le dossier')}
          </button>
        </>
      }
    >
      {empty ? (
        <p style={{ marginTop: 0 }}>{t('Ce dossier est vide.')}</p>
      ) : (
        <>
          <p style={{ marginTop: 0 }}>{t('Il contient {i} image(s), {v} vidéo(s) et {f} sous-dossier(s).', { i: c.images, v: c.videos, f: c.subfolders })}</p>
          <label className="radio-row">
            <input type="radio" checked={mode === 'move'} onChange={() => setMode('move')} data-field="folder-delete-move" />
            <span>
              <strong>{t('Déplacer le contenu vers le dossier parent')}</strong>
              <span className="hint"> — {parent ? `« ${parent} »` : t('« Non classées »')}</span>
            </span>
          </label>
          <label className="radio-row">
            <input type="radio" checked={mode === 'all'} onChange={() => setMode('all')} data-field="folder-delete-all" />
            <span>
              <strong style={{ color: 'var(--danger)' }}>{t('Tout supprimer')}</strong>
              <span className="hint"> — {t('le dossier, ses sous-dossiers, leurs images et leurs vidéos')}</span>
            </span>
          </label>
          {mode === 'all' && (
            <label className="row small danger-confirm">
              <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} data-field="folder-delete-sure" />
              {t('Je confirme la suppression définitive de {i} image(s) et {v} vidéo(s).', { i: c.images, v: c.videos })}
            </label>
          )}
        </>
      )}
    </Modal>
  );
}

/** Suppression d'images (une ou un lot), avec la question des vidéos rattachées. */
export function DeleteImagesModal({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone?: () => void }) {
  const t = useT();
  const { gallery, videos } = useStore();
  const set = new Set(ids);
  const nVideos = videos.filter((v) => set.has(v.imageId)).length;
  const run = async (withVideos: boolean) => {
    await deleteImages(ids, withVideos);
    useStore.getState().toast(t('{n} image(s) supprimée(s)', { n: ids.length }) + (nVideos ? ' · ' + (withVideos ? t('vidéos supprimées') : t('vidéos conservées')) : ''), 'info');
    onDone?.();
    onClose();
  };
  const names = gallery.filter((g) => set.has(g.id)).slice(0, 3).map((g) => g.name || g.prompt.slice(0, 40));
  return (
    <Modal
      title={t('Supprimer {n} image(s) ?', { n: ids.length })}
      icon="trash"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          {nVideos ? (
            <>
              <button className="btn" onClick={() => run(false)} data-action="delete-keep-videos">
                {t('Supprimer, garder les vidéos')}
              </button>
              <button className="btn danger" onClick={() => run(true)} data-action="delete-with-videos">
                {t('Supprimer avec les vidéos')}
              </button>
            </>
          ) : (
            <button className="btn danger" onClick={() => run(false)} data-action="delete-confirm">
              <Icon name="trash" size={14} /> {t('Supprimer {n} image(s)', { n: ids.length })}
            </button>
          )}
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        {t('Suppression définitive de {n} image(s)', { n: ids.length })}
        {names.length ? ` : ${names.join(' · ')}${ids.length > 3 ? '…' : ''}` : ''}.
      </p>
      {nVideos > 0 && <p className="warn-text">{t('{v} vidéo(s) sont rattachées à ces images. Les supprimer aussi ?', { v: nVideos })}</p>}
    </Modal>
  );
}

const fmtDuration = (s: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '—');

/** Lecteur vidéo intégré (lecture, pause, plein écran) avec les métadonnées. */
export function VideoPlayerModal({ videoIds, start = 0, onClose, onAdd }: { videoIds: string[]; start?: number; onClose: () => void; onAdd?: () => void }) {
  const t = useT();
  const s = useStore();
  const list = videoIds.map((id) => s.videos.find((v) => v.id === id)).filter(Boolean) as GalleryVideo[];
  const [idx, setIdx] = useState(Math.min(start, Math.max(0, list.length - 1)));
  const [url, setUrl] = useState<string | null>(null);
  const v = list[idx];
  useEffect(() => {
    if (!v) return;
    let u: string | null = null;
    let live = true;
    videoBlob(v.id).then((b) => {
      if (!live || !b) return;
      u = URL.createObjectURL(b);
      setUrl(u);
    });
    return () => {
      live = false;
      if (u) URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [v?.id]);
  useEffect(() => {
    if (!list.length) onClose();
  }, [list.length, onClose]);
  if (!v) return null;
  const img = s.gallery.find((g) => g.id === v.imageId);
  return (
    <Modal title={v.name || t('Vidéo')} icon="video" wide onClose={onClose}>
      {list.length > 1 && (
        <div className="segmented" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
          {list.map((x, i) => (
            <button key={x.id} className={i === idx ? 'on' : ''} onClick={() => setIdx(i)}>
              {x.name || t('Vidéo {n}', { n: i + 1 })}
            </button>
          ))}
        </div>
      )}
      <div className="video-stage">{url ? <video key={url} src={url} controls autoPlay playsInline data-field="video-player" /> : <Icon name="loader" className="spin" />}</div>
      <dl className="video-meta">
        <dt>{t('Modèle')}</dt>
        <dd>{v.model || '—'}</dd>
        <dt>{t('Prompt')}</dt>
        <dd>{v.prompt || '—'}</dd>
        <dt>{t('Durée')}</dt>
        <dd>{fmtDuration(v.duration)}</dd>
        <dt>{t('Seed')}</dt>
        <dd>{v.seed ?? '—'}</dd>
        <dt>{t('Dimensions')}</dt>
        <dd>{v.width && v.height ? `${v.width} × ${v.height}` : '—'}</dd>
        <dt>{t('Fichier')}</dt>
        <dd>
          {v.mimeType} · {formatBytes(v.size || 0)} · {new Date(v.createdAt).toLocaleString()}
        </dd>
        <dt>{t('Image source')}</dt>
        <dd>{img ? img.name || img.prompt.slice(0, 80) : t('image supprimée')}</dd>
        {Object.keys(v.settings || {}).length > 0 && (
          <>
            <dt>{t('Réglages')}</dt>
            <dd className="mono small">{JSON.stringify(v.settings)}</dd>
          </>
        )}
      </dl>
      <div className="row wrap" style={{ marginTop: 10 }}>
        <button className="btn small" onClick={async () => (await videoBlob(v.id).then((b) => b && download(`${v.name || v.id}.${v.mimeType.includes('webm') ? 'webm' : 'mp4'}`, b, v.mimeType)))}>
          <Icon name="download" size={14} /> {t('Télécharger')}
        </button>
        <button
          className="btn small"
          onClick={async () => {
            const n = await s.ask(t('Nom de la vidéo'), v.name);
            if (n !== null) renameVideo(v.id, n);
          }}
        >
          <Icon name="edit" size={14} /> {t('Renommer')}
        </button>
        {onAdd && (
          <button className="btn small" onClick={onAdd}>
            <Icon name="plus" size={14} /> {t('Ajouter une vidéo à cette image')}
          </button>
        )}
        <span className="grow" />
        <button
          className="btn small danger"
          onClick={async () => {
            if (!(await s.confirm(t('Supprimer la vidéo « {n} » ?', { n: v.name || t('sans nom') }), true))) return;
            await deleteVideo(v.id);
            setIdx(0);
          }}
        >
          <Icon name="trash" size={14} /> {t('Supprimer la vidéo')}
        </button>
      </div>
    </Modal>
  );
}

/** Bouton caché « Ajouter une vidéo à cette image » (fichier mp4 / webm existant). */
export function useAddVideo() {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);
  const pick = (imageId: string) => {
    target.current = imageId;
    input.current?.click();
  };
  const element = (
    <input
      ref={input}
      type="file"
      accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
      hidden
      data-field="video-file"
      onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        const id = target.current;
        if (!f || !id) return;
        if (!(await guardStorage(t('ajouter une vidéo')))) return;
        try {
          await attachVideoToImage(id, f, { name: f.name.replace(/\.[^.]+$/, ''), mimeType: f.type || undefined, model: '', prompt: '', settings: { source: 'fichier importé' } });
          useStore.getState().toast(t('Vidéo ajoutée à l’image'), 'success');
        } catch (err) {
          useStore.getState().toast(t('Ajout impossible : ') + (err as Error).message, 'error');
        }
      }}
    />
  );
  return { pick, element };
}

/** Chemin lisible d'un dossier (« Histoire A › Images › Scène 1 »). */
export function folderPathLabel(folderId: string | null | undefined, folders = useStore.getState().folders) {
  return folderId ? pathOf(folders, folderId).map((f) => f.name).join(' › ') : '';
}
