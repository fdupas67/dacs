/** Fenêtres de la galerie : déplacer vers…, tags, suppression (dossier, images), lecteur vidéo, ajout de vidéo. */
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { allTags, cleanTag, flattenTree, modelOf, pathOf } from '../../lib/galleryModel';
import { idb } from '../../lib/db';
import { IMG_REF, isImageRef } from '../../lib/imageStore';
import { addTags, addVideo, deleteFolder, deleteItems, deleteVideo, folderContents, removeTag, renameVideo, videoBlob } from '../../lib/galleryOps';
import { firstFrame } from '../../lib/videoFrame';
import { guardStorage } from '../../lib/storageMeter';
import { sortedProjects } from '../../lib/projects';
import { download, formatBytes } from '../../lib/util';
import type { GalleryVideo } from '../../providers/types';
import { useStore } from '../../store/store';
import { Icon } from '../Icon';
import { Modal } from '../ui';
import { projectOf } from '../../lib/projects';

/** Liste déroulante des dossiers (indentés), avec la racine « Non classées ». */
export function FolderSelect({ value, onChange, field, exclude }: { value: string | null; onChange: (v: string | null) => void; field?: string; exclude?: Set<string> }) {
  const t = useT();
  const active = useStore((s) => s.settings.activeProjectId);
  const folders = useStore((s) => s.folders).filter((f) => projectOf(f.projectId) === active);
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
      title={t('Déplacer {n} élément(s) vers…', { n: count })}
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
        <div className="hint">{t('Images et vidéos gardent leurs métadonnées.')}</div>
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

/**
 * Suppression d'éléments de la galerie (une image, une vidéo ou un lot mêlant les deux).
 * Les vidéos sont autonomes : supprimer une image ne supprime aucune vidéo.
 */
export function DeleteImagesModal({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone?: () => void }) {
  const t = useT();
  const { gallery, videos } = useStore();
  const set = new Set(ids);
  const imgs = gallery.filter((g) => set.has(g.id));
  const vids = videos.filter((v) => set.has(v.id));
  const n = imgs.length + vids.length;
  const run = async () => {
    const r = await deleteItems(ids);
    useStore.getState().toast(t('{i} image(s) et {v} vidéo(s) supprimée(s)', { i: r.images, v: r.videos }), 'info');
    onDone?.();
    onClose();
  };
  const names = [...imgs.map((g) => g.name || g.prompt.slice(0, 40)), ...vids.map((v) => v.name || v.prompt.slice(0, 40) || t('Vidéo'))].slice(0, 3);
  return (
    <Modal
      title={t('Supprimer {n} élément(s) ?', { n })}
      icon="trash"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button className="btn danger" onClick={run} data-action="delete-confirm">
            <Icon name="trash" size={14} /> {t('Supprimer {n} élément(s)', { n })}
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        {t('Suppression définitive de {i} image(s) et {v} vidéo(s)', { i: imgs.length, v: vids.length })}
        {names.length ? ` : ${names.join(' · ')}${n > 3 ? '…' : ''}` : ''}.
      </p>
    </Modal>
  );
}

/** Élément dont on affiche les informations. */
export type InfoTarget = { kind: 'image' | 'video'; id: string };

/** Réglages d'image affichés (clé de params → libellé), dans cet ordre. */
const IMAGE_PARAMS: [string, string][] = [
  ['steps', 'Étapes (steps)'],
  ['cfg', 'CFG / guidance'],
  ['sampler', 'Échantillonneur'],
  ['ratio', 'Ratio'],
  ['size', 'Taille demandée'],
  ['count', 'Nombre d’images'],
  ['quality', 'Qualité'],
  ['style', 'Style'],
  ['background', 'Fond'],
  ['inputFidelity', 'Fidélité à la référence'],
];

/**
 * Panneau « Infos » : toutes les métadonnées d'une image ou d'une vidéo de la galerie
 * (communes, puis propres au type), en lecture seule.
 */
export function InfoModal({ target, onClose }: { target: InfoTarget; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const lang = s.settings.behavior.language;
  const img = target.kind === 'image' ? s.gallery.find((g) => g.id === target.id) : undefined;
  const vid = target.kind === 'video' ? s.videos.find((v) => v.id === target.id) : undefined;
  // Taille et dimensions réelles du fichier image (relu une fois)
  const [file, setFile] = useState<{ size: number; width: number; height: number } | null>(null);
  useEffect(() => {
    if (!img) return;
    let live = true;
    (async () => {
      const blob = isImageRef(img.dataUrl) ? await idb.get<Blob>('blobs', img.dataUrl.slice(IMG_REF.length)).catch(() => undefined) : await fetch(img.dataUrl).then((r) => r.blob()).catch(() => undefined);
      if (!blob || !live) return;
      let width = 0;
      let height = 0;
      try {
        const bmp = await createImageBitmap(blob);
        width = bmp.width;
        height = bmp.height;
        bmp.close();
      } catch {
        /* dimensions lues dans les réglages */
      }
      if (live) setFile({ size: blob.size, width, height });
    })();
    return () => {
      live = false;
    };
  }, [img?.dataUrl]);
  useEffect(() => {
    if (!img && !vid) onClose();
  }, [img, vid, onClose]);
  if (!img && !vid) return null;

  const dash = '—';
  const fmtDate = (ms: number) => (ms ? new Date(ms).toLocaleString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : dash);
  const folderId = (img || vid)!.folderId;
  const tags = (img || vid)!.tags || [];
  const rows: [string, React.ReactNode][] = [];
  const add = (label: string, value: unknown) => rows.push([t(label), value === undefined || value === null || value === '' ? dash : (value as React.ReactNode)]);

  // ---- Commun
  add('Nom', (img || vid)!.name || t('sans nom'));
  add('Type', img ? t('Image') : t('Vidéo'));
  add('Créé le', fmtDate((img || vid)!.createdAt));
  add('Dossier', folderId ? folderPathLabel(folderId, s.folders) : t('Non classées'));
  add('Tags', tags.length ? tags.map((x) => '#' + x).join(' ') : dash);
  if (img) {
    const p = (img.params || {}) as unknown as Record<string, unknown>;
    const w = file?.width || Number(p.width) || 0;
    const h = file?.height || Number(p.height) || 0;
    add('Taille du fichier', file ? formatBytes(file.size) : t('lecture…'));
    add('Dimensions', w && h ? `${w} × ${h}` : dash);
    // ---- Image
    add('Prompt', <span className="info-long">{img.prompt || dash}</span>);
    add('Prompt négatif', <span className="info-long">{String(p.negativePrompt || '') || dash}</span>);
    add('Modèle', modelOf(img));
    add('Fournisseur', img.providerName);
    add('Graine (seed)', img.seed ?? (p.seed as number | null | undefined));
    if (img.workflowName) add('Workflow ComfyUI', img.workflowName);
    for (const [k, label] of IMAGE_PARAMS) if (p[k] !== undefined && p[k] !== null && p[k] !== '') add(label, String(p[k]));
    const refs = Array.isArray(p.refImageIds) ? p.refImageIds.length : 0;
    if (refs) add('Images de référence', refs);
  } else if (vid) {
    const st = (vid.settings || {}) as Record<string, unknown>;
    add('Taille du fichier', vid.size ? formatBytes(vid.size) : dash);
    add('Dimensions', vid.width && vid.height ? `${vid.width} × ${vid.height}` : dash);
    // ---- Vidéo
    add('Prompt', <span className="info-long">{vid.prompt || dash}</span>);
    add('Modèle', vid.model);
    add('Fournisseur', vid.providerName || (vid.model.includes(' / ') ? vid.model.split(' / ')[0] : ''));
    add('Graine (seed)', vid.seed);
    add('Durée', vid.duration ? t('{n} s', { n: Math.round(vid.duration * 10) / 10 }) : dash);
    add('Résolution', (st.resolution as string) || (vid.height ? `${vid.height}p` : ''));
    add('Ratio', st.ratio === 'adaptive' ? t('Adaptatif') : (st.ratio as string));
    add('Audio', st.audio === true ? t('activé') : st.audio === false ? t('désactivé') : dash);
    add('Format', vid.mimeType);
    if (Object.keys(st).length) add('Réglages', <span className="mono small info-long">{JSON.stringify(st, null, 1)}</span>);
  }

  return (
    <Modal
      title={(img || vid)!.name || t('Informations')}
      icon="info"
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose} data-action="info-close">
          {t('Fermer')}
        </button>
      }
    >
      <dl className="video-meta info-meta" data-field="item-info" data-kind={target.kind}>
        {rows.map(([label, value]) => (
          <div key={label} className="info-row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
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
  const [info, setInfo] = useState(false);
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
  const img = v.imageId ? s.gallery.find((g) => g.id === v.imageId) : undefined;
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
        {v.imageId && (
          <>
            <dt>{t('Image d’origine')}</dt>
            <dd>{img ? img.name || img.prompt.slice(0, 80) : t('image supprimée')}</dd>
          </>
        )}
        {Object.keys(v.settings || {}).length > 0 && (
          <>
            <dt>{t('Réglages')}</dt>
            <dd className="mono small">{JSON.stringify(v.settings)}</dd>
          </>
        )}
      </dl>
      <div className="row wrap" style={{ marginTop: 10 }}>
        <button className="btn small" onClick={() => setInfo(true)} data-action="player-info">
          <Icon name="info" size={14} /> {t('Infos')}
        </button>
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
      {info && <InfoModal target={{ kind: 'video', id: v.id }} onClose={() => setInfo(false)} />}
    </Modal>
  );
}

/** Bouton caché « Importer une vidéo » (fichier mp4 / webm existant), rangée comme vidéo autonome dans un dossier. */
export function useAddVideo() {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<string | null | undefined>(undefined);
  /** `folderId` : dossier d'arrivée (null = racine). */
  const pick = (folderId: string | null) => {
    target.current = folderId;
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
        const folderId = target.current ?? null;
        if (!f) return;
        if (!(await guardStorage(t('ajouter une vidéo')))) return;
        try {
          const poster = await firstFrame(f).then((x) => x.dataUrl).catch(() => undefined);
          await addVideo(f, { name: f.name.replace(/\.[^.]+$/, ''), mimeType: f.type || undefined, model: '', prompt: '', settings: { source: 'fichier importé' }, poster }, folderId);
          useStore.getState().toast(t('Vidéo importée dans la galerie'), 'success');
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


/** Choix du projet de destination pour déplacer des images/vidéos (dossiers propres à chaque projet). */
export function MoveToProjectModal({ count, currentProject, onMove, onClose }: { count: number; currentProject: string; onMove: (projectId: string) => void; onClose: () => void }) {
  const t = useT();
  const projects = sortedProjects(useStore((s) => s.settings.projects)).filter((p) => p.id !== currentProject);
  const [target, setTarget] = useState<string>(projects[0]?.id || '');
  return (
    <Modal
      title={t('Déplacer {n} élément(s) vers un projet…', { n: count })}
      icon="folder"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button className="btn primary" disabled={!projects.length || !target} onClick={() => onMove(target)} data-action="move-project-confirm">
            <Icon name="check" size={14} /> {t('Déplacer')}
          </button>
        </>
      }
    >
      {projects.length ? (
        <div className="field">
          <label>{t('Projet de destination')}</label>
          <select className="select" value={target} onChange={(e) => setTarget(e.target.value)} data-field="move-project-target">
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="hint">{t('Les éléments sont remis à la racine (« Non classées ») du projet cible : les dossiers sont propres à chaque projet.')}</div>
        </div>
      ) : (
        <div className="hint">{t('Aucun autre projet. Créez-en un depuis le sélecteur de projet, en haut de la barre latérale.')}</div>
      )}
    </Modal>
  );
}
