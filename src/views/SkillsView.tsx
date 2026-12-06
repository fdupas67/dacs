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
import { exportSkillsZip, mergeImportedSkills, readSkillEntries, sameSkillName, unzipTextEntries, type ArchivedSkill, type ConflictChoice, type ImportItem } from '../lib/skillArchive';
import { compareVersions, isDefaultSkill, normVersion, parseSkillMd, skillToMd, splitPastedSkills, type ParsedSkill, type Skill, type SkillChangelogEntry, type SkillReference } from '../lib/skills';
import { AUTHOR } from '../config/app-info';
import { ChangelogSection, versionLabel } from './SkillVersions';
import { HelpTip } from '../components/HelpTip';
import { download, formatBytes, slug, uid } from '../lib/util';
import { allChatModels, useStore } from '../store/store';

const NO_DOMAIN = '';

/** Comparaison de noms de skills (casse, accents et espaces ignorés). */
const sameName = sameSkillName;

/** Export en archive .zip (tout, un domaine ou un skill) avec message de confirmation. */
function exportZip(list: Skill[], portee: 'tout' | 'domaine' | 'skill', label: string, t: (s: string, v?: Record<string, string | number>) => string) {
  const st = useStore.getState();
  if (!list.length) {
    st.toast(t('Aucun skill à exporter.'), 'info');
    return;
  }
  try {
    // Seuls les skills et les domaines sont lus : ni clé API, ni adresse, ni conversation
    const { count, size } = exportSkillsZip(list, st.settings.skillDomains, portee, label);
    st.toast(t('{n} skill(s) exporté(s) dans une archive .zip ({size}).', { n: count, size: formatBytes(size) }), 'success');
  } catch (e) {
    st.toast(t('Export impossible : ') + (e as Error).message, 'error');
  }
}

const newRefId = () => 'ref-' + uid() + Math.random().toString(36).slice(2, 5);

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

const blankSkill = (domain = ''): Skill => ({ id: 'skill-' + uid(), name: '', description: '', domain, instructions: '', updatedAt: 0, version: '1.0', author: AUTHOR });

/** Choix du skill parent pour transformer un skill en fichier de référence de ce parent. */
function AttachModal({ skill, onClose, onDone }: { skill: Skill; onClose: () => void; onDone: (parentId: string) => void }) {
  const t = useT();
  const s = useStore();
  const { skills, skillDomains } = s.settings;
  const [parent, setParent] = useState('');
  const others = skills.filter((x) => x.id !== skill.id);
  const domains = [...skillDomains, ...new Set(others.map((x) => x.domain).filter((d) => d && !skillDomains.includes(d))), ''];
  const attach = () => {
    const p = skills.find((x) => x.id === parent);
    if (!p) return;
    const moved: SkillReference[] = [
      { id: newRefId(), name: skill.name, content: skill.instructions, addedAt: Date.now() },
      // Ses propres fichiers de référence suivent aussi
      ...(skill.references || []).map((r) => ({ ...r, id: newRefId() })),
    ];
    s.updateSettings((st) => {
      const target = st.skills.find((x) => x.id === parent);
      if (!target) return;
      target.references = [...(target.references || []), ...moved];
      target.updatedAt = Date.now();
      st.skills = st.skills.filter((x) => x.id !== skill.id);
    });
    s.toast(t('« {a} » est maintenant un fichier de référence de « {b} ».', { a: skill.name, b: p.name }), 'success');
    onDone(parent);
  };
  return (
    <Modal
      title={t('Rattacher à un skill…')}
      icon="skill"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button className="btn primary" disabled={!parent} onClick={attach} data-action="attach-confirm">
            <Icon name="check" size={14} /> {t('Rattacher')}
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        {t('« {name} » deviendra un fichier de référence du skill choisi : il ne sera plus listé comme skill, et son contenu sera envoyé au modèle seulement quand ce skill parent est actif.', { name: skill.name })}
      </p>
      <div className="field">
        <label>{t('Skill parent')}</label>
        <select className="select" value={parent} onChange={(e) => setParent(e.target.value)} data-field="attach-parent">
          <option value="">{t('— Choisir le skill parent —')}</option>
          {domains.map((d) => {
            const list = others.filter((x) => (x.domain || '') === d).sort((a, b) => a.name.localeCompare(b.name));
            return list.length ? (
              <optgroup key={d || '__none'} label={d || t('Sans domaine')}>
                {list.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
      </div>
      {!!skill.references?.length && <p className="hint">{t('Ses {n} fichier(s) de référence seront aussi rattachés au parent.', { n: skill.references.length })}</p>}
    </Modal>
  );
}

/** Fichiers de référence d'un skill (dans le brouillon de l'éditeur). */
function ReferencesEditor({ refs, onChange }: { refs: SkillReference[]; onChange: (r: SkillReference[]) => void }) {
  const t = useT();
  const s = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const added: SkillReference[] = [];
    for (const f of Array.from(files)) added.push({ id: newRefId(), name: f.name, content: await f.text(), addedAt: Date.now() });
    onChange([...refs, ...added]);
  };
  return (
    <div className="field skill-refs" data-skill-refs={refs.length}>
      <label className="row" style={{ justifyContent: 'space-between' }}>
        <span>{t('Fichiers de référence ({n})', { n: refs.length })}</span>
        <button type="button" className="btn small" onClick={() => fileRef.current?.click()}>
          <Icon name="plus" size={13} /> {t('Ajouter des fichiers…')}
        </button>
      </label>
      <input ref={fileRef} type="file" multiple hidden accept=".md,.markdown,.txt,text/markdown,text/plain" onChange={(e) => (add(e.target.files), (e.target.value = ''))} />
      {refs.length ? (
        <div className="skill-ref-list">
          {refs.map((r) => (
            <div key={r.id} className="skill-ref">
              <div className="row" style={{ gap: 6 }}>
                <Icon name="file" size={15} />
                <button type="button" className="skill-ref-name grow ellipsis" onClick={() => setOpen(open === r.id ? null : r.id)} title={t('Afficher / masquer')}>
                  {r.name}
                </button>
                <span className="hint">{t('{n} car.', { n: r.content.length })}</span>
                <button
                  type="button"
                  className="icon-btn sm"
                  title={t('Retirer ce fichier')}
                  onClick={async () => (await s.confirm(t('Retirer le fichier de référence « {name} » de ce skill ?', { name: r.name }), true)) && onChange(refs.filter((x) => x.id !== r.id))}
                >
                  <Icon name="x" size={13} />
                </button>
              </div>
              {open === r.id && (
                <div className="skill-preview" style={{ minHeight: 0, marginTop: 6 }}>
                  <Markdown text={r.content || '_(vide)_'} />
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="hint">{t('Aucun fichier. Les fichiers de référence (guides, exemples, glossaires…) sont envoyés au modèle seulement quand ce skill est actif.')}</div>
      )}
      {refs.length > 0 && <div className="hint">{t('Envoyés au modèle avec les instructions, seulement quand ce skill est actif dans une conversation.')}</div>}
    </div>
  );
}

/** Éditeur d'un skill (brouillon local, enregistré sur demande). */
function SkillEditor({ initial, isNew, onClose, onSaved, onAttach }: { initial: Skill; isNew: boolean; onClose: () => void; onSaved: (id: string) => void; onAttach: (s: Skill) => void }) {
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
    const clean: Skill = { ...d, name: d.name.trim(), description: d.description.trim(), version: normVersion(d.version), author: (d.author || '').trim(), updatedAt: Date.now() };
    if (!clean.changelog?.length) delete clean.changelog;
    if (clean.temperature === undefined) delete clean.temperature;
    if (clean.maxTokens === undefined) delete clean.maxTokens;
    if (!clean.model) delete clean.model;
    if (!clean.references?.length) delete clean.references;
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

  /** « Nouvelle version » : enregistre le skill (avec ses modifications en cours) sous le numéro suivant. */
  const saveVersion = (entry: SkillChangelogEntry) => {
    if (!valid) return s.toast(t('Donnez au moins un nom et des instructions au skill.'), 'error');
    const clean: Skill = { ...d, name: d.name.trim(), description: d.description.trim(), author: (d.author || '').trim(), version: entry.version, changelog: [...(d.changelog || []), entry], updatedAt: entry.date };
    s.updateSettings((st) => {
      const i = st.skills.findIndex((x) => x.id === clean.id);
      if (i >= 0) st.skills[i] = clean;
    });
    s.toast(t('« {name} » passe en v{v}', { name: clean.name, v: entry.version }), 'success');
    setD(clean);
    onSaved(clean.id);
  };

  const duplicate = () => {
    const copy: Skill = { ...structuredClone(d), id: 'skill-' + uid(), name: `${d.name || t('Skill')} (${t('copie')})`, updatedAt: Date.now(), version: '1.0', author: AUTHOR, changelog: [] };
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
        <span className="badge skill-version" data-field="skill-version-badge" title={t('Version du skill')}>{versionLabel(initial)}</span>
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
            <MenuButton
              className="btn small"
              title={t('Exporter ce skill')}
              items={[
                { label: t('Archive .zip (avec fichiers de référence)'), icon: 'download', onClick: () => exportZip([d], 'skill', d.name, t) },
                { label: t('SKILL.md seul'), icon: 'file', onClick: () => exportSkill(d) },
              ]}
            >
              <Icon name="download" size={14} /> {t('Exporter')}
            </MenuButton>
            <button className="btn small" onClick={() => onAttach(d)} title={t('Transformer ce skill en fichier de référence d’un autre skill')}>
              <Icon name="file" size={14} /> {t('Rattacher à un skill…')}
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
          <label>{t('Version')}</label>
          <input className="input" data-field="skill-version" value={d.version ?? '1.0'} placeholder="1.0" onChange={(e) => up({ version: e.target.value })} onBlur={() => up({ version: normVersion(d.version) })} />
          <div className="hint">{t('Format MAJEUR.MINEUR (ex. 1.0, 1.1, 2.0). « Nouvelle version » garde une trace du changement.')}</div>
        </div>
        <div className="field">
          <label>{t('Auteur')}</label>
          <input className="input" data-field="skill-author" value={d.author ?? ''} placeholder={isDefaultSkill(d.id) ? t('Fourni avec DACS') : AUTHOR} onChange={(e) => up({ author: e.target.value })} />
          {!isNew && <div className="hint">{t('Dernière modification : {d}', { d: initial.updatedAt ? new Date(initial.updatedAt).toLocaleString() : '—' })}</div>}
        </div>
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
      <ReferencesEditor refs={d.references || []} onChange={(r) => up({ references: r })} />
      {!isNew && <ChangelogSection skill={d} onNewVersion={saveVersion} />}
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
  references: { name: string; content: string }[];
  suivants?: string[];
  sourceId?: string;
  changelog?: SkillChangelogEntry[];
  /** Que faire si un skill du même nom existe déjà. */
  choice?: ConflictChoice;
}

/**
 * Import de skills : fichiers SKILL.md (un ou plusieurs), texte collé, archive .zip exportée par
 * DACS (complète ou d'un domaine) ou dossier choisi sur le disque. Les dossiers « references/ » sont
 * rattachés à leur skill. Pour un skill du même nom déjà présent : remplacer, ignorer ou garder les deux.
 */
function SkillImportModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'files' | 'paste'>('files');
  const [pasted, setPasted] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [allDomain, setAllDomain] = useState('');
  const [busy, setBusy] = useState(false);
  const domains = s.settings.skillDomains;
  const library = s.settings.skills;

  // Le dossier « webkitdirectory » n'est pas typé par React
  useEffect(() => {
    dirRef.current?.setAttribute('webkitdirectory', '');
    dirRef.current?.setAttribute('directory', '');
  }, []);

  const fromParsed = (parsed: ParsedSkill[]): ImportRow[] => parsed.map((p) => ({ ...p, key: uid(), include: true, chosenDomain: p.domain || allDomain, references: [] }));
  const fromArchive = (list: ArchivedSkill[]): ImportRow[] =>
    list.map((a) => ({
      name: a.name,
      description: a.description,
      instructions: a.instructions,
      domain: a.domain,
      model: a.model,
      temperature: a.temperature,
      maxTokens: a.maxTokens,
      hasFrontmatter: a.hasFrontmatter,
      fileName: a.path,
      key: uid(),
      include: true,
      chosenDomain: a.domain || allDomain,
      references: a.references,
      suivants: a.suivants,
      sourceId: a.sourceId,
      version: a.version,
      author: a.author,
      changelog: a.changelog,
    }));

  /** Entrées texte (chemin → contenu) : si elles contiennent des SKILL.md, c'est une archive de skills. */
  const fromEntries = (entries: Record<string, string>): ImportRow[] => {
    const arch = readSkillEntries(entries);
    if (arch) return fromArchive(arch);
    // Sinon : chaque fichier .md est un skill — ou plusieurs si plusieurs SKILL.md y sont concaténés
    return fromParsed(
      Object.entries(entries)
        .filter(([p]) => /\.(md|markdown|txt)$/i.test(p))
        .flatMap(([p, text]) => {
          const fileName = p.split('/').pop();
          const parts = splitPastedSkills(text);
          return parts.length > 1 ? parts.map((part) => parseSkillMd(part, fileName)) : [parseSkillMd(text, fileName)];
        }),
    );
  };

  const readFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const list = Array.from(files);
      const added: ImportRow[] = [];
      // Dossier choisi sur le disque : chemins relatifs conservés
      const fromDir = list.some((f) => (f as any).webkitRelativePath);
      if (fromDir) {
        const entries: Record<string, string> = {};
        for (const f of list) if (/\.(md|markdown|txt|json)$/i.test(f.name)) entries[(f as any).webkitRelativePath || f.name] = await f.text();
        added.push(...fromEntries(entries));
      } else {
        const loose: ParsedSkill[] = [];
        for (const f of list) {
          if (/\.zip$/i.test(f.name) || f.type.includes('zip')) added.push(...fromEntries(unzipTextEntries(new Uint8Array(await f.arrayBuffer()))));
          else {
            const text = await f.text();
            const parts = splitPastedSkills(text);
            if (parts.length > 1) loose.push(...parts.map((part) => parseSkillMd(part, f.name)));
            else loose.push(parseSkillMd(text, f.name));
          }
        }
        added.push(...fromParsed(loose));
      }
      if (!added.length) s.toast(t('Aucun skill trouvé dans ces fichiers.'), 'info');
      setRows((r) => [...r, ...added]);
    } catch (e) {
      s.toast(t('Import impossible : ') + (e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const analyse = () => {
    const parts = splitPastedSkills(pasted);
    if (!parts.length) return;
    setRows((r) => [...r, ...fromParsed(parts.map((x) => parseSkillMd(x)))]);
    setPasted('');
  };

  const upRow = (key: string, patch: Partial<ImportRow>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const conflictOf = (r: ImportRow) => library.find((x) => sameName(x.name, r.name.trim() || ''));
  const chosen = rows.filter((r) => r.include);
  const conflicts = chosen.filter((r) => conflictOf(r));
  const undecided = conflicts.filter((r) => !r.choice);
  const missingDomain = chosen.some((r) => !r.chosenDomain && !(conflictOf(r) && r.choice === 'skip'));

  /** Version importée plus ancienne que celle déjà présente ? */
  const olderThanExisting = (r: ImportRow) => {
    const e = conflictOf(r);
    return !!e && compareVersions(r.version, e.version) < 0;
  };

  const doImport = async () => {
    // Jamais de remplacement silencieux d'une version plus récente par une plus ancienne
    const downgrades = chosen.filter((r) => r.choice === 'replace' && olderThanExisting(r));
    if (downgrades.length && !(await s.confirm(t('{n} skill(s) seraient remplacés par une version PLUS ANCIENNE ({l}). Continuer ?', { n: downgrades.length, l: downgrades.map((r) => `${r.name} v${normVersion(conflictOf(r)!.version)} → v${normVersion(r.version)}`).join(', ') }), true))) return;
    const items: ImportItem[] = chosen.map((r) => ({
      name: r.name.trim() || t('Skill importé'),
      description: r.description,
      instructions: r.instructions,
      domain: r.chosenDomain,
      model: r.model,
      temperature: r.temperature,
      maxTokens: r.maxTokens,
      references: r.references,
      suivants: r.suivants,
      sourceId: r.sourceId,
      version: r.version,
      author: r.author ?? '',
      changelog: r.changelog,
      choice: r.choice,
    }));
    const res = mergeImportedSkills(library, domains, items);
    s.updateSettings((st) => {
      st.skills = res.skills;
      st.skillDomains = res.domains;
    });
    s.toast(t('Import terminé : {a} ajouté(s), {r} remplacé(s), {i} ignoré(s).', { a: res.added, r: res.replaced, i: res.skipped }), 'success');
    onClose();
  };

  const choiceButtons = (value: ConflictChoice | undefined, set: (c: ConflictChoice) => void, field?: string) => (
    <div className="segmented conflict-choice" role="radiogroup" data-field={field}>
      {(
        [
          ['replace', t('Remplacer')],
          ['skip', t('Ignorer')],
          ['both', t('Garder les deux')],
        ] as [ConflictChoice, string][]
      ).map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} data-choice={v} onClick={() => set(v)}>
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <Modal
      title={t('Importer des skills')}
      icon="upload"
      wide
      onClose={onClose}
      footer={
        <>
          {undecided.length > 0 ? (
            <span className="hint grow" style={{ color: 'var(--warn)' }}>{t('{n} skill(s) existe(nt) déjà : choisissez Remplacer, Ignorer ou Garder les deux.', { n: undecided.length })}</span>
          ) : (
            missingDomain && <span className="hint grow" style={{ color: 'var(--warn)' }}>{t('Choisissez un domaine pour chaque skill.')}</span>
          )}
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button className="btn primary" disabled={!chosen.length || missingDomain || undecided.length > 0} onClick={doImport} data-action="skill-import-confirm">
            <Icon name="check" size={14} /> {t('Importer {n} skill(s)', { n: chosen.length })}
          </button>
        </>
      }
    >
      <p className="hint" style={{ marginTop: 0 }}>
        {t("Formats acceptés : fichiers SKILL.md (en-tête YAML name / description puis instructions), archive .zip exportée par DACS (complète ou d'un domaine), ou un dossier contenant des sous-dossiers <skill>/SKILL.md. Les dossiers references/ sont rattachés à leur skill.")}
      </p>
      <div className="segmented" role="radiogroup" style={{ marginBottom: 12 }}>
        <button type="button" role="radio" aria-checked={mode === 'files'} className={mode === 'files' ? 'on' : ''} onClick={() => setMode('files')}>
          {t('Fichiers, archive ou dossier')}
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
          <Icon name={busy ? 'loader' : 'upload'} size={22} className={busy ? 'spin' : ''} />
          <div>{t('Déposez des fichiers .md ou une archive .zip ici, ou')}</div>
          <div className="row wrap" style={{ justifyContent: 'center' }}>
            <button className="btn small" onClick={() => fileRef.current?.click()} disabled={busy}>
              {t('Choisir des fichiers ou une archive…')}
            </button>
            <button className="btn small" onClick={() => dirRef.current?.click()} disabled={busy}>
              {t('Choisir un dossier…')}
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".md,.markdown,.txt,.zip,text/markdown,text/plain,application/zip"
            multiple
            hidden
            data-field="skill-import-files"
            onChange={(e) => {
              readFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={dirRef}
            type="file"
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
          {conflicts.length > 0 && (
            <div className="conflict-banner" data-conflicts={conflicts.length}>
              <Icon name="alert" size={16} />
              <span className="grow">{t('{n} skill(s) portent le nom d’un skill déjà présent. Pour tous :', { n: conflicts.length })}</span>
              {choiceButtons(
                conflicts.every((r) => r.choice === conflicts[0].choice) ? conflicts[0].choice : undefined,
                (c) => setRows((rs) => rs.map((x) => (conflictOf(x) ? { ...x, choice: c } : x))),
                'conflict-all',
              )}
            </div>
          )}
          <div className="skill-import-list">
            {rows.map((r) => {
              const existing = conflictOf(r);
              return (
                <div key={r.key} className={`skill-import-row ${r.include ? '' : 'off'} ${existing ? 'has-conflict' : ''}`} data-import-row={r.name}>
                  <input type="checkbox" style={{ accentColor: 'var(--accent)' }} checked={r.include} onChange={(e) => upRow(r.key, { include: e.target.checked })} aria-label={t('Importer ce skill')} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <input className="input" value={r.name} onChange={(e) => upRow(r.key, { name: e.target.value })} aria-label={t('Nom')} />
                    <input className="input" style={{ marginTop: 4 }} value={r.description} placeholder={t('Description')} onChange={(e) => upRow(r.key, { description: e.target.value })} aria-label={t('Description')} />
                    <div className="hint">
                      {r.fileName ? `${r.fileName} · ` : ''}
                      {t('{n} caractères d’instructions', { n: r.instructions.length })}
                      {r.references.length > 0 && <span> · {t('{n} fichier(s) de référence', { n: r.references.length })}</span>}
                      {!r.hasFrontmatter && <span style={{ color: 'var(--warn)' }}> · {t('pas d’en-tête YAML : nom déduit du titre ou du fichier')}</span>}
                      {r.domain && !domains.includes(r.domain) && <span> · {t('nouveau domaine « {d} »', { d: r.domain })}</span>}
                    </div>
                    {existing && r.include && (
                      <div className="conflict-row">
                        <span className="small">
                          {t('Un skill « {name} » existe déjà :', { name: existing.name })}{' '}
                          <strong className="version-change" data-field="conflict-versions">
                            v{normVersion(existing.version)} → v{normVersion(r.version)}
                          </strong>
                          {olderThanExisting(r) && <span style={{ color: 'var(--warn)' }}> · {t('la version importée est plus ancienne')}</span>}
                          {compareVersions(r.version, existing.version) === 0 && <span className="hint"> · {t('même version')}</span>}
                        </span>
                        {choiceButtons(r.choice, (c) => upRow(r.key, { choice: c }))}
                      </div>
                    )}
                  </div>
                  <div style={{ width: 200, flexShrink: 0 }}>
                    <DomainSelect value={r.chosenDomain} allowEmpty={false} placeholder={t('— Domaine —')} onChange={(v) => upRow(r.key, { chosenDomain: v })} />
                  </div>
                  <button className="icon-btn sm" title={t('Retirer')} onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}>
                    <Icon name="x" size={14} />
                  </button>
                </div>
              );
            })}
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
  // Tri dans chaque domaine : par nom (défaut) ou modifiés récemment
  const [recent, setRecent] = useState(() => localStorage.getItem('dacs:skills-sort') === 'recent');
  const setSort = (v: boolean) => {
    setRecent(v);
    try {
      localStorage.setItem('dacs:skills-sort', v ? 'recent' : 'name');
    } catch {
      /* préférence d'affichage */
    }
  };
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Skill | null>(null);
  const [importing, setImporting] = useState(false);
  // Replié par domaine par défaut (DACS a plusieurs dizaines de skills) : on ne garde ouvert que
  // ce qu'on déplie explicitement, plutôt que de tout afficher d'un coup à l'ouverture de l'onglet.
  // Une recherche active force l'affichage des domaines qui contiennent un résultat, quel que soit
  // leur état de pliage, sinon chercher un skill dans un domaine replié ne donnerait rien à voir.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [attachFor, setAttachFor] = useState<Skill | null>(null);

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
    return { domain: d, total: all.length, items: all.filter(match).sort((a, b) => (recent ? (b.updatedAt || 0) - (a.updatedAt || 0) : 0) || a.name.localeCompare(b.name)) };
  });
  const found = groups.reduce((n, g) => n + g.items.length, 0);
  const current = draft || skills.find((x) => x.id === selected) || null;
  const editing = !!current;

  const domainMenu = (d: string): MenuItem[] => [
    { label: t('Nouveau skill dans ce domaine'), icon: 'plus', onClick: () => (setSelected(null), setDraft(blankSkill(d))) },
    { label: t('Exporter ce domaine (.zip)'), icon: 'download', onClick: () => exportZip(skills.filter((x) => x.domain === d), 'domaine', d, t) },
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
        <button className="btn small" onClick={() => exportZip(skills, 'tout', 'tout', t)} disabled={!skills.length} title={t('Exporter tous les skills dans une archive .zip')} data-action="skills-export-all">
          <Icon name="download" size={14} /> <span className="hide-mobile">{t('Exporter tout')}</span>
        </button>
        <button className="btn small" onClick={() => setImporting(true)} data-action="skill-import">
          <Icon name="upload" size={14} /> <span className="hide-mobile">{t('Importer')}</span>
        </button>
        <HelpTip fr="Importez des fichiers SKILL.md, une archive .zip exportée par DACS ou un dossier entier. Si un skill du même nom existe déjà, vous choisirez de le remplacer, de l’ignorer ou de garder les deux." article="skills" />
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
          <div className="row" style={{ gap: 6, padding: '0 12px 6px' }}>
            <span className="small muted">{t('Trier')}</span>
            <div className="segmented" role="radiogroup" data-field="skill-sort">
              <button type="button" role="radio" aria-checked={!recent} className={!recent ? 'on' : ''} onClick={() => setSort(false)}>
                {t('Nom')}
              </button>
              <button type="button" role="radio" aria-checked={recent} className={recent ? 'on' : ''} onClick={() => setSort(true)} data-action="skill-sort-recent">
                {t('Modifiés récemment')}
              </button>
            </div>
          </div>
          {ql && <div className="hint" style={{ padding: '0 14px 6px' }}>{t('{n} résultat(s)', { n: found })}</div>}
          <div className="skills-groups">
            {groups.map((g) => {
              if (g.domain === NO_DOMAIN && !g.total) return null;
              if (ql && !g.items.length) return null;
              const key = g.domain || '__none';
              const isOpen = ql ? true : !!openGroups[key];
              return (
                <div key={key} className="skills-group" data-domain={g.domain || 'none'}>
                  <div className="row" style={{ gap: 0 }}>
                    <button className="conv-group-title" onClick={() => setOpenGroups((x) => ({ ...x, [key]: !x[key] }))}>
                      <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={12} />
                      <span className="ellipsis">{g.domain || t('Sans domaine')}</span>
                      <span className="skill-count">{ql ? `${g.items.length}/${g.total}` : g.total}</span>
                    </button>
                    {g.domain && (
                      <MenuButton className="icon-btn sm" items={() => domainMenu(g.domain)} title={t('Options du domaine')} align="right">
                        <Icon name="more" size={14} />
                      </MenuButton>
                    )}
                  </div>
                  {isOpen &&
                    (g.items.length ? (
                      g.items.map((x) => (
                        <div key={x.id} className={`skill-item-row ${current?.id === x.id ? 'on' : ''}`}>
                          <button className={`skill-item ${current?.id === x.id ? 'on' : ''}`} onClick={() => (setDraft(null), setSelected(x.id))} data-skill={x.name}>
                            <span className="skill-item-name ellipsis">
                              {x.name} <span className="skill-ver">{versionLabel(x)}</span>
                            </span>
                            {x.description && <span className="skill-item-desc">{x.description}</span>}
                            {(x.model || !!x.references?.length) && (
                              <span className="row wrap" style={{ gap: 4, marginTop: 3 }}>
                                {x.model && (
                                  <span className="badge">
                                    <Icon name="cpu" size={11} /> {modelLabel(x.model)}
                                  </span>
                                )}
                                {!!x.references?.length && (
                                  <span className="badge" title={t('Fichiers de référence ({n})', { n: x.references.length })}>
                                    <Icon name="file" size={11} /> {x.references.length}
                                  </span>
                                )}
                              </span>
                            )}
                          </button>
                          <MenuButton
                            className="icon-btn sm skill-item-menu"
                            title={t('Options du skill')}
                            align="right"
                            items={() => [
                              { label: t('Exporter ce skill (.zip)'), icon: 'download', onClick: () => exportZip([x], 'skill', x.name, t) },
                              { label: t('Rattacher à un skill…'), icon: 'file', onClick: () => setAttachFor(x) },
                            ]}
                          >
                            <Icon name="more" size={14} />
                          </MenuButton>
                        </div>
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
              onAttach={(sk) => setAttachFor(sk)}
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
      {attachFor && (
        <AttachModal
          skill={attachFor}
          onClose={() => setAttachFor(null)}
          onDone={(pid) => {
            setAttachFor(null);
            setDraft(null);
            setSelected(pid);
          }}
        />
      )}
    </div>
  );
}
