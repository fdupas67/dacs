/**
 * Galerie de projet : dossiers (panneau latéral), fil d'Ariane, recherche et filtres, tri,
 * sélection multiple (case, Ctrl/Cmd+clic, Maj+clic, tout), glisser-déposer (déplacer, réordonner),
 * actions groupées. Depuis la v0.10, les vidéos sont des éléments AUTONOMES : elles s'affichent
 * comme des vignettes à part entière (poster, ▶, durée), mêlées aux images dans les mêmes dossiers.
 * Les 7 actions sous chaque image sont inchangées ; les autres sont dans le menu « … » de la vignette.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { ALL, NO_FILTERS, UNFILED, allTags, filterImages, filterVideos, modelOf, pathOf, rangeBetween, sortEntries, type FolderView, type GalleryFilters, type MediaType } from '../../lib/galleryModel';
import { moveItems, moveItemsToProject, renameImage, renameVideo, reorderItems, setSortOf, setVideoPoster, sortOf, videoBlob } from '../../lib/galleryOps';
import { useGalleryUi } from '../../lib/galleryUi';
import { fullDataUrl, fullObjectUrl } from '../../lib/thumbs';
import { copyText, download, downloadDataUrl } from '../../lib/util';
import { firstFrame, lastFrame } from '../../lib/videoFrame';
import { MAX_VIDEO_REFS } from '../../providers/video/params';
import type { GalleryImage, GallerySort, GalleryVideo } from '../../providers/types';
import { useStore } from '../../store/store';
import { projectOf } from '../../lib/projects';
import { Icon } from '../Icon';
import { Lightbox, MenuButton, Segmented, type MenuItem } from '../ui';
import { GALLERY_VIDEO_MIME, drag } from './dnd';
import { FolderTree } from './FolderTree';
import { DeleteFolderModal, DeleteImagesModal, InfoModal, MoveToModal, MoveToProjectModal, TagsModal, VideoPlayerModal, folderPathLabel, useAddVideo, type InfoTarget } from './GalleryDialogs';
import { GalleryThumb } from './GalleryThumb';
import { HelpTip } from '../HelpTip';

export interface GalleryActions {
  /** 2) utiliser comme image de référence (reçoit l'image complète). */
  asReference: (g: GalleryImage, dataUrl: string) => void;
  /** 3) réutiliser le prompt et les réglages. */
  reuse: (g: GalleryImage) => void;
  /** 5) utiliser l'image dans le chat (reçoit l'image complète). */
  sendToChat: (g: GalleryImage, dataUrl: string) => void;
}

/** Durée lisible d'une vidéo (« 0:05 »). */
export const fmtClock = (s: number) => `${Math.floor((s || 0) / 60)}:${String(Math.round((s || 0) % 60)).padStart(2, '0')}`;

/** `dragToRefs` : les miniatures peuvent aussi être glissées vers les images de référence (panneau Vidéo). */
export function GalleryPanel({ actions, dragToRefs = false }: { actions: GalleryActions; dragToRefs?: boolean }) {
  const t = useT();
  const s = useStore();
  const active = s.settings.activeProjectId;
  // Filtrage par projet actif : une entité sans projectId appartient au projet « Général »
  const gallery = useMemo(() => s.gallery.filter((g) => projectOf(g.projectId) === active), [s.gallery, active]);
  const folders = useMemo(() => s.folders.filter((f) => projectOf(f.projectId) === active), [s.folders, active]);
  const videos = useMemo(() => s.videos.filter((v) => projectOf(v.projectId) === active), [s.videos, active]);
  const view = s.galleryView;
  const openExport = useGalleryUi((x) => x.openExport);
  const setImportOpen = useGalleryUi((x) => x.setImportOpen);
  const [filters, setFilters] = useState<GalleryFilters>(NO_FILTERS);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  /** Image affichée en grand (pour son bouton « Infos »). */
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [info, setInfo] = useState<InfoTarget | null>(null);
  const [moveIds, setMoveIds] = useState<string[] | null>(null);
  const [moveProjectIds, setMoveProjectIds] = useState<string[] | null>(null);
  const [tagIds, setTagIds] = useState<string[] | null>(null);
  const [delIds, setDelIds] = useState<string[] | null>(null);
  const [delFolder, setDelFolder] = useState<string | null>(null);
  const [player, setPlayer] = useState<{ ids: string[]; start: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  const [treeOpen, setTreeOpen] = useState(() => {
    try {
      const v = localStorage.getItem('dacs:gallery-tree');
      return v ? v === '1' : window.innerWidth > 900;
    } catch {
      return true;
    }
  });
  const addVideo = useAddVideo();

  const setView = (v: FolderView) => {
    useStore.setState({ galleryView: v });
    setSelected(new Set());
    if (window.innerWidth <= 700) setTreeOpen(false);
  };
  // Dossier supprimé ailleurs : retour à « Toutes les images »
  useEffect(() => {
    if (view !== ALL && view !== UNFILED && !folders.some((f) => f.id === view)) useStore.setState({ galleryView: ALL });
  }, [folders, view]);
  // Zoom : adresse blob: libérée à la fermeture
  useEffect(() => () => void (zoom && zoom.startsWith('blob:') && URL.revokeObjectURL(zoom)), [zoom]);
  useEffect(() => {
    try {
      localStorage.setItem('dacs:gallery-tree', treeOpen ? '1' : '0');
    } catch {
      /* préférence d'affichage */
    }
  }, [treeOpen]);

  const sort = sortOf(view);
  const filtering = !!(filters.query.trim() || filters.tag || filters.model || filters.mediaType !== 'all' || filters.everywhere);
  const effSort: GallerySort = filters.everywhere && sort === 'manual' ? 'date' : sort;
  // Images filtrées (comme avant) et vidéos autonomes du même dossier, triées ensemble
  const images = useMemo(() => filterImages(gallery, view, filters), [gallery, view, filters]);
  const vids = useMemo(() => filterVideos(videos, view, filters), [videos, view, filters]);
  const entries = useMemo(() => sortEntries(images, vids, effSort), [images, vids, effSort]);
  const ids = entries.map((e) => e.id);
  const videoIdsShown = entries.filter((e) => e.kind === 'video').map((e) => e.id);
  const canReorder = sort === 'manual' && view !== ALL && !filtering;
  const tags = useMemo(() => allTags(gallery), [gallery]);
  const models = useMemo(() => [...new Set([...gallery.map(modelOf), ...videos.map((v) => v.model)].filter(Boolean))].sort(), [gallery, videos]);
  const selIds = ids.filter((id) => selected.has(id));
  // Cibles d'une action de menu « … » : toute la sélection si l'élément en fait partie, sinon lui seul.
  const menuTargets = (id: string) => (selected.has(id) && selIds.length > 1 ? selIds : [id]);
  const hasItems = gallery.length + videos.length > 0;

  // ------------------------------------------------------------ sélection
  const toggle = (id: string) =>
    setSelected((cur) => {
      const n = new Set(cur);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  /** Clic sur une vignette : Maj = plage, Ctrl/Cmd (ou sélection en cours) = cocher, sinon ouvrir. */
  const clickItem = (e: React.MouseEvent, id: string, open: () => void) => {
    if (e.shiftKey && anchor.current) {
      const range = rangeBetween(ids, anchor.current, id);
      setSelected((cur) => new Set([...cur, ...range]));
      return;
    }
    if (e.ctrlKey || e.metaKey || selected.size) {
      toggle(id);
      anchor.current = id;
      return;
    }
    open();
  };
  const openImage = async (g: GalleryImage) => {
    const u = await fullObjectUrl(g.dataUrl);
    if (u) (setZoom(u), setZoomId(g.id));
    else s.toast(t('Fichier de cette image introuvable.'), 'error');
  };
  const openVideo = (v: GalleryVideo) => setPlayer({ ids: videoIdsShown, start: Math.max(0, videoIdsShown.indexOf(v.id)) });
  const checkbox = (id: string, label: string) => (
    <label className="g-check" title={t('Sélectionner')} onClick={(e) => e.stopPropagation()}>
      <input
        type="checkbox"
        checked={selected.has(id)}
        onChange={(e) => {
          const ne = e.nativeEvent as MouseEvent;
          if (ne.shiftKey && anchor.current) setSelected((cur) => new Set([...cur, ...rangeBetween(ids, anchor.current!, id)]));
          else toggle(id);
          anchor.current = id;
        }}
        aria-label={label}
      />
    </label>
  );
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && selected.size && !document.querySelector('.modal') && setSelected(new Set());
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [selected.size]);

  // ------------------------------------------------------------ les 7 actions (comportement inchangé)
  const withFull = async (g: GalleryImage, fn: (d: string) => void) => {
    const d = await fullDataUrl(g.dataUrl);
    if (d) fn(d);
    else s.toast(t('Fichier de cette image introuvable.'), 'error');
  };
  // Les vidéos sont autonomes : supprimer une image ne touche à aucune vidéo
  const trash = (g: GalleryImage) => s.removeImage(g.id);
  const downloadVideo = async (v: GalleryVideo) => {
    const b = await videoBlob(v.id);
    if (b) download(`${v.name || v.id}.${v.mimeType.includes('webm') ? 'webm' : 'mp4'}`, b, v.mimeType);
    else s.toast(t('Fichier de cette vidéo introuvable.'), 'error');
  };

  // ------------------------------------------------------------ glisser-déposer (images et vidéos)
  const dragStart = (e: React.DragEvent, id: string) => {
    drag.kind = 'images';
    drag.ids = selected.has(id) ? selIds : [id];
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', drag.ids.join(','));
  };
  const dragOver = (e: React.DragEvent, id: string) => {
    if (drag.kind !== 'images' || !canReorder) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDropAt({ id, after: e.clientX > r.left + r.width / 2 });
  };
  const dropOn = async (e: React.DragEvent, id: string) => {
    e.preventDefault();
    const after = dropAt?.after;
    setDropAt(null);
    if (drag.kind !== 'images' || !canReorder) return;
    const moving = drag.ids.filter((x) => x !== id || drag.ids.length > 1);
    const folderId = view === UNFILED ? null : view;
    const outside = moving.filter((x) => !ids.includes(x));
    if (outside.length) await moveItems(outside, folderId);
    const cur = useStore.getState();
    const ordered = sortEntries(
      cur.gallery.filter((x) => (x.folderId || null) === folderId),
      cur.videos.filter((x) => (x.folderId || null) === folderId),
      'manual',
    ).map((x) => x.id);
    const before = after ? ordered[ordered.indexOf(id) + 1] ?? null : id;
    await reorderItems(ordered, moving, before === id && moving.includes(id) ? null : before);
    drag.kind = null;
  };
  const dragProps = (id: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => dragStart(e, id),
    onDragEnd: () => ((drag.kind = null), setDropAt(null)),
    onDragOver: (e: React.DragEvent) => dragOver(e, id),
    onDragLeave: () => setDropAt(null),
    onDrop: (e: React.DragEvent) => dropOn(e, id),
  });
  const dropClass = (id: string) => (dropAt?.id === id ? (dropAt.after ? 'drop-after' : 'drop-before') : '');
  const nudge = async (id: string, dir: -1 | 1) => {
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    await reorderItems(ids, [id], dir < 0 ? ids[j] : ids[j + 1] ?? null);
  };
  const orderItems = (id: string): MenuItem[] =>
    canReorder
      ? [
          { label: t('Avancer dans l’ordre'), icon: 'chevronRight', onClick: () => nudge(id, -1), disabled: ids[0] === id },
          { label: t('Reculer dans l’ordre'), icon: 'chevronDown', onClick: () => nudge(id, 1), disabled: ids[ids.length - 1] === id },
        ]
      : [];

  const tileMenu = (g: GalleryImage): MenuItem[] => [
    { label: t('Renommer'), icon: 'edit', onClick: () => setRenaming(g.id) },
    { label: t('Déplacer vers…'), icon: 'move', onClick: () => setMoveIds(menuTargets(g.id)) },
    { label: t('Déplacer vers un projet…'), icon: 'folder', onClick: () => setMoveProjectIds(menuTargets(g.id)) },
    { label: t('Tags…'), icon: 'tag', onClick: () => setTagIds([g.id]) },
    ...orderItems(g.id),
    { label: t('Exporter cette image (.zip)'), icon: 'download', onClick: () => openExport({ kind: 'selection', ids: [g.id] }) },
  ];
  /** Enchaînement de plans : la dernière image de la vidéo devient l'image de départ (@image1) du panneau Vidéo. */
  const lastFrameAsStart = async (v: GalleryVideo) => {
    const blob = await videoBlob(v.id);
    if (!blob) return s.toast(t('Fichier de cette vidéo introuvable.'), 'error');
    let frame: { dataUrl: string } | null = null;
    try {
      frame = await lastFrame(blob);
    } catch {
      return s.toast(t('Impossible de lire la dernière image de cette vidéo.'), 'error');
    }
    const label = (v.name || v.prompt || t('plan')).slice(0, 30).trim() || t('plan');
    const id = s.addRefImage(frame.dataUrl, t('fin — {n}', { n: label }));
    s.updateSettings((st) => void (st.videoDefaults.refImageIds = [id, ...(st.videoDefaults.refImageIds || []).filter((x) => x !== id)].slice(0, MAX_VIDEO_REFS)));
    s.setView('video');
    s.toast(t('Dernière image ajoutée comme départ du plan suivant (@image1).'), 'success');
  };

  const videoMenu = (v: GalleryVideo): MenuItem[] => [
    { label: t('Lire la vidéo'), icon: 'play', onClick: () => openVideo(v) },
    { label: t('Infos'), icon: 'info', onClick: () => setInfo({ kind: 'video', id: v.id }) },
    { label: t('Renommer'), icon: 'edit', onClick: () => setRenaming(v.id) },
    { label: t('Dernière image → plan suivant'), icon: 'video', onClick: () => void lastFrameAsStart(v) },
    { label: t('Déplacer vers…'), icon: 'move', onClick: () => setMoveIds(menuTargets(v.id)) },
    { label: t('Déplacer vers un projet…'), icon: 'folder', onClick: () => setMoveProjectIds(menuTargets(v.id)) },
    ...orderItems(v.id),
    { label: t('Télécharger'), icon: 'download', onClick: () => downloadVideo(v) },
    { label: t('Exporter cette vidéo (.zip)'), icon: 'download', onClick: () => openExport({ kind: 'selection', ids: [v.id] }) },
    { label: t('Supprimer'), icon: 'trash', onClick: () => setDelIds([v.id]) },
  ];

  /** Nom modifiable (double-clic ou menu « Renommer »), commun aux images et aux vidéos. */
  const caption = (id: string, name: string | undefined, text: string, onSave: (v: string) => void, placeholder: string, field: string) =>
    renaming === id ? (
      <input
        className="input g-rename"
        autoFocus
        defaultValue={name || ''}
        placeholder={placeholder}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') setRenaming(null);
        }}
        onBlur={(e) => {
          if (renaming === id) onSave(e.target.value);
          setRenaming(null);
        }}
        data-field={field}
      />
    ) : name ? (
      <div className="cap-name" title={`${name}\n${text}`} onDoubleClick={() => setRenaming(id)}>
        {name}
      </div>
    ) : (
      <div className="cap-text" title={text} onDoubleClick={() => setRenaming(id)}>
        {text}
      </div>
    );

  const crumbs = view !== ALL && view !== UNFILED ? pathOf(folders, view) : [];
  const currentFolder = view !== ALL && view !== UNFILED ? view : null;

  return (
    <div className={`gallery-panel ${treeOpen ? 'tree-open' : ''}`} data-gallery-view={view}>
      {treeOpen && <FolderTree view={view} onView={setView} onDelete={setDelFolder} />}
      <div className="gallery-main">
        <div className="gallery-toolbar row wrap">
          <button className={`btn small ${treeOpen ? 'on' : ''}`} onClick={() => setTreeOpen((v) => !v)} title={treeOpen ? t('Masquer les dossiers') : t('Afficher les dossiers')} data-action="tree-toggle">
            <Icon name="folder" size={14} /> <span className="hide-mobile">{t('Dossiers')}</span>
          </button>
          <div className="search-box grow" style={{ margin: 0, minWidth: 180 }}>
            <Icon name="search" size={15} />
            <input className="input" placeholder={t('Rechercher : nom, tag, prompt, modèle…')} value={filters.query} onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))} data-field="gallery-search" aria-label={t('Rechercher dans la galerie')} />
          </div>
          <select className="select compact" value={filters.everywhere ? 'all' : 'here'} onChange={(e) => setFilters((f) => ({ ...f, everywhere: e.target.value === 'all' }))} aria-label={t('Où chercher')} data-field="gallery-scope">
            <option value="here">{t('Ce dossier')}</option>
            <option value="all">{t('Tous les dossiers')}</option>
          </select>
          <button className="btn small" onClick={() => setImportOpen(true)} data-action="gallery-import" title={t('Importer une archive .zip de la galerie')}>
            <Icon name="upload" size={14} /> <span className="hide-mobile">{t('Importer')}</span>
          </button>
          <button className="btn small" onClick={() => addVideo.pick(currentFolder)} data-action="gallery-import-video" title={t('Importer une vidéo (mp4, webm) dans ce dossier')} aria-label={t('Importer une vidéo (mp4, webm) dans ce dossier')}>
            <Icon name="video" size={14} />
          </button>
          <button className="btn small" onClick={() => openExport(selIds.length ? { kind: 'selection', ids: selIds } : currentFolder ? { kind: 'folder', folderId: currentFolder, withSubfolders: true } : { kind: 'all' })} data-action="gallery-export" disabled={!hasItems}>
            <Icon name="download" size={14} /> <span className="hide-mobile">{t('Exporter')}</span>
          </button>
          <HelpTip fr="« Exporter » crée un fichier .zip avec vos images, vidéos, dossiers, noms, tags et réglages ; « Importer » le restaure sans perte. Aucune clé API n’y est incluse." article="galerie" />
        </div>
        <div className="gallery-filters row wrap">
          <select className="select compact" value={filters.tag} onChange={(e) => setFilters((f) => ({ ...f, tag: e.target.value }))} aria-label={t('Filtrer par tag')} data-field="gallery-tag">
            <option value="">{t('Tous les tags')}</option>
            {tags.map((x) => (
              <option key={x} value={x}>
                #{x}
              </option>
            ))}
          </select>
          <select className="select compact" value={filters.model} onChange={(e) => setFilters((f) => ({ ...f, model: e.target.value }))} aria-label={t('Filtrer par modèle')} data-field="gallery-model">
            <option value="">{t('Tous les modèles')}</option>
            {models.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
          {/* Type de média : tout, images seules ou vidéos seules */}
          <div className="gallery-media" data-field="gallery-media" aria-label={t('Type de média')}>
            <Segmented<MediaType>
              value={filters.mediaType}
              onChange={(v) => setFilters((f) => ({ ...f, mediaType: v }))}
              options={[
                { value: 'all', label: t('Tout') },
                { value: 'images', label: <><Icon name="image" size={13} /> {t('Images')}</> },
                { value: 'videos', label: <><Icon name="video" size={13} /> {t('Vidéos')}</> },
              ]}
            />
          </div>
          {filtering && (
            <button className="btn small ghost" onClick={() => setFilters(NO_FILTERS)}>
              <Icon name="x" size={13} /> {t('Effacer les filtres')}
            </button>
          )}
          <span className="grow" />
          <label className="row small" style={{ gap: 5 }}>
            {t('Trier')}
            <select className="select compact" value={effSort} onChange={(e) => setSortOf(view, e.target.value as GallerySort)} data-field="gallery-sort" aria-label={t('Trier')}>
              {view !== ALL && <option value="manual">{t('Ordre manuel')}</option>}
              <option value="date">{t('Date')}</option>
              <option value="name">{t('Nom')}</option>
              <option value="model">{t('Modèle')}</option>
            </select>
          </label>
        </div>
        <nav className="gallery-crumbs row wrap" aria-label={t('Chemin du dossier')}>
          <button className="crumb" onClick={() => setView(ALL)}>
            {t('Galerie')}
          </button>
          {view === UNFILED && (
            <>
              <Icon name="chevronRight" size={12} />
              <span className="crumb current">{t('Non classées')}</span>
            </>
          )}
          {crumbs.map((f, i) => (
            <span key={f.id} className="row" style={{ gap: 4 }}>
              <Icon name="chevronRight" size={12} />
              {i === crumbs.length - 1 ? (
                <span className="crumb current">{f.name}</span>
              ) : (
                <button className="crumb" onClick={() => setView(f.id)}>
                  {f.name}
                </button>
              )}
            </span>
          ))}
          <span className="hint" style={{ marginLeft: 8 }} data-field="gallery-count">
            {filters.everywhere ? t('{n} résultat(s) dans tous les dossiers', { n: entries.length }) : t('{i} image(s) · {v} vidéo(s)', { i: images.length, v: vids.length })}
            {canReorder && entries.length > 1 ? ' · ' + t('glissez les vignettes pour changer l’ordre') : ''}
          </span>
          <span className="grow" />
          {entries.length > 0 && (
            <button className="btn small ghost" onClick={() => setSelected(selIds.length === ids.length ? new Set() : new Set(ids))} data-action="select-all">
              <Icon name="checkSquare" size={14} /> {selIds.length === ids.length ? t('Tout désélectionner') : t('Tout sélectionner')}
            </button>
          )}
        </nav>

        {!entries.length ? (
          <div className="empty-state">
            <div className="big">{filters.mediaType === 'videos' ? '🎬' : '🖼️'}</div>
            {filters.mediaType === 'videos'
              ? t('Aucune vidéo ici. Générez-en une dans le panneau Vidéo, ou importez un fichier vidéo.')
              : hasItems
                ? filtering
                  ? t('Aucune image ne correspond à cette recherche.')
                  : t('Ce dossier est vide. Glissez des images sur un dossier, ou utilisez « Déplacer vers… ».')
                : t('Les images générées apparaîtront ici.')}
          </div>
        ) : (
          <div className={`gallery ${selected.size ? 'selecting' : ''}`} data-count={entries.length}>
            {entries.map((entry) => {
              const on = selected.has(entry.id);
              if (entry.kind === 'video') {
                const v = entry.video;
                return (
                  <VideoTile
                    key={v.id}
                    v={v}
                    className={`${on ? 'selected' : ''} ${dropClass(v.id)}`}
                    dragProps={dragProps(v.id)}
                    dragId={dragToRefs ? v.id : undefined}
                    onClick={(e) => clickItem(e, v.id, () => openVideo(v))}
                    check={checkbox(v.id, t('Sélectionner cette vidéo'))}
                    menu={
                      <MenuButton className="icon-btn sm g-menu" title={t('Plus d’actions')} align="right" items={() => videoMenu(v)}>
                        <Icon name="more" size={15} />
                      </MenuButton>
                    }
                    caption={caption(v.id, v.name, v.prompt || t('Vidéo'), (x) => renameVideo(v.id, x), t('Nom de la vidéo ou du plan'), 'video-name')}
                    path={filters.everywhere && v.folderId ? folderPathLabel(v.folderId, folders) : ''}
                    actions={
                      <>
                        <button className="icon-btn sm" title={t('Infos')} aria-label={t('Infos')} onClick={() => setInfo({ kind: 'video', id: v.id })} data-action="item-info">
                          <Icon name="info" size={14} />
                        </button>
                        <button className="icon-btn sm" title={t('Copier le prompt')} onClick={() => copyText(v.prompt || '').then(() => s.toast(t('Prompt copié'), 'success'))} disabled={!v.prompt}>
                          <Icon name="copy" size={14} />
                        </button>
                        <button className="icon-btn sm" title={t('Télécharger')} onClick={() => downloadVideo(v)}>
                          <Icon name="download" size={14} />
                        </button>
                        <button className="icon-btn sm" title={t('Supprimer')} onClick={() => setDelIds([v.id])} data-action="video-delete">
                          <Icon name="trash" size={14} />
                        </button>
                      </>
                    }
                  />
                );
              }
              const g = entry.image;
              return (
                <div key={g.id} className={`gallery-item ${on ? 'selected' : ''} ${dropClass(g.id)}`} data-image={g.id} {...dragProps(g.id)}>
                  <div className="g-thumb">
                    <GalleryThumb src={g.dataUrl} alt={g.name || g.prompt} dragId={dragToRefs ? g.id : undefined} onClick={(e) => clickItem(e, g.id, () => openImage(g))} style={{ aspectRatio: '1' }} />
                    {checkbox(g.id, t('Sélectionner cette image'))}
                    <MenuButton className="icon-btn sm g-menu" title={t('Plus d’actions')} align="right" items={() => tileMenu(g)}>
                      <Icon name="more" size={15} />
                    </MenuButton>
                  </div>
                  {caption(g.id, g.name, g.prompt, (x) => renameImage(g.id, x), t('Nom de l’image ou de la scène'), 'image-name')}
                  {(!!g.tags?.length || (filters.everywhere && g.folderId)) && (
                    <div className="g-tags">
                      {filters.everywhere && g.folderId && <span className="g-path">{folderPathLabel(g.folderId, folders)}</span>}
                      {(g.tags || []).map((x) => (
                        <button key={x} className="tag-chip mini" onClick={() => setFilters((f) => ({ ...f, tag: x }))} title={t('Filtrer par ce tag')}>
                          #{x}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="g-actions">
                    <span className="muted small ellipsis grow" title={`${g.providerName} · ${g.params.model} · ${g.params.width}×${g.params.height} · seed ${g.params.seed ?? '?'}`}>
                      {g.providerName}
                    </span>
                    <button className="icon-btn sm" title={t('Utiliser comme image de référence (cohérence de personnage)')} onClick={() => withFull(g, (d) => actions.asReference(g, d))}>
                      <Icon name="user" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Réutiliser le prompt et les réglages')} onClick={() => actions.reuse(g)}>
                      <Icon name="refresh" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Infos')} aria-label={t('Infos')} onClick={() => setInfo({ kind: 'image', id: g.id })} data-action="item-info">
                      <Icon name="info" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Copier le prompt')} onClick={() => copyText(g.prompt).then(() => s.toast(t('Prompt copié'), 'success'))}>
                      <Icon name="copy" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Utiliser dans le chat')} onClick={() => withFull(g, (d) => actions.sendToChat(g, d))}>
                      <Icon name="chat" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Télécharger')} onClick={() => withFull(g, (d) => downloadDataUrl(`image-${g.id}.png`, d))}>
                      <Icon name="download" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Supprimer')} onClick={() => trash(g)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selIds.length > 0 && (
          <div className="bulk-bar" role="toolbar" aria-label={t('Actions sur la sélection')} data-selected={selIds.length}>
            <strong>{t('{n} sélectionnée(s)', { n: selIds.length })}</strong>
            <button className="btn small" onClick={() => setMoveIds(selIds)} data-action="bulk-move">
              <Icon name="move" size={14} /> {t('Déplacer')}
            </button>
            <button className="btn small" onClick={() => setMoveProjectIds(selIds)} data-action="bulk-move-project">
              <Icon name="folder" size={14} /> {t('Projet')}
            </button>
            <button className="btn small" onClick={() => setTagIds(selIds.filter((id) => gallery.some((g) => g.id === id)))} data-action="bulk-tag" disabled={!selIds.some((id) => gallery.some((g) => g.id === id))}>
              <Icon name="tag" size={14} /> {t('Taguer')}
            </button>
            <button className="btn small" onClick={() => openExport({ kind: 'selection', ids: selIds })} data-action="bulk-export">
              <Icon name="download" size={14} /> {t('Exporter')}
            </button>
            <button
              className="btn small"
              onClick={() => {
                const ids = selIds.filter((id) => gallery.some((g) => g.id === id));
                if (!ids.length) return;
                let added = 0;
                s.updateSettings((st) => {
                  for (const id of ids) if (!st.bdAlbum.imageIds.includes(id)) (st.bdAlbum.imageIds.push(id), added++);
                });
                s.toast(added ? t("{n} planche(s) ajoutée(s) à l'Album BD.", { n: added }) : t("Déjà dans l'Album BD."), added ? 'success' : 'info');
              }}
              data-action="bulk-add-bdalbum"
              disabled={!selIds.some((id) => gallery.some((g) => g.id === id))}
            >
              <Icon name="book" size={14} /> {t('Album BD')}
            </button>
            <button className="btn small danger" onClick={() => setDelIds(selIds)} data-action="bulk-delete">
              <Icon name="trash" size={14} /> {t('Supprimer')}
            </button>
            <span className="grow" />
            <button className="btn small ghost" onClick={() => setSelected(new Set())}>
              <Icon name="x" size={14} /> {t('Désélectionner')}
            </button>
          </div>
        )}
      </div>

      {addVideo.element}
      {zoom && <Lightbox src={zoom} onClose={() => (setZoom(null), setZoomId(null))} onInfo={zoomId ? () => setInfo({ kind: 'image', id: zoomId }) : undefined} />}
      {info && <InfoModal target={info} onClose={() => setInfo(null)} />}
      {moveIds && (
        <MoveToModal
          count={moveIds.length}
          initial={currentFolder}
          onClose={() => setMoveIds(null)}
          onMove={async (target) => {
            const n = await moveItems(moveIds, target);
            s.toast(n ? t('{n} élément(s) déplacé(s) vers « {f} »', { n, f: target ? folders.find((f) => f.id === target)?.name || '' : t('Non classées') }) : t('Ces éléments sont déjà dans ce dossier.'), n ? 'success' : 'info');
            setMoveIds(null);
            setSelected(new Set());
          }}
        />
      )}
      {moveProjectIds && (
        <MoveToProjectModal
          count={moveProjectIds.length}
          currentProject={active}
          onClose={() => setMoveProjectIds(null)}
          onMove={async (projectId) => {
            const n = await moveItemsToProject(moveProjectIds, projectId);
            const name = s.settings.projects.find((pr) => pr.id === projectId)?.name || '';
            s.toast(n ? t('{n} élément(s) déplacé(s) vers le projet « {p} »', { n, p: name }) : t('Ces éléments sont déjà dans ce projet.'), n ? 'success' : 'info');
            setMoveProjectIds(null);
            setSelected(new Set());
          }}
        />
      )}
      {tagIds && <TagsModal ids={tagIds} onClose={() => setTagIds(null)} />}
      {delIds && <DeleteImagesModal ids={delIds} onClose={() => setDelIds(null)} onDone={() => setSelected(new Set())} />}
      {delFolder && <DeleteFolderModal folderId={delFolder} onClose={() => setDelFolder(null)} />}
      {player && <VideoPlayerModal videoIds={player.ids} start={player.start} onClose={() => setPlayer(null)} />}
    </div>
  );
}

/** Posters en cours de création (une seule fois par vidéo, même si plusieurs vignettes la montrent). */
const posterJobs = new Set<string>();

/**
 * Vignette d'une vidéo autonome : poster (1re image), pastille ▶ au centre, durée en bas.
 * Une vidéo sans poster (anciennes vidéos) le reçoit à la volée, quand la vignette devient visible.
 */
function VideoTile({
  v,
  className,
  dragProps,
  dragId,
  onClick,
  check,
  menu,
  caption,
  path,
  actions,
}: {
  v: GalleryVideo;
  className: string;
  dragProps: Record<string, unknown>;
  /** Si défini, la vignette écrit aussi son id vidéo (GALLERY_VIDEO_MIME) pour la zone « vidéo source ». */
  dragId?: string;
  onClick: (e: React.MouseEvent) => void;
  check: React.ReactNode;
  menu: React.ReactNode;
  caption: React.ReactNode;
  path: string;
  actions: React.ReactNode;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (v.poster || posterJobs.has(v.id)) return;
    const el = ref.current;
    let io: IntersectionObserver | null = null;
    const make = () => {
      if (posterJobs.has(v.id)) return;
      posterJobs.add(v.id);
      videoBlob(v.id)
        .then((b) => (b ? firstFrame(b) : null))
        .then((f) => f && setVideoPoster(v.id, f.dataUrl))
        .catch(() => {})
        .finally(() => posterJobs.delete(v.id));
    };
    if (!el || typeof IntersectionObserver === 'undefined') make();
    else {
      io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (io?.disconnect(), make()), { rootMargin: '200px' });
      io.observe(el);
    }
    return () => io?.disconnect();
  }, [v.id, v.poster]);
  return (
    <div
      ref={ref}
      className={`gallery-item video-item ${className}`}
      data-video={v.id}
      {...dragProps}
      {...(dragId
        ? {
            onDragStart: (e: React.DragEvent) => {
              (dragProps.onDragStart as ((e: React.DragEvent) => void) | undefined)?.(e);
              e.dataTransfer.setData(GALLERY_VIDEO_MIME, dragId);
            },
          }
        : {})}
    >
      <div className="g-thumb">
        <button type="button" className="video-open" onClick={onClick} title={t('Lire la vidéo')} aria-label={t('Lire la vidéo « {n} »', { n: v.name || v.prompt.slice(0, 40) || t('sans nom') })}>
          {v.poster ? <img src={v.poster} alt="" draggable={false} /> : <span className="video-ph"><Icon name="video" size={28} /></span>}
          <span className="video-play" aria-hidden="true">
            ▶
          </span>
          <span className="video-duration">{fmtClock(v.duration)}</span>
        </button>
        {check}
        {menu}
      </div>
      {caption}
      {path && (
        <div className="g-tags">
          <span className="g-path">{path}</span>
        </div>
      )}
      <div className="g-actions">
        {/* Juste l'icône caméra : le modèle (souvent long, ex. « ComfyUI — … ») ne tient pas à côté
            des boutons sur une vignette étroite — il reste consultable au survol (title). Pas de
            `grow` ici : sans texte à pousser, ça écartait cette icône de la suivante au lieu de
            garder le même espacement que les autres. */}
        <span className="muted small" title={`${v.model || t('Vidéo')} · ${v.width}×${v.height}`}>
          <Icon name="video" size={12} />
        </span>
        {actions}
      </div>
    </div>
  );
}
