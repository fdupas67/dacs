/**
 * Galerie de projet : dossiers (panneau latéral), fil d'Ariane, recherche et filtres, tri,
 * sélection multiple (case, Ctrl/Cmd+clic, Maj+clic, tout), glisser-déposer (déplacer, réordonner),
 * actions groupées, vidéos rattachées. Les 7 actions sous chaque image sont inchangées ; les
 * nouvelles sont dans le menu « … » de la vignette, la barre d'actions groupées ou le panneau.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { ALL, NO_FILTERS, UNFILED, allTags, filterImages, modelOf, pathOf, rangeBetween, sortImages, videosOf, type FolderView, type GalleryFilters } from '../../lib/galleryModel';
import { moveImages, renameImage, reorderImages, setSortOf, sortOf, videoBlob } from '../../lib/galleryOps';
import { useGalleryUi } from '../../lib/galleryUi';
import { fullDataUrl, fullObjectUrl } from '../../lib/thumbs';
import { copyText, downloadDataUrl } from '../../lib/util';
import type { GalleryImage, GallerySort, GalleryVideo } from '../../providers/types';
import { useStore } from '../../store/store';
import { Icon } from '../Icon';
import { Lightbox, MenuButton } from '../ui';
import { drag } from './dnd';
import { FolderTree } from './FolderTree';
import { DeleteFolderModal, DeleteImagesModal, MoveToModal, TagsModal, VideoPlayerModal, folderPathLabel, useAddVideo } from './GalleryDialogs';
import { GalleryThumb } from './GalleryThumb';

export interface GalleryActions {
  /** 2) utiliser comme image de référence (reçoit l'image complète). */
  asReference: (g: GalleryImage, dataUrl: string) => void;
  /** 3) réutiliser le prompt et les réglages. */
  reuse: (g: GalleryImage) => void;
  /** 5) utiliser l'image dans le chat (reçoit l'image complète). */
  sendToChat: (g: GalleryImage, dataUrl: string) => void;
}

export function GalleryPanel({ actions }: { actions: GalleryActions }) {
  const t = useT();
  const s = useStore();
  const { gallery, folders, videos, galleryView: view } = s;
  const openExport = useGalleryUi((x) => x.openExport);
  const setImportOpen = useGalleryUi((x) => x.setImportOpen);
  const [filters, setFilters] = useState<GalleryFilters>(NO_FILTERS);
  const [mode, setMode] = useState<'images' | 'videos'>('images');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const [moveIds, setMoveIds] = useState<string[] | null>(null);
  const [tagIds, setTagIds] = useState<string[] | null>(null);
  const [delIds, setDelIds] = useState<string[] | null>(null);
  const [delFolder, setDelFolder] = useState<string | null>(null);
  const [player, setPlayer] = useState<{ ids: string[]; start: number; imageId?: string } | null>(null);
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
  const filtering = !!(filters.query.trim() || filters.tag || filters.model || filters.withVideo || filters.everywhere);
  const list = useMemo(() => sortImages(filterImages(gallery, view, filters), filters.everywhere && sort === 'manual' ? 'date' : sort), [gallery, view, filters, sort]);
  const ids = list.map((g) => g.id);
  const canReorder = sort === 'manual' && view !== ALL && !filtering;
  const tags = useMemo(() => allTags(gallery), [gallery]);
  const models = useMemo(() => [...new Set(gallery.map(modelOf).filter(Boolean))].sort(), [gallery]);
  const selIds = ids.filter((id) => selected.has(id));
  const viewVideos = useMemo(() => videosOf(list, videos, view === ALL && !filtering, gallery), [list, videos, view, filtering, gallery]);

  // ------------------------------------------------------------ sélection
  const toggle = (id: string) => setSelected((cur) => {
    const n = new Set(cur);
    n.has(id) ? n.delete(id) : n.add(id);
    return n;
  });
  const clickImage = async (e: React.MouseEvent, g: GalleryImage) => {
    if (e.shiftKey && anchor.current) {
      const range = rangeBetween(ids, anchor.current, g.id);
      setSelected((cur) => new Set([...cur, ...range]));
      return;
    }
    if (e.ctrlKey || e.metaKey || selected.size) {
      toggle(g.id);
      anchor.current = g.id;
      return;
    }
    const u = await fullObjectUrl(g.dataUrl);
    if (u) setZoom(u);
    else s.toast(t('Fichier de cette image introuvable.'), 'error');
  };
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
  const trash = (g: GalleryImage) => {
    // Sans vidéo : suppression immédiate, comme avant ; avec vidéos : on demande quoi en faire
    if ((g.videoIds || []).length && videos.some((v) => v.imageId === g.id)) setDelIds([g.id]);
    else s.removeImage(g.id);
  };

  // ------------------------------------------------------------ glisser-déposer
  const dragStartImage = (e: React.DragEvent, g: GalleryImage) => {
    drag.kind = 'images';
    drag.ids = selected.has(g.id) ? selIds : [g.id];
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', drag.ids.join(','));
  };
  const dragOverImage = (e: React.DragEvent, g: GalleryImage) => {
    if (drag.kind !== 'images' || !canReorder) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDropAt({ id: g.id, after: e.clientX > r.left + r.width / 2 });
  };
  const dropOnImage = async (e: React.DragEvent, g: GalleryImage) => {
    e.preventDefault();
    const after = dropAt?.after;
    setDropAt(null);
    if (drag.kind !== 'images' || !canReorder) return;
    const moving = drag.ids.filter((id) => id !== g.id || drag.ids.length > 1);
    const folderId = view === UNFILED ? null : view;
    const outside = moving.filter((id) => !ids.includes(id));
    if (outside.length) await moveImages(outside, folderId);
    const order = useStore.getState().gallery.filter((x) => (x.folderId || null) === folderId);
    const ordered = sortImages(order, 'manual').map((x) => x.id);
    const before = after ? ordered[ordered.indexOf(g.id) + 1] ?? null : g.id;
    await reorderImages(ordered, moving, before === g.id && moving.includes(g.id) ? null : before);
    drag.kind = null;
  };
  const nudge = async (g: GalleryImage, dir: -1 | 1) => {
    const i = ids.indexOf(g.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    await reorderImages(ids, [g.id], dir < 0 ? ids[j] : ids[j + 1] ?? null);
  };

  const tileMenu = (g: GalleryImage) => [
    { label: t('Renommer'), icon: 'edit', onClick: () => setRenaming(g.id) },
    { label: t('Déplacer vers…'), icon: 'move', onClick: () => setMoveIds([g.id]) },
    { label: t('Tags…'), icon: 'tag', onClick: () => setTagIds([g.id]) },
    { label: t('Ajouter une vidéo à cette image'), icon: 'video', onClick: () => addVideo.pick(g.id) },
    ...((g.videoIds || []).length ? [{ label: t('Voir les vidéos ({n})', { n: g.videoIds!.length }), icon: 'play', onClick: () => setPlayer({ ids: g.videoIds!, start: 0, imageId: g.id }) }] : []),
    ...(canReorder
      ? [
          { label: t('Avancer dans l’ordre'), icon: 'chevronRight', onClick: () => nudge(g, -1), disabled: ids[0] === g.id },
          { label: t('Reculer dans l’ordre'), icon: 'chevronDown', onClick: () => nudge(g, 1), disabled: ids[ids.length - 1] === g.id },
        ]
      : []),
    { label: t('Exporter cette image (.zip)'), icon: 'download', onClick: () => openExport({ kind: 'selection', ids: [g.id] }) },
  ];

  const crumbs = view !== ALL && view !== UNFILED ? pathOf(folders, view) : [];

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
          <button className="btn small" onClick={() => openExport(selIds.length ? { kind: 'selection', ids: selIds } : view !== ALL && view !== UNFILED ? { kind: 'folder', folderId: view, withSubfolders: true } : { kind: 'all' })} data-action="gallery-export" disabled={!gallery.length}>
            <Icon name="download" size={14} /> <span className="hide-mobile">{t('Exporter')}</span>
          </button>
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
          <label className="row small" style={{ gap: 5 }}>
            <input type="checkbox" style={{ accentColor: 'var(--accent)' }} checked={filters.withVideo} onChange={(e) => setFilters((f) => ({ ...f, withVideo: e.target.checked }))} data-field="gallery-with-video" />
            {t('Avec vidéo')}
          </label>
          {filtering && (
            <button className="btn small ghost" onClick={() => setFilters(NO_FILTERS)}>
              <Icon name="x" size={13} /> {t('Effacer les filtres')}
            </button>
          )}
          <span className="grow" />
          <label className="row small" style={{ gap: 5 }}>
            {t('Trier')}
            <select className="select compact" value={filters.everywhere && sort === 'manual' ? 'date' : sort} onChange={(e) => setSortOf(view, e.target.value as GallerySort)} data-field="gallery-sort" aria-label={t('Trier')}>
              {view !== ALL && <option value="manual">{t('Ordre manuel')}</option>}
              <option value="date">{t('Date')}</option>
              <option value="name">{t('Nom')}</option>
              <option value="model">{t('Modèle')}</option>
            </select>
          </label>
          <div className="segmented" role="radiogroup">
            <button className={mode === 'images' ? 'on' : ''} onClick={() => setMode('images')} data-action="mode-images">
              <Icon name="image" size={13} /> {t('Images')}
            </button>
            <button className={mode === 'videos' ? 'on' : ''} onClick={() => setMode('videos')} data-action="mode-videos">
              <Icon name="video" size={13} /> {t('Vidéos')} ({viewVideos.length})
            </button>
          </div>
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
          <span className="hint" style={{ marginLeft: 8 }}>
            {filters.everywhere ? t('{n} résultat(s) dans tous les dossiers', { n: list.length }) : t('{n} image(s)', { n: list.length })}
            {canReorder && list.length > 1 ? ' · ' + t('glissez les images pour changer l’ordre') : ''}
          </span>
          <span className="grow" />
          {mode === 'images' && list.length > 0 && (
            <button className="btn small ghost" onClick={() => setSelected(selIds.length === ids.length ? new Set() : new Set(ids))} data-action="select-all">
              <Icon name="checkSquare" size={14} /> {selIds.length === ids.length ? t('Tout désélectionner') : t('Tout sélectionner')}
            </button>
          )}
        </nav>

        {mode === 'videos' ? (
          viewVideos.length ? (
            <div className="gallery">
              {viewVideos.map((v, i) => (
                <VideoTile key={v.id} v={v} image={gallery.find((g) => g.id === v.imageId)} onOpen={() => setPlayer({ ids: viewVideos.map((x) => x.id), start: i })} />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <div className="big">🎬</div>
              {t('Aucune vidéo ici. Ajoutez-en une depuis le menu « … » d’une image.')}
            </div>
          )
        ) : !list.length ? (
          <div className="empty-state">
            <div className="big">🖼️</div>
            {gallery.length ? (filtering ? t('Aucune image ne correspond à cette recherche.') : t('Ce dossier est vide. Glissez des images sur un dossier, ou utilisez « Déplacer vers… ».')) : t('Les images générées apparaîtront ici.')}
          </div>
        ) : (
          <div className={`gallery ${selected.size ? 'selecting' : ''}`} data-count={list.length}>
            {list.map((g) => {
              const on = selected.has(g.id);
              const nv = (g.videoIds || []).filter((id) => videos.some((v) => v.id === id)).length;
              return (
                <div
                  key={g.id}
                  className={`gallery-item ${on ? 'selected' : ''} ${dropAt?.id === g.id ? (dropAt.after ? 'drop-after' : 'drop-before') : ''}`}
                  data-image={g.id}
                  draggable
                  onDragStart={(e) => dragStartImage(e, g)}
                  onDragEnd={() => ((drag.kind = null), setDropAt(null))}
                  onDragOver={(e) => dragOverImage(e, g)}
                  onDragLeave={() => setDropAt(null)}
                  onDrop={(e) => dropOnImage(e, g)}
                >
                  <div className="g-thumb">
                    <GalleryThumb src={g.dataUrl} alt={g.name || g.prompt} onClick={(e) => clickImage(e, g)} style={{ aspectRatio: '1' }} />
                    <label className="g-check" title={t('Sélectionner')} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => {
                          const ne = e.nativeEvent as MouseEvent;
                          if (ne.shiftKey && anchor.current) setSelected((cur) => new Set([...cur, ...rangeBetween(ids, anchor.current!, g.id)]));
                          else toggle(g.id);
                          anchor.current = g.id;
                        }}
                        aria-label={t('Sélectionner cette image')}
                      />
                    </label>
                    <MenuButton className="icon-btn sm g-menu" title={t('Plus d’actions')} align="right" items={() => tileMenu(g)}>
                      <Icon name="more" size={15} />
                    </MenuButton>
                    {nv > 0 && (
                      <button className="g-video-badge" onClick={() => setPlayer({ ids: g.videoIds!.filter((id) => videos.some((v) => v.id === id)), start: 0, imageId: g.id })} title={t('Lire la vidéo')} data-action="video-badge">
                        ▶ {nv}
                      </button>
                    )}
                  </div>
                  {renaming === g.id ? (
                    <input
                      className="input g-rename"
                      autoFocus
                      defaultValue={g.name || ''}
                      placeholder={t('Nom de l’image ou de la scène')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                        if (e.key === 'Escape') setRenaming(null);
                      }}
                      onBlur={(e) => {
                        if (renaming === g.id) renameImage(g.id, e.target.value);
                        setRenaming(null);
                      }}
                      data-field="image-name"
                    />
                  ) : g.name ? (
                    <div className="cap-name" title={`${g.name}\n${g.prompt}`} onDoubleClick={() => setRenaming(g.id)}>
                      {g.name}
                    </div>
                  ) : (
                    <div className="cap-text" title={g.prompt} onDoubleClick={() => setRenaming(g.id)}>
                      {g.prompt}
                    </div>
                  )}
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

        {selIds.length > 0 && mode === 'images' && (
          <div className="bulk-bar" role="toolbar" aria-label={t('Actions sur la sélection')} data-selected={selIds.length}>
            <strong>{t('{n} sélectionnée(s)', { n: selIds.length })}</strong>
            <button className="btn small" onClick={() => setMoveIds(selIds)} data-action="bulk-move">
              <Icon name="move" size={14} /> {t('Déplacer')}
            </button>
            <button className="btn small" onClick={() => setTagIds(selIds)} data-action="bulk-tag">
              <Icon name="tag" size={14} /> {t('Taguer')}
            </button>
            <button className="btn small" onClick={() => openExport({ kind: 'selection', ids: selIds })} data-action="bulk-export">
              <Icon name="download" size={14} /> {t('Exporter')}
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
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
      {moveIds && (
        <MoveToModal
          count={moveIds.length}
          initial={view !== ALL && view !== UNFILED ? view : null}
          onClose={() => setMoveIds(null)}
          onMove={async (target) => {
            const n = await moveImages(moveIds, target);
            s.toast(n ? t('{n} image(s) déplacée(s) vers « {f} »', { n, f: target ? folders.find((f) => f.id === target)?.name || '' : t('Non classées') }) : t('Ces images sont déjà dans ce dossier.'), n ? 'success' : 'info');
            setMoveIds(null);
            setSelected(new Set());
          }}
        />
      )}
      {tagIds && <TagsModal ids={tagIds} onClose={() => setTagIds(null)} />}
      {delIds && <DeleteImagesModal ids={delIds} onClose={() => setDelIds(null)} onDone={() => setSelected(new Set())} />}
      {delFolder && <DeleteFolderModal folderId={delFolder} onClose={() => setDelFolder(null)} />}
      {player && <VideoPlayerModal videoIds={player.ids} start={player.start} onClose={() => setPlayer(null)} onAdd={player.imageId ? () => addVideo.pick(player.imageId!) : undefined} />}
    </div>
  );
}

/** Vignette de vidéo (fichier relu seulement quand elle devient visible). */
function VideoTile({ v, image, onOpen }: { v: GalleryVideo; image?: GalleryImage; onOpen: () => void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    let live = true;
    const el = ref.current;
    const load = () =>
      videoBlob(v.id).then((b) => {
        if (live && b) setUrl((u = URL.createObjectURL(b)));
      });
    if (!el || typeof IntersectionObserver === 'undefined') load();
    else {
      const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (io.disconnect(), load()), { rootMargin: '200px' });
      io.observe(el);
      return () => {
        live = false;
        io.disconnect();
        if (u) URL.revokeObjectURL(u);
      };
    }
    return () => {
      live = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [v.id]);
  return (
    <div className="gallery-item video-item" ref={ref} data-video={v.id}>
      <button className="g-thumb video-thumb" onClick={onOpen} title={t('Lire la vidéo')}>
        {url ? <video src={url + '#t=0.1'} muted preload="metadata" playsInline /> : <Icon name="video" size={28} />}
        <span className="g-video-badge">▶ {v.duration ? `${Math.round(v.duration)} s` : ''}</span>
      </button>
      <div className="cap-name">{v.name || t('Vidéo')}</div>
      <div className="cap-text">{image ? image.name || image.prompt : t('image supprimée')}</div>
      <div className="g-actions">
        <span className="muted small ellipsis grow">{v.model || '—'}</span>
      </div>
    </div>
  );
}
