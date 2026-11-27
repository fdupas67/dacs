/**
 * Vue Skills : bibliothèque de rôles d'experts groupés par domaine (recherche, compteurs),
 * éditeur (nom, description, domaine, modèle recommandé, température, instructions markdown),
 * import / export au format SKILL.md (un ou plusieurs fichiers, ou texte collé) et gestion des domaines.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Markdown } from '../components/Markdown';
import { MenuButton, Modal, type MenuItem } from '../components/ui';
import { useT } from '../i18n';
import { parseSkillMd, skillToMd, splitPastedSkills, type ParsedSkill, type Skill } from '../lib/skills';
import { download, slug, uid } from '../lib/util';
import { allChatModels, useStore } from '../store/store';

const NO_DOMAIN = '';

/** Ajoute un domaine s'il n'existe pas encore (renvoie son nom nettoyé). */
function addDomain(name: string): string {
  const v = name.trim();
  if (!v) return '';
  const st = useStore.getState();
  if (!st.settings.skillDomains.includes(v)) st.updateSettings((s) => void s.skillDomains.push(v));
  return v;
}

/** Demande le nom d'un nouveau domaine et le crée. */
async function askNewDomain(t: (s: string) => string): Promise<string> {
  const v = await useStore.getState().ask(t('Nom du nouveau domaine'));
  return v ? addDomain(v) : '';
}

/** Liste déroulante des domaines (avec « Sans domaine » et « Nouveau domaine… »). */
export function DomainSelect({ value, onChange, allowEmpty = true, placeholder, field }: { value: string; onChange: (v: string) => void; allowEmpty?: boolean; placeholder?: string; field?: string }) {
  const t = useT();
  const domains = useStore((s) => s.settings.skillDomains);
  const list = value && !domains.includes(value) ? [...domains, value] : domains;
  return (
    <select
      className="select"
      data-field={field}
      value={value}
      onChange={async (e) => {
        if (e.target.value === '__new') {
          const d = await askNewDomain(t);
          if (d) onChange(d);
          return;
        }
        onChange(e.target.value);
      }}
    >
      {placeholder !== undefined && !value && (
        <option value="" disabled={!allowEmpty}>
          {placeholder}
        </option>
      )}
      {allowEmpty && placeholder === undefined && <option value={NO_DOMAIN}>{t('Sans domaine')}</option>}
      {list.map((d) => (
        <option key={d} value={d}>
          {d}
        </option>
      ))}
      <option value="__new">＋ {t('Nouveau domaine…')}</option>
    </select>
  );
}

/** Liste déroulante des modèles configurés (groupés par fournisseur). */
function ModelSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const models = useMemo(() => allChatModels(settings), [settings]);
  const groups = settings.providers.filter((p) => p.kind === 'chat' && p.enabled && models.some((m) => m.providerId === p.id));
  const known = !value || models.some((m) => `${m.providerId}::${m.id}` === value);
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('Aucun (modèle de la conversation)')}</option>
      {!known && <option value={value}>{value} ({t('introuvable')})</option>}
      {groups.map((p) => (
        <optgroup key={p.id} label={p.name}>
          {models
            .filter((m) => m.providerId === p.id)
            .map((m) => (
              <option key={m.id} value={`${p.id}::${m.id}`}>
                {m.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

/** Nom affiché d'une référence de modèle (alias / nom détecté), ou la référence brute. */
export function modelLabel(ref: string | undefined): string {
  if (!ref) return '';
  const s = useStore.getState().settings;
  const m = allChatModels(s).find((x) => `${x.providerId}::${x.id}` === ref);
  return m ? m.name : ref.split('::').pop() || ref;
}

function exportSkill(sk: Pick<Skill, 'name' | 'description' | 'instructions' | 'domain' | 'model' | 'temperature' | 'maxTokens'>) {
  download(`${slug(sk.name) || 'skill'}.md`, skillToMd(sk), 'text/markdown');
}

const blankSkill = (domain = ''): Skill => ({ id: 'skill-' + uid(), name: '', description: '', domain, instructions: '', updatedAt: 0 });

/** Éditeur d'un skill (brouillon local, enregistré sur demande). */
function SkillEditor({ initial, isNew, onClose, onSaved }: { initial: Skill; isNew: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const t = useT();
  const s = useStore();
  const [d, setD] = useState<Skill>(initial);
  const [preview, setPreview] = useState(false);
  const dirty = isNew || JSON.stringify({ ...d, updatedAt: 0 }) !== JSON.stringify({ ...initial, updatedAt: 0 });
  const up = (patch: Partial<Skill>) => setD((x) => ({ ...x, ...patch }));
  const valid = d.name.trim() && d.instructions.trim();

  const save = () => {
    if (!valid) {
      s.toast(t('Donnez au moins un nom et des instructions au skill.'), 'error');
      return;
    }
    const clean: Skill = { ...d, name: d.name.trim(), description: d.description.trim(), updatedAt: Date.now() };
    if (clean.temperature === undefined) delete clean.temperature;
    if (clean.maxTokens === undefined) delete clean.maxTokens;
    if (!clean.model) delete clean.model;
    s.updateSettings((st) => {
      const i = st.skills.findIndex((x) => x.id === clean.id);
      if (i >= 0) st.skills[i] = clean;
      else st.skills.push(clean);
    });
    // Les conversations qui utilisent ce skill affichent son nouveau nom
    for (const c of Object.values(s.conversations)) if (c.skillId === clean.id && c.skillName !== clean.name) s.updateConversation(c.id, (x) => void (x.skillName = clean.name));
    s.toast(t('Skill « {name} » enregistré', { name: clean.name }), 'success');
    setD(clean);
    onSaved(clean.id);
  };

  const duplicate = () => {
    const copy: Skill = { ...structuredClone(d), id: 'skill-' + uid(), name: `${d.name || t('Skill')} (${t('copie')})`, updatedAt: Date.now() };
    s.updateSettings((st) => void st.skills.push(copy));
    s.toast(t('Skill dupliqué'), 'success');
    onSaved(copy.id);
  };

  const remove = async () => {
    if (!(await s.confirm(t('Supprimer le skill « {name} » ? Cette action est définitive.', { name: d.name || t('sans nom') }), true))) return;
    s.updateSettings((st) => void (st.skills = st.skills.filter((x) => x.id !== d.id)));
    s.toast(t('Skill supprimé'), 'info');
    onClose();
  };

  const startChat = () => {
    if (dirty) save();
    const id = s.newConversation({ skillId: d.id, skillName: d.name.trim() });
    if (d.model) s.updateConversation(id, (c) => void (c.model = c.model || d.model!));
  };

  return (
    <div className="skill-editor" data-skill-editor={d.id}>
      <div className="skill-editor-head">
        <button className="btn small ghost skills-back" onClick={onClose}>
          <Icon name="chevronRight" size={14} style={{ transform: 'rotate(180deg)' }} /> {t('Bibliothèque')}
        </button>
        <h2 className="grow ellipsis">{isNew ? t('Nouveau skill') : d.name || t('Skill sans nom')}</h2>
        {dirty && !isNew && <span className="badge yellow">{t('modifications non enregistrées')}</span>}
      </div>
      <div className="row wrap skill-actions">
        <button className="btn primary small" onClick={save} disabled={!dirty && !isNew}>
          <Icon name="check" size={14} /> {t('Enregistrer')}
        </button>
        {!isNew && (
          <>
            <button className="btn small" onClick={duplicate}>
              <Icon name="copy" size={14} /> {t('Dupliquer')}
            </button>
            <button className="btn small" onClick={() => exportSkill(d)} disabled={!d.name.trim()}>
              <Icon name="download" size={14} /> {t('Exporter (SKILL.md)')}
            </button>
            <button className="btn small" onClick={startChat} disabled={!valid}>
              <Icon name="chat" size={14} /> {t('Utiliser dans une conversation')}
            </button>
            <span className="grow" />
            <button className="btn small danger" onClick={remove}>
              <Icon name="trash" size={14} /> {t('Supprimer')}
            </button>
          </>
        )}
      </div>
      <div className="grid-2">
        <div className="field">
          <label>{t('Nom')}</label>
          <input className="input" data-field="skill-name" value={d.name} placeholder={t('ex. Script doctor')} onChange={(e) => up({ name: e.target.value })} />
        </div>
        <div className="field">
          <label>{t('Domaine')}</label>
          <DomainSelect value={d.domain} onChange={(v) => up({ domain: v })} />
        </div>
      </div>
      <div className="field">
        <label>{t('Description courte (1-2 phrases)')}</label>
        <textarea className="textarea" rows={2} style={{ minHeight: 54 }} data-field="skill-description" value={d.description} placeholder={t('À quoi sert ce skill ?')} onChange={(e) => up({ description: e.target.value })} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label>{t('Modèle recommandé (optionnel)')}</label>
          <ModelSelect value={d.model || ''} onChange={(v) => up({ model: v || undefined })} />
        </div>
        <div className="grid-2" style={{ gap: 10 }}>
          <div className="field">
            <label>
              <input type="checkbox" style={{ accentColor: 'var(--accent)' }} checked={d.temperature !== undefined} onChange={(e) => up({ temperature: e.target.checked ? 0.7 : undefined })} /> {t('Température')}
            </label>
            <input className="input" type="number" min={0} max={2} step={0.1} data-field="skill-temperature" disabled={d.temperature === undefined} value={d.temperature ?? ''} placeholder={t('conversation')} onChange={(e) => up({ temperature: e.target.value === '' ? undefined : Math.min(2, Math.max(0, Number(e.target.value))) })} />
          </div>
          <div className="field">
            <label>{t('Max tokens')}</label>
            <input className="input" type="number" min={1} step={256} value={d.maxTokens ?? ''} placeholder={t('conversation')} onChange={(e) => up({ maxTokens: e.target.value === '' ? undefined : Math.max(1, Math.round(Number(e.target.value))) })} />
          </div>
        </div>
      </div>
      <div className="field">
        <label className="row" style={{ justifyContent: 'space-between' }}>
          <span>{t('Instructions (markdown) — envoyées comme prompt système')}</span>
          <span className="segmented" role="radiogroup">
            <button type="button" role="radio" aria-checked={!preview} className={!preview ? 'on' : ''} onClick={() => setPreview(false)}>
              {t('Écrire')}
            </button>
            <button type="button" role="radio" aria-checked={preview} className={preview ? 'on' : ''} onClick={() => setPreview(true)}>
              {t('Aperçu')}
            </button>
          </span>
        </label>
        {preview ? (
          <div className="skill-preview">{d.instructions.trim() ? <Markdown text={d.instructions} /> : <span className="hint">{t('Rien à afficher.')}</span>}</div>
        ) : (
          <textarea className="textarea mono skill-instructions" data-field="skill-instructions" value={d.instructions} placeholder={t('# Rôle\nTu es…\n\n# Méthode\n1. …')} onChange={(e) => up({ instructions: e.target.value })} spellCheck={false} />
        )}
        <div className="hint">
          {t('{n} caractères', { n: d.instructions.length })} · {t("Quand ce skill est actif dans une conversation, ces instructions sont envoyées au modèle avant vos messages.")}
        </div>
      </div>
      {isNew && (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button className="btn primary" onClick={save}>
            <Icon name="check" size={14} /> {t('Créer le skill')}
          </button>
        </div>
      )}
    </div>
  );
}

interface ImportRow extends ParsedSkill {
  key: string;
  include: boolean;
  chosenDomain: string;
}

/** Import de fichiers SKILL.md (un ou plusieurs) ou de texte collé, avec choix du domaine. */
function SkillImportModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'files' | 'paste'>('files');
  const [pasted, setPasted] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [allDomain, setAllDomain] = useState('');
  const domains = s.settings.skillDomains;

  const toRows = (parsed: ParsedSkill[]) =>
    parsed.map((p) => ({ ...p, key: uid(), include: true, chosenDomain: p.domain || allDomain }));

  const readFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const parsed: ParsedSkill[] = [];
    for (const f of Array.from(files)) {
      const text = await f.text();
      parsed.push(parseSkillMd(text, f.name));
    }
    setRows((r) => [...r, ...toRows(parsed)]);
  };

  const analyse = () => {
    const parts = splitPastedSkills(pasted);
    if (!parts.length) return;
    setRows((r) => [...r, ...toRows(parts.map((x) => parseSkillMd(x)))]);
    setPasted('');
  };

  const upRow = (key: string, patch: Partial<ImportRow>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const chosen = rows.filter((r) => r.include);
  const missingDomain = chosen.some((r) => !r.chosenDomain);

  const doImport = () => {
    const now = Date.now();
    const created: Skill[] = chosen.map((r) => ({
      id: 'skill-' + uid() + Math.random().toString(36).slice(2, 5),
      name: r.name.trim() || t('Skill importé'),
      description: r.description.trim(),
      domain: r.chosenDomain,
      instructions: r.instructions,
      ...(r.model ? { model: r.model } : {}),
      ...(r.temperature !== undefined ? { temperature: r.temperature } : {}),
      ...(r.maxTokens !== undefined ? { maxTokens: r.maxTokens } : {}),
      updatedAt: now,
    }));
    s.updateSettings((st) => {
      for (const d of new Set(created.map((x) => x.domain))) if (d && !st.skillDomains.includes(d)) st.skillDomains.push(d);
      st.skills.push(...created);
    });
    s.toast(t('{n} skill(s) importé(s)', { n: created.length }), 'success');
    onClose();
  };

  return (
    <Modal
      title={t('Importer des skills (SKILL.md)')}
      icon="upload"
      wide
      onClose={onClose}
      footer={
        <>
          {missingDomain && <span className="hint grow" style={{ color: 'var(--warn)' }}>{t('Choisissez un domaine pour chaque skill.')}</span>}
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button className="btn primary" disabled={!chosen.length || missingDomain} onClick={doImport} data-action="skill-import-confirm">
            <Icon name="check" size={14} /> {t('Importer {n} skill(s)', { n: chosen.length })}
          </button>
        </>
      }
    >
      <p className="hint" style={{ marginTop: 0 }}>
        {t("Format SKILL.md : un en-tête YAML entre deux lignes « --- » (name: …, description: …) suivi des instructions en markdown. Le nom et la description sont repris de l'en-tête, tout le reste devient les instructions.")}
      </p>
      <div className="segmented" role="radiogroup" style={{ marginBottom: 12 }}>
        <button type="button" role="radio" aria-checked={mode === 'files'} className={mode === 'files' ? 'on' : ''} onClick={() => setMode('files')}>
          {t('Fichiers .md')}
        </button>
        <button type="button" role="radio" aria-checked={mode === 'paste'} className={mode === 'paste' ? 'on' : ''} onClick={() => setMode('paste')}>
          {t('Coller le texte')}
        </button>
      </div>
      {mode === 'files' ? (
        <div
          className="skill-drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            readFiles(e.dataTransfer.files);
          }}
        >
          <Icon name="upload" size={22} />
          <div>{t('Déposez un ou plusieurs fichiers .md ici, ou')}</div>
          <button className="btn small" onClick={() => fileRef.current?.click()}>
            {t('Choisir des fichiers…')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            multiple
            hidden
            onChange={(e) => {
              readFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      ) : (
        <div className="field">
          <textarea className="textarea mono" rows={8} data-field="skill-paste" value={pasted} placeholder={'---\nname: mon-skill\ndescription: Ce que fait ce skill.\n---\n\n# Instructions\n…'} onChange={(e) => setPasted(e.target.value)} />
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
            <button className="btn small" disabled={!pasted.trim()} onClick={analyse} data-action="skill-paste-parse">
              <Icon name="check" size={14} /> {t('Analyser le texte')}
            </button>
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="row wrap" style={{ margin: '14px 0 8px', gap: 8 }}>
            <strong className="grow">{t('{n} skill(s) prêt(s) à importer', { n: rows.length })}</strong>
            <span className="small">{t('Domaine pour tous :')}</span>
            <div style={{ minWidth: 200 }}>
              <DomainSelect
                value={allDomain}
                allowEmpty={false}
                field="skill-import-domain"
                placeholder={t('— Choisir —')}
                onChange={(v) => {
                  setAllDomain(v);
                  setRows((r) => r.map((x) => ({ ...x, chosenDomain: v })));
                }}
              />
            </div>
          </div>
          <div className="skill-import-list">
            {rows.map((r) => (
              <div key={r.key} className={`skill-import-row ${r.include ? '' : 'off'}`}>
                <input type="checkbox" style={{ accentColor: 'var(--accent)' }} checked={r.include} onChange={(e) => upRow(r.key, { include: e.target.checked })} aria-label={t('Importer ce skill')} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <input className="input" value={r.name} onChange={(e) => upRow(r.key, { name: e.target.value })} aria-label={t('Nom')} />
                  <input className="input" style={{ marginTop: 4 }} value={r.description} placeholder={t('Description')} onChange={(e) => upRow(r.key, { description: e.target.value })} aria-label={t('Description')} />
                  <div className="hint">
                    {r.fileName ? `${r.fileName} · ` : ''}
                    {t('{n} caractères d’instructions', { n: r.instructions.length })}
                    {!r.hasFrontmatter && <span style={{ color: 'var(--warn)' }}> · {t('pas d’en-tête YAML : nom déduit du titre ou du fichier')}</span>}
                    {r.domain && !domains.includes(r.domain) && <span> · {t('nouveau domaine « {d} »', { d: r.domain })}</span>}
                  </div>
                </div>
                <div style={{ width: 200, flexShrink: 0 }}>
                  <DomainSelect value={r.chosenDomain} allowEmpty={false} placeholder={t('— Domaine —')} onChange={(v) => upRow(r.key, { chosenDomain: v })} />
                </div>
                <button className="icon-btn sm" title={t('Retirer')} onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}>
                  <Icon name="x" size={14} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

export function SkillsView() {
  const t = useT();
  const s = useStore();
  const { skills, skillDomains } = s.settings;
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Skill | null>(null);
  const [importing, setImporting] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  // Ouverture directe depuis le chat (« Modifier ce skill »)
  useEffect(() => {
    if (s.skillEdit) {
      setSelected(s.skillEdit);
      setDraft(null);
      useStore.setState({ skillEdit: null });
    }
  }, [s.skillEdit]);

  const ql = q.trim().toLowerCase();
  const match = (x: Skill) => !ql || x.name.toLowerCase().includes(ql) || x.description.toLowerCase().includes(ql);
  const orphanDomains = [...new Set(skills.map((x) => x.domain).filter((d) => d && !skillDomains.includes(d)))];
  const groups = [...skillDomains, ...orphanDomains, NO_DOMAIN].map((d) => {
    const all = skills.filter((x) => (x.domain || NO_DOMAIN) === d);
    return { domain: d, total: all.length, items: all.filter(match).sort((a, b) => a.name.localeCompare(b.name)) };
  });
  const found = groups.reduce((n, g) => n + g.items.length, 0);
  const current = draft || skills.find((x) => x.id === selected) || null;
  const editing = !!current;

  const domainMenu = (d: string): MenuItem[] => [
    { label: t('Nouveau skill dans ce domaine'), icon: 'plus', onClick: () => (setSelected(null), setDraft(blankSkill(d))) },
    {
      label: t('Renommer le domaine'),
      icon: 'edit',
      onClick: async () => {
        const v = (await s.ask(t('Nouveau nom du domaine'), d))?.trim();
        if (!v || v === d) return;
        s.updateSettings((st) => {
          st.skillDomains = st.skillDomains.includes(v) ? st.skillDomains.filter((x) => x !== d) : st.skillDomains.map((x) => (x === d ? v : x));
          st.skills.forEach((x) => x.domain === d && (x.domain = v));
        });
      },
    },
    {
      label: t('Supprimer le domaine (garde les skills)'),
      icon: 'trash',
      danger: true,
      onClick: async () => {
        const n = skills.filter((x) => x.domain === d).length;
        if (!(await s.confirm(n ? t('Supprimer le domaine « {d} » ? Ses {n} skill(s) passent dans « Sans domaine ».', { d, n }) : t('Supprimer le domaine « {d} » ?', { d, n }), true))) return;
        s.updateSettings((st) => {
          st.skillDomains = st.skillDomains.filter((x) => x !== d);
          st.skills.forEach((x) => x.domain === d && (x.domain = NO_DOMAIN));
        });
      },
    },
  ];

  return (
    <div className="main-col">
      <header className="header bordered">
        {!s.sidebarOpen && (
          <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
            <Icon name="sidebar" />
          </button>
        )}
        <Icon name="skill" />
        <span className="header-title">{t('Skills')}</span>
        <span className="badge hide-mobile">{skills.length}</span>
        <span className="header-spacer" />
        <button className="btn small" onClick={() => setImporting(true)} data-action="skill-import">
          <Icon name="upload" size={14} /> <span className="hide-mobile">{t('Importer SKILL.md')}</span>
        </button>
        <button className="btn small primary" onClick={() => (setSelected(null), setDraft(blankSkill(skillDomains[0] || '')))} data-action="skill-new">
          <Icon name="plus" size={14} /> {t('Nouveau skill')}
        </button>
      </header>
      <div className={`skills-layout ${editing ? 'editing' : ''}`}>
        <aside className="skills-list">
          <div className="search-box" style={{ margin: '10px 12px 6px' }}>
            <Icon name="search" size={15} />
            <input className="input" placeholder={t('Rechercher un skill (nom, description)…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Rechercher un skill')} data-field="skill-search" />
          </div>
          {ql && <div className="hint" style={{ padding: '0 14px 6px' }}>{t('{n} résultat(s)', { n: found })}</div>}
          <div className="skills-groups">
            {groups.map((g) => {
              if (g.domain === NO_DOMAIN && !g.total) return null;
              if (ql && !g.items.length) return null;
              const key = g.domain || '__none';
              return (
                <div key={key} className="skills-group" data-domain={g.domain || 'none'}>
                  <div className="row" style={{ gap: 0 }}>
                    <button className="conv-group-title" onClick={() => setCollapsed((x) => ({ ...x, [key]: !x[key] }))}>
                      <Icon name={collapsed[key] ? 'chevronRight' : 'chevronDown'} size={12} />
                      <span className="ellipsis">{g.domain || t('Sans domaine')}</span>
                      <span className="skill-count">{ql ? `${g.items.length}/${g.total}` : g.total}</span>
                    </button>
                    {g.domain && (
                      <MenuButton className="icon-btn sm" items={() => domainMenu(g.domain)} title={t('Options du domaine')} align="right">
                        <Icon name="more" size={14} />
                      </MenuButton>
                    )}
                  </div>
                  {!collapsed[key] &&
                    (g.items.length ? (
                      g.items.map((x) => (
                        <button key={x.id} className={`skill-item ${current?.id === x.id ? 'on' : ''}`} onClick={() => (setDraft(null), setSelected(x.id))} data-skill={x.name}>
                          <span className="skill-item-name ellipsis">{x.name}</span>
                          {x.description && <span className="skill-item-desc">{x.description}</span>}
                          {x.model && (
                            <span className="badge" style={{ alignSelf: 'flex-start', marginTop: 3 }}>
                              <Icon name="cpu" size={11} /> {modelLabel(x.model)}
                            </span>
                          )}
                        </button>
                      ))
                    ) : (
                      <div className="hint" style={{ padding: '2px 14px 8px 28px' }}>{t('Aucun skill.')}</div>
                    ))}
                </div>
              );
            })}
            <button
              className="conv-group-title"
              style={{ marginTop: 6 }}
              onClick={async () => {
                const d = await askNewDomain(t);
                if (d) s.toast(t('Domaine « {d} » créé', { d }), 'success');
              }}
            >
              <Icon name="plus" size={12} /> {t('Nouveau domaine')}
            </button>
          </div>
        </aside>
        <section className="skills-main">
          {current ? (
            <SkillEditor
              key={current.id}
              initial={current}
              isNew={!!draft}
              onClose={() => (setDraft(null), setSelected(null))}
              onSaved={(id) => (setDraft(null), setSelected(id))}
            />
          ) : (
            <div className="skills-empty">
              <Icon name="skill" size={36} />
              <h2>{t('Bibliothèque de skills')}</h2>
              <p className="hint" style={{ maxWidth: 560, margin: '0 auto 16px' }}>
                {t("Un skill est un rôle d'expert réutilisable : ses instructions configurent l'assistant pour une tâche précise. Choisissez-en un à gauche pour le modifier, ou activez-le dans une conversation avec le sélecteur « Skill » à côté du modèle.")}
              </p>
              <div className="row wrap" style={{ justifyContent: 'center' }}>
                <button className="btn primary" onClick={() => setDraft(blankSkill(skillDomains[0] || ''))}>
                  <Icon name="plus" size={14} /> {t('Nouveau skill')}
                </button>
                <button className="btn" onClick={() => setImporting(true)}>
                  <Icon name="upload" size={14} /> {t('Importer SKILL.md')}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
      {importing && <SkillImportModal onClose={() => setImporting(false)} />}
    </div>
  );
}
