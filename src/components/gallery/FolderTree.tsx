/**
 * Panneau latéral de la galerie : « Toutes les images », « Non classées », l'arbre des dossiers
 * (créer, renommer, supprimer, sous-dossiers, glisser-déposer) avec le nombre d'images, et
 * l'indicateur de stockage en bas.
 */
import { useMemo, useState } from 'react';
import { useT } from '../../i18n';
import { ALL, MAX_FOLDER_DEPTH, UNFILED, canCreateIn, canMoveFolder, countByFolder, descendantsOf, flattenTree, type FolderView } from '../../lib/galleryModel';
import { createFolder, folderContents, moveFolder, moveItems, renameFolder } from '../../lib/galleryOps';
import { useGalleryUi } from '../../lib/galleryUi';
import { useStore } from '../../store/store';
import { projectOf } from '../../lib/projects';
import { Icon } from '../Icon';
import { MenuButton } from '../ui';
import { drag } from './dnd';
import { StorageMeter } from './StorageMeter';

export function FolderTree({ view, onView, onDelete }: { view: FolderView; onView: (v: FolderView) => void; onDelete: (folderId: string) => void }) {
  const t = useT();
  const s = useStore();
  const active = s.settings.activeProjectId;
  const folders = useMemo(() => s.folders.filter((f) => projectOf(f.projectId) === active), [s.folders, active]);
  const gallery = useMemo(() => s.gallery.filter((g) => projectOf(g.projectId) === active), [s.gallery, active]);
  const videos = useMemo(() => s.videos.filter((v) => projectOf(v.projectId) === active), [s.videos, active]);
  const openExport = useGalleryUi((x) => x.openExport);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('dacs:gallery-collapsed') || '{}');
    } catch {
      return {};
    }
  });
  const [over, setOver] = useState<{ id: string; pos: 'before' | 'inside' } | null>(null);
  // Images et vidéos autonomes comptent ensemble
  const counts = countByFolder(gallery, videos);
  const rows = flattenTree(folders, collapsed);
  const toggle = (id: string) =>
    setCollapsed((c) => {
      const n = { ...c, [id]: !c[id] };
      try {
        localStorage.setItem('dacs:gallery-collapsed', JSON.stringify(n));
      } catch {
        /* préférence d'affichage */
      }
      return n;
    });

  const newFolder = async (parentId: string | null) => {
    if (!canCreateIn(folders, parentId)) return s.toast(t('Pas plus de {n} niveaux de dossiers.', { n: MAX_FOLDER_DEPTH }), 'error');
    const name = (await s.ask(parentId ? t('Nom du sous-dossier') : t('Nom du dossier'), ''))?.trim();
    if (!name) return;
    const f = await createFolder(name, parentId);
    if (f) {
      if (parentId && collapsed[parentId]) toggle(parentId);
      onView(f.id);
    }
  };

  const total = (id: string) => {
    let n = counts.get(id) || 0;
    for (const d of descendantsOf(folders, id)) n += counts.get(d) || 0;
    return n;
  };

  // Glisser-déposer : images → dossier (déplacer) ; dossier → dossier (haut de la ligne = avant, sinon dedans)
  const dragOver = (e: React.DragEvent, id: string | null) => {
    if (drag.kind === 'images' && id !== ALL) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setOver({ id: id || UNFILED, pos: 'inside' });
    } else if (drag.kind === 'folder') {
      const target = id === UNFILED || id === ALL ? null : id;
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const pos = target && e.clientY - r.top < r.height * 0.3 ? 'before' : 'inside';
      const parent = pos === 'before' ? folders.find((f) => f.id === target)?.parentId ?? null : target;
      if (drag.ids[0] === target || !canMoveFolder(folders, drag.ids[0], parent)) return;
      e.preventDefault();
      setOver({ id: id || UNFILED, pos });
    }
  };
  const drop = async (e: React.DragEvent, id: string | null) => {
    e.preventDefault();
    const pos = over?.pos;
    setOver(null);
    if (drag.kind === 'images') {
      const target = id === UNFILED ? null : id;
      const n = await moveItems(drag.ids, target);
      if (n) s.toast(t('{n} élément(s) déplacé(s)', { n }), 'success');
    } else if (drag.kind === 'folder') {
      const target = id === UNFILED || id === ALL ? null : id;
      if (pos === 'before' && target) await moveFolder(drag.ids[0], folders.find((f) => f.id === target)?.parentId ?? null, target);
      else await moveFolder(drag.ids[0], target, null);
    }
    drag.kind = null;
  };
  const dropProps = (id: string | null) => ({
    onDragOver: (e: React.DragEvent) => dragOver(e, id),
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => drop(e, id),
  });

  return (
    <aside className="gallery-tree" aria-label={t('Dossiers de la galerie')}>
      <div className="gallery-tree-scroll">
        <button className={`tree-row fixed ${view === ALL ? 'on' : ''}`} onClick={() => onView(ALL)} data-folder="all">
          <Icon name="image" size={15} />
          <span className="grow ellipsis">{t('Toutes les images')}</span>
          <span className="tree-count">{gallery.length + videos.length}</span>
        </button>
        <button className={`tree-row fixed ${view === UNFILED ? 'on' : ''} ${over?.id === UNFILED ? 'drop-inside' : ''}`} onClick={() => onView(UNFILED)} data-folder="unfiled" {...dropProps(UNFILED)}>
          <Icon name="folder" size={15} />
          <span className="grow ellipsis">{t('Non classées')}</span>
          <span className="tree-count">{counts.get('') || 0}</span>
        </button>
        <div className="tree-sep row">
          <span className="grow">{t('Dossiers')}</span>
          <button className="icon-btn sm" title={t('Nouveau dossier')} onClick={() => newFolder(null)} data-action="folder-new">
            <Icon name="folderPlus" size={15} />
          </button>
        </div>
        {!rows.length && <div className="hint" style={{ padding: '2px 10px 8px' }}>{t('Aucun dossier. Créez-en un pour ranger un projet (ex. « Histoire A » > « Images » > « Scène 1 »).')}</div>}
        {rows.map(({ folder: f, depth, hasChildren }) => (
          <div
            key={f.id}
            className={`tree-row ${view === f.id ? 'on' : ''} ${over?.id === f.id ? 'drop-' + over.pos : ''}`}
            style={{ paddingLeft: 6 + depth * 14 }}
            draggable
            onDragStart={(e) => {
              drag.kind = 'folder';
              drag.ids = [f.id];
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', f.name);
            }}
            onDragEnd={() => ((drag.kind = null), setOver(null))}
            {...dropProps(f.id)}
            data-folder={f.name}
          >
            <button className="tree-chevron" onClick={() => hasChildren && toggle(f.id)} aria-label={collapsed[f.id] ? t('Déplier') : t('Replier')} style={{ visibility: hasChildren ? 'visible' : 'hidden' }}>
              <Icon name={collapsed[f.id] ? 'chevronRight' : 'chevronDown'} size={12} />
            </button>
            <button
              className="tree-name grow ellipsis"
              onClick={() => onView(f.id)}
              onDoubleClick={async () => {
                const v = await s.ask(t('Renommer le dossier'), f.name);
                if (v?.trim()) renameFolder(f.id, v);
              }}
              title={f.name}
            >
              <Icon name="folder" size={14} /> {f.name}
            </button>
            <span className="tree-count" title={t('{n} élément(s) dans ce dossier et ses sous-dossiers', { n: total(f.id) })}>
              {total(f.id)}
            </span>
            <MenuButton
              className="icon-btn sm tree-menu"
              title={t('Options du dossier')}
              align="right"
              items={() => [
                { label: t('Nouveau sous-dossier'), icon: 'folderPlus', onClick: () => newFolder(f.id), disabled: !canCreateIn(folders, f.id) },
                {
                  label: t('Renommer'),
                  icon: 'edit',
                  onClick: async () => {
                    const v = await s.ask(t('Renommer le dossier'), f.name);
                    if (v?.trim()) renameFolder(f.id, v);
                  },
                },
                { label: t('Exporter ce dossier (.zip)'), icon: 'download', onClick: () => openExport({ kind: 'folder', folderId: f.id, withSubfolders: true }) },
                { label: t('Monter à la racine'), icon: 'move', onClick: () => moveFolder(f.id, null), disabled: !f.parentId },
                { separator: true },
                { label: t('Supprimer…'), icon: 'trash', danger: true, onClick: () => onDelete(f.id) },
              ]}
            >
              <Icon name="more" size={14} />
            </MenuButton>
          </div>
        ))}
      </div>
      <StorageMeter compact />
    </aside>
  );
}

/** Texte de confirmation de suppression d'un dossier. */
export function folderSummary(id: string, t: (s: string, v?: Record<string, string | number>) => string) {
  const c = folderContents(id);
  return t('{i} image(s), {v} vidéo(s), {f} sous-dossier(s)', { i: c.images, v: c.videos, f: c.subfolders });
}
