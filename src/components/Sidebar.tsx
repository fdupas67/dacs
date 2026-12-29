/**
 * Barre latérale : nouvelle conversation, navigation (Chat / Image / Comparer / Réglages),
 * recherche (titres + contenu), filtre par tag, épinglées, dossiers, regroupement par date,
 * et menu par conversation (renommer, épingler, dossier, tags, dupliquer, exporter, supprimer).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n';
import { modKey, uid } from '../lib/util';
import { useResolvedMode } from './ThemeDecor';
import { APP_FULL_NAME, APP_NAME, APP_VERSION } from '../config/app-info';
import type { Conversation } from '../providers/types';
import { useStore } from '../store/store';
import { conversationExportItems } from './exportItems';
import { Icon } from './Icon';
import { ProjectSelector } from './ProjectSelector';
import { OllamaStatus } from './OllamaStatus';
import { MenuButton, type MenuItem } from './ui';

function dateGroup(ts: number, t: (s: string) => string) {
  const d = new Date(ts);
  const now = new Date();
  const day = 86400000;
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ts >= startToday) return t("Aujourd'hui");
  if (ts >= startToday - day) return t('Hier');
  if (ts >= startToday - 7 * day) return t('7 derniers jours');
  if (ts >= startToday - 30 * day) return t('30 derniers jours');
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function Sidebar() {
  const t = useT();
  const s = useStore();
  const { settings, conversations, activeId, view, streaming } = s;
  const resolvedMode = useResolvedMode();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const hasImage = settings.providers.some((p) => p.kind === 'image' && p.enabled);
  const hasVideo = settings.providers.some((p) => p.kind === 'video' && p.enabled);

  useEffect(() => {
    if (s.searchFocus) {
      searchRef.current?.focus();
      searchRef.current?.select();
    }
  }, [s.searchFocus]);

  const all = useMemo(() => Object.values(conversations).sort((a, b) => b.updatedAt - a.updatedAt), [conversations]);
  const tags = useMemo(() => [...new Set(all.flatMap((c) => c.tags))].sort(), [all]);

  const ql = q.trim().toLowerCase();
  const matches = (c: Conversation) => {
    if (tag && !c.tags.includes(tag)) return null;
    if (!ql) return { snippet: '', messageId: undefined as string | undefined, count: 0 };
    if (c.title.toLowerCase().includes(ql) || c.tags.some((x) => x.toLowerCase().includes(ql))) return { snippet: '', messageId: undefined as string | undefined, count: 0 };
    const hits = c.messages.filter((x) => x.content.toLowerCase().includes(ql));
    if (!hits.length) return null;
    const m = hits[0];
    const i = m.content.toLowerCase().indexOf(ql);
    return {
      snippet: '…' + m.content.slice(Math.max(0, i - 20), i + 50).replace(/\s+/g, ' ') + '…',
      messageId: m.id,
      // Nombre de messages supplémentaires contenant le terme, au-delà de celui affiché en extrait.
      count: hits.length - 1,
    };
  };

  const visible = all.map((c) => ({ c, m: matches(c) })).filter((x) => x.m) as { c: Conversation; m: { snippet: string; messageId?: string; count: number } }[];
  const pinned = visible.filter((x) => x.c.pinned);
  const folders = settings.folders.map((f) => ({ f, items: visible.filter((x) => !x.c.pinned && x.c.folder === f) }));
  const rest = visible.filter((x) => !x.c.pinned && (!x.c.folder || !settings.folders.includes(x.c.folder)));
  const byDate: { label: string; items: typeof rest }[] = [];
  for (const x of rest) {
    const label = dateGroup(x.c.updatedAt, t);
    const g = byDate.find((y) => y.label === label);
    if (g) g.items.push(x);
    else byDate.push({ label, items: [x] });
  }

  const itemMenu = (c: Conversation): MenuItem[] => [
    { label: t('Renommer'), icon: 'edit', onClick: async () => {
        const v = await s.ask(t('Renommer la conversation'), c.title);
        if (v?.trim()) s.updateConversation(c.id, (x) => void (x.title = v.trim()));
      } },
    { label: c.pinned ? t('Désépingler') : t('Épingler'), icon: 'pin', onClick: () => s.updateConversation(c.id, (x) => void (x.pinned = !x.pinned)) },
    { label: t('Modifier les tags'), icon: 'tag', onClick: async () => {
        const v = await s.ask(t('Tags (séparés par des virgules)'), c.tags.join(', '));
        if (v !== null) s.updateConversation(c.id, (x) => void (x.tags = [...new Set(v.split(',').map((y) => y.trim()).filter(Boolean))]));
      } },
    { header: t('Déplacer vers un dossier') },
    ...settings.folders.map((f) => ({ label: f, icon: c.folder === f ? 'check' : 'folder', onClick: () => s.updateConversation(c.id, (x) => void (x.folder = f)) })),
    { label: t('Aucun dossier'), icon: !c.folder ? 'check' : 'x', onClick: () => s.updateConversation(c.id, (x) => void (x.folder = '')) },
    { label: t('Nouveau dossier…'), icon: 'plus', onClick: async () => {
        const v = (await s.ask(t('Nom du dossier')))?.trim();
        if (!v) return;
        s.updateSettings((st) => void (!st.folders.includes(v) && st.folders.push(v)));
        s.updateConversation(c.id, (x) => void (x.folder = v));
      } },
    { separator: true },
    { label: t('Dupliquer'), icon: 'copy', onClick: () => s.newConversation({ ...structuredClone(c), id: uid(), title: `${c.title} (copie)`, createdAt: Date.now(), updatedAt: Date.now(), pinned: false }) },
    ...conversationExportItems(c),
    { separator: true },
    { label: t('Supprimer'), icon: 'trash', danger: true, onClick: async () => {
        if (!settings.behavior.confirmDelete || (await s.confirm(t('Supprimer « {title} » ? Cette action est définitive.', { title: c.title }), true))) s.deleteConversation(c.id);
      } },
  ];

  const renderItem = ({ c, m }: { c: Conversation; m: { snippet: string; messageId?: string; count: number } }) => (
    <div key={c.id}>
      <div className={`conv-item ${c.id === activeId && view === 'chat' ? 'on' : ''}`} onClick={() => s.selectConversation(c.id, m.messageId, q)} onDoubleClick={async () => {
          const v = await s.ask(t('Renommer la conversation'), c.title);
          if (v?.trim()) s.updateConversation(c.id, (x) => void (x.title = v.trim()));
        }} title={c.title}>
        {streaming[c.id] && <span className="dot" title={t('Génération en cours')} />}
        {c.pinned && <Icon name="pin" size={13} style={{ color: 'var(--text-3)', flexShrink: 0 }} />}
        <span className="title">{c.title}</span>
        {c.skillId && (
          <span className="conv-skill" title={t('Skill : {name}', { name: c.skillName || '' })}>
            <Icon name="skill" size={13} />
          </span>
        )}
        <MenuButton className="icon-btn sm more" items={() => itemMenu(c)} title={t('Options')} align="right">
          <Icon name="more" size={16} />
        </MenuButton>
      </div>
      {m.snippet && (
        <div className="conv-snippet">
          <span className="conv-snippet-text">{m.snippet}</span>
          {m.count > 0 && <span className="conv-snippet-more">+{m.count}</span>}
        </div>
      )}
    </div>
  );

  const group = ({ id, title, icon, items, onMenu }: { id: string; title: string; icon?: string; items: typeof visible; onMenu?: MenuItem[] }) =>
    items.length || onMenu ? (
      <div key={id}>
        <div className="row" style={{ gap: 0 }}>
          <button className="conv-group-title" onClick={() => setCollapsed((x) => ({ ...x, [id]: !x[id] }))}>
            <Icon name={collapsed[id] ? 'chevronRight' : 'chevronDown'} size={12} />
            {icon && <Icon name={icon} size={13} />}
            <span className="ellipsis">{title}</span>
            <span style={{ fontWeight: 400 }}>{items.length || ''}</span>
          </button>
          {onMenu && (
            <MenuButton className="icon-btn sm" items={onMenu} title={t('Options du dossier')} align="right">
              <Icon name="more" size={14} />
            </MenuButton>
          )}
        </div>
        {!collapsed[id] && items.map(renderItem)}
      </div>
    ) : null;

  const folderMenu = (f: string): MenuItem[] => [
    { label: t('Nouvelle conversation dans ce dossier'), icon: 'plus', onClick: () => s.newConversation({ folder: f }) },
    { label: t('Renommer le dossier'), icon: 'edit', onClick: async () => {
        const v = (await s.ask(t('Nom du dossier'), f))?.trim();
        if (!v || v === f) return;
        s.updateSettings((st) => void (st.folders = st.folders.map((x) => (x === f ? v : x))));
        Object.values(conversations).filter((c) => c.folder === f).forEach((c) => s.updateConversation(c.id, (x) => void (x.folder = v)));
      } },
    { label: t('Supprimer le dossier (garde les conversations)'), icon: 'trash', danger: true, onClick: () => {
        s.updateSettings((st) => void (st.folders = st.folders.filter((x) => x !== f)));
        Object.values(conversations).filter((c) => c.folder === f).forEach((c) => s.updateConversation(c.id, (x) => void (x.folder = '')));
      } },
  ];

  return (
    <>
      {s.sidebarOpen && <div className="backdrop sidebar-backdrop" onClick={() => s.set({ sidebarOpen: false })} />}
      <aside className={`sidebar ${s.sidebarOpen ? '' : 'closed'}`} aria-label={t('Conversations')}>
        <div className="sidebar-head">
          <div className="brand">
            {/* Logo DACS (public/logo.png, version 2× pour les écrans haute densité) */}
            <img className="brand-logo" src="./logo.png" srcSet="./logo.png 1x, ./logo@2x.png 2x" alt="" width={46} height={34} draggable={false} />
            <span className="brand-text">
              <span className="brand-name">
                {APP_NAME} <span className="app-version" title={t('Version de DACS')}>v{APP_VERSION}</span>
              </span>
              <span className="brand-sub">{APP_FULL_NAME}</span>
            </span>
          </div>
          <button className="icon-btn" title={`${t('Masquer la barre latérale')} (${modKey}+B)`} onClick={() => s.set({ sidebarOpen: false })}>
            <Icon name="sidebar" />
          </button>
        </div>
        <div className="sidebar-actions">
          <ProjectSelector />
          <button className="nav-item" onClick={() => s.newConversation()} data-tour="new-chat">
            <Icon name="plus" /> {t('Nouvelle conversation')} <span className="kbd hide-mobile">{modKey}+⇧+O</span>
          </button>
          <button className={`nav-item ${view === 'image' ? 'on' : ''}`} onClick={() => s.setView('image')} data-nav="image" title={hasImage ? '' : t('Aucun fournisseur d\'images actif')}>
            <Icon name="image" /> {t('Images')} {!hasImage && <span className="badge" style={{ marginLeft: 'auto' }}>{t('inactif')}</span>}
          </button>
          <button className={`nav-item ${view === 'video' ? 'on' : ''}`} onClick={() => s.setView('video')} data-nav="video" title={hasVideo ? '' : t('Aucun fournisseur de vidéos actif')}>
            <Icon name="video" /> {t('Vidéo')} {!hasVideo && <span className="badge" style={{ marginLeft: 'auto' }}>{t('inactif')}</span>}
          </button>
          <button className={`nav-item ${view === 'bdalbum' ? 'on' : ''}`} onClick={() => s.setView('bdalbum')} data-nav="bdalbum">
            <Icon name="book" /> {t('Album BD')} {settings.bdAlbum.imageIds.length > 0 && <span className="badge" style={{ marginLeft: 'auto' }}>{settings.bdAlbum.imageIds.length}</span>}
          </button>
          <button className={`nav-item ${view === 'storyboard' ? 'on' : ''}`} onClick={() => s.setView('storyboard')} data-nav="storyboard" title={hasImage ? '' : t('Aucun fournisseur d\'images actif')}>
            <Icon name="grid" /> {t('Storyboard')}
          </button>
          <button className={`nav-item ${view === 'studio' ? 'on' : ''}`} onClick={() => s.setView('studio')}>
            <Icon name="wand" /> {t('Studio de prompts')}
          </button>
          <button className={`nav-item ${view === 'skills' ? 'on' : ''}`} onClick={() => s.setView('skills')} data-nav="skills">
            <Icon name="skill" /> {t('Skills')} <span className="badge" style={{ marginLeft: 'auto' }}>{settings.skills.length}</span>
          </button>
          <button className={`nav-item ${view === 'compare' ? 'on' : ''}`} onClick={() => s.setView('compare')}>
            <Icon name="columns" /> {t('Comparer des modèles')}
          </button>
          <button className={`nav-item ${view === 'help' ? 'on' : ''}`} onClick={() => s.setView('help')} data-nav="help">
            <Icon name="help" /> {t('Aide')}
          </button>
        </div>
        <div className="search-box">
          <Icon name="search" size={15} />
          <input ref={searchRef} className="input" placeholder={`${t('Rechercher…')}  ${modKey}+K`} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQ('')} aria-label={t('Rechercher dans les conversations')} />
        </div>
        {tags.length > 0 && (
          <div className="tag-filter">
            {tags.map((x) => (
              <button key={x} className={`tag-chip ${tag === x ? 'on' : ''}`} onClick={() => setTag(tag === x ? null : x)}>
                #{x}
              </button>
            ))}
          </div>
        )}
        <nav className="conv-list">
          {group({ id: '__pinned', title: t('Épinglées'), icon: 'pin', items: pinned })}
          {folders.map(({ f, items }) => (ql || tag) && !items.length ? null : group({ id: 'f:' + f, title: f, icon: 'folder', items, onMenu: folderMenu(f) }))}
          {byDate.map((g) => group({ id: 'd:' + g.label, title: g.label, items: g.items }))}
          {!visible.length && <div className="hint" style={{ padding: '16px 10px' }}>{ql || tag ? t('Aucun résultat.') : t('Aucune conversation pour l\'instant.')}</div>}
          <button
            className="conv-group-title"
            onClick={async () => {
              const v = (await s.ask(t('Nom du dossier')))?.trim();
              if (v) s.updateSettings((st) => void (!st.folders.includes(v) && st.folders.push(v)));
            }}
          >
            <Icon name="plus" size={12} /> {t('Nouveau dossier')}
          </button>
        </nav>
        <div className="sidebar-foot">
          <OllamaStatus />
          <button className={`nav-item ${view === 'settings' ? 'on' : ''}`} onClick={() => s.setView('settings')} data-nav="settings">
            <Icon name="settings" /> {t('Réglages')} <span className="kbd hide-mobile">{modKey}+,</span>
          </button>
          <button
            className="nav-item"
            data-tour="theme"
            onClick={() =>
              s.updateSettings((st) => {
                const order = ['light', 'dark', 'auto', 'system'] as const;
                st.appearance.theme = order[(order.indexOf(st.appearance.theme) + 1) % order.length];
              })
            }
          >
            <Icon name={resolvedMode === 'dark' ? 'moon' : 'sun'} /> {t('Thème')} :{' '}
            {t(
              settings.appearance.theme === 'light'
                ? 'Clair'
                : settings.appearance.theme === 'dark'
                  ? 'Sombre'
                  : settings.appearance.theme === 'auto'
                    ? 'Auto'
                    : 'Système'
            )}
          </button>
        </div>
      </aside>
    </>
  );
}
