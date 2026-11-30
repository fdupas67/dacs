/**
 * Export / import des skills en archive .zip :
 *
 *   DACS-skills/manifest.json                       version, date, domaines (noms lisibles), ordre des skills
 *   DACS-skills/chaines.json                        enchaînements « suivants »
 *   DACS-skills/<domaine>/<skill>/SKILL.md          en-tête YAML (name, description) + instructions
 *   DACS-skills/<domaine>/<skill>/references/*.md   fichiers de référence du skill
 *
 * Les noms de dossiers et de fichiers sont sûrs (sans accents ni espaces) ; les noms lisibles sont
 * dans manifest.json. Seuls les skills et les domaines sont lus : aucune clé, adresse ni conversation.
 * L'import accepte cette archive, une archive d'un seul domaine ou un dossier choisi sur le disque.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { exportIdentity } from '../config/app-info';
import { DEFAULT_SKILL_VERSION, normVersion, parseSkillMd, skillToMd, type Skill, type SkillChangelogEntry } from './skills';
import { download } from './util';
import { APP_VERSION } from './version';

export const ARCHIVE_ROOT = 'DACS-skills';

/** Nom de fichier sûr : sans accents, minuscules, tirets. */
export function safeName(s: string, fallback = 'sans-nom'): string {
  const v = (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' et ')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60);
  return v || fallback;
}

/** Attribue des noms uniques (ajoute -2, -3… en cas de doublon). */
function uniquer() {
  const used = new Set<string>();
  return (base: string) => {
    let n = base;
    for (let i = 2; used.has(n); i++) n = `${base}-${i}`;
    used.add(n);
    return n;
  };
}

interface ManifestSkill {
  id: string;
  nom: string;
  dossier: string;
  description: string;
  references: { nom: string; fichier: string }[];
  version?: string;
  auteur?: string;
  changelog?: SkillChangelogEntry[];
  modifieLe?: number;
}
interface Manifest {
  format: 'dacs-skills';
  version: 1;
  formatVersion?: 1;
  dacs: string;
  app?: string;
  appVersion?: string;
  author?: string;
  copyright?: string;
  exporteLe: string;
  exportedAt?: string;
  portee: 'tout' | 'domaine' | 'skill';
  domaines: { nom: string; dossier: string; skills: ManifestSkill[] }[];
}

/**
 * Construit l'archive pour une liste de skills (dans l'ordre de la bibliothèque) et l'ordre des domaines.
 */
export function buildSkillsZip(skills: Skill[], domainOrder: string[], portee: Manifest['portee']): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const order = [...domainOrder, ...new Set(skills.map((s) => s.domain || '').filter((d) => !domainOrder.includes(d)))];
  const domainFolder = uniquer();
  const at = new Date().toISOString();
  // Champs historiques (version, dacs, exporteLe) conservés pour les anciennes versions de DACS
  const manifest: Manifest = { format: 'dacs-skills', version: 1, formatVersion: 1, dacs: APP_VERSION, ...exportIdentity(), exporteLe: at, exportedAt: at, portee, domaines: [] };
  const chaines: { id: string; nom: string; domaine: string; suivants: string[]; suivantsNoms: string[] }[] = [];
  const byId = new Map(skills.map((s) => [s.id, s.name]));
  for (const d of order) {
    const list = skills.filter((s) => (s.domain || '') === d);
    if (!list.length) continue;
    const dDir = domainFolder(safeName(d, 'sans-domaine'));
    const skillFolder = uniquer();
    const entry = { nom: d, dossier: dDir, skills: [] as ManifestSkill[] };
    for (const s of list) {
      const sDir = skillFolder(safeName(s.name, 'skill'));
      const base = `${ARCHIVE_ROOT}/${dDir}/${sDir}/`;
      files[base + 'SKILL.md'] = strToU8(skillToMd(s));
      const refFile = uniquer();
      const refs = (s.references || []).map((r) => {
        const f = refFile(safeName(r.name.replace(/\.(md|markdown|txt)$/i, ''), 'reference')) + '.md';
        files[base + 'references/' + f] = strToU8(r.content);
        return { nom: r.name, fichier: f };
      });
      entry.skills.push({ id: s.id, nom: s.name, dossier: sDir, description: s.description, references: refs, version: normVersion(s.version), auteur: s.author || '', ...(s.changelog?.length ? { changelog: s.changelog } : {}), modifieLe: s.updatedAt });
      if (Array.isArray(s.suivants) && s.suivants.length) chaines.push({ id: s.id, nom: s.name, domaine: d, suivants: [...s.suivants], suivantsNoms: s.suivants.map((x) => byId.get(x) || x) });
    }
    manifest.domaines.push(entry);
  }
  files[`${ARCHIVE_ROOT}/manifest.json`] = strToU8(JSON.stringify(manifest, null, 2));
  files[`${ARCHIVE_ROOT}/chaines.json`] = strToU8(JSON.stringify({ version: 1, chaines }, null, 2));
  return zipSync(files, { level: 6 });
}

/** Télécharge l'archive ; renvoie le nombre de skills et la taille. */
export function exportSkillsZip(skills: Skill[], domainOrder: string[], portee: Manifest['portee'], label: string) {
  const data = buildSkillsZip(skills, domainOrder, portee);
  download(`${ARCHIVE_ROOT}-${safeName(label, 'export')}-${new Date().toISOString().slice(0, 10)}.zip`, new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), 'application/zip');
  return { count: skills.length, size: data.length };
}

/** Skill lu dans une archive ou un dossier. */
export interface ArchivedSkill {
  name: string;
  description: string;
  instructions: string;
  domain?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  references: { name: string; content: string }[];
  suivants?: string[];
  /** Version et auteur (anciens zips : « 1.0 » et vide), historique s'il existe. */
  version: string;
  author: string;
  changelog?: SkillChangelogEntry[];
  /** Id d'origine (manifest), pour relier les « suivants ». */
  sourceId?: string;
  /** Chemin d'origine, affiché à l'import. */
  path: string;
  hasFrontmatter: boolean;
}

const isText = (p: string) => /\.(md|markdown|txt)$/i.test(p);

/**
 * Lit des entrées (chemin → contenu texte) : archive DACS complète, archive ou dossier d'un domaine,
 * ou simple ensemble de dossiers « <skill>/SKILL.md ». Renvoie null s'il n'y a aucun SKILL.md.
 */
export function readSkillEntries(entries: Record<string, string>): ArchivedSkill[] | null {
  const paths = Object.keys(entries).map((p) => p.replace(/\\/g, '/'));
  const norm: Record<string, string> = {};
  Object.keys(entries).forEach((p, i) => (norm[paths[i]] = entries[p]));
  const skillFiles = paths.filter((p) => /(^|\/)SKILL\.md$/i.test(p)).sort();
  if (!skillFiles.length) return null;

  // Manifest (noms lisibles, ordre) et chaînes, s'ils sont présents
  let manifest: Manifest | null = null;
  let mBase = '';
  const mPath = paths.find((p) => /(^|\/)manifest\.json$/.test(p));
  if (mPath) {
    try {
      const m = JSON.parse(norm[mPath]);
      if (m?.format === 'dacs-skills') {
        manifest = m;
        mBase = mPath.slice(0, mPath.length - 'manifest.json'.length);
      }
    } catch {
      /* manifest illisible : on se fie aux dossiers */
    }
  }
  let chaines: { id?: string; nom?: string; suivants?: string[] }[] = [];
  const cPath = paths.find((p) => /(^|\/)chaines\.json$/.test(p));
  if (cPath) {
    try {
      chaines = JSON.parse(norm[cPath])?.chaines || [];
    } catch {
      /* ignoré */
    }
  }

  const out: (ArchivedSkill & { rank: number })[] = [];
  for (const file of skillFiles) {
    const dir = file.slice(0, file.length - 'SKILL.md'.length); // « …/<domaine>/<skill>/ »
    const parts = dir.split('/').filter(Boolean);
    const skillDir = parts[parts.length - 1] || '';
    const domainDir = parts.length >= 2 ? parts[parts.length - 2] : '';
    const parsed = parseSkillMd(norm[file], 'SKILL.md');
    // Infos du manifest pour ce dossier
    let mDomain: Manifest['domaines'][number] | undefined;
    let mSkill: ManifestSkill | undefined;
    let rank = 1e6 + out.length;
    if (manifest && dir.startsWith(mBase)) {
      manifest.domaines.forEach((d, di) =>
        d.skills.forEach((s, si) => {
          if (d.dossier === domainDir && s.dossier === skillDir) {
            mDomain = d;
            mSkill = s;
            rank = di * 10000 + si;
          }
        }),
      );
    }
    const refPrefix = dir + 'references/';
    const references = paths
      .filter((p) => p.startsWith(refPrefix) && isText(p) && !p.slice(refPrefix.length).includes('/'))
      .sort()
      .map((p) => {
        const file = p.slice(refPrefix.length);
        return { name: mSkill?.references.find((r) => r.fichier === file)?.nom || file, content: norm[p] };
      });
    // Domaine : nom lisible du manifest, sinon celui de l'en-tête, sinon le nom du dossier parent
    const domain = mDomain ? mDomain.nom : parsed.domain || (domainDir && domainDir !== ARCHIVE_ROOT ? domainDir : undefined);
    const chain = chaines.find((c) => (mSkill && c.id === mSkill.id) || c.nom === parsed.name);
    out.push({
      name: parsed.name === 'Skill importé' && mSkill ? mSkill.nom : parsed.name,
      description: parsed.description || mSkill?.description || '',
      instructions: parsed.instructions,
      domain,
      model: parsed.model,
      temperature: parsed.temperature,
      maxTokens: parsed.maxTokens,
      references,
      suivants: Array.isArray(chain?.suivants) ? [...chain!.suivants] : undefined,
      // Anciens zips sans version : « 1.0 », auteur vide
      version: normVersion(parsed.version ?? mSkill?.version ?? DEFAULT_SKILL_VERSION),
      author: String(parsed.author ?? mSkill?.auteur ?? ''),
      changelog: Array.isArray(mSkill?.changelog) ? mSkill!.changelog.filter((c) => c && typeof c.version === 'string').map((c) => ({ version: normVersion(c.version), date: Number(c.date) || 0, note: String(c.note || '') })) : undefined,
      sourceId: mSkill?.id,
      path: file,
      hasFrontmatter: parsed.hasFrontmatter,
      rank,
    });
  }
  return out.sort((a, b) => a.rank - b.rank).map(({ rank: _r, ...s }) => s);
}

/** Deux noms de skill identiques, aux accents, majuscules et espaces près. */
export function sameSkillName(a: string, b: string): boolean {
  const n = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return n(a) === n(b);
}

export type ConflictChoice = 'replace' | 'skip' | 'both';

/** Skill prêt à être ajouté à la bibliothèque (après relecture dans la fenêtre d'import). */
export interface ImportItem {
  name: string;
  description: string;
  instructions: string;
  domain: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  references: { name: string; content: string }[];
  suivants?: string[];
  sourceId?: string;
  version?: string;
  author?: string;
  changelog?: SkillChangelogEntry[];
  /** Si un skill du même nom existe : remplacer, ignorer ou garder les deux (par défaut : garder les deux). */
  choice?: ConflictChoice;
}

const rid = () => 'ref-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const sid = () => 'skill-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/**
 * Fusionne des skills importés dans la bibliothèque, sans rien perdre :
 * - remplacer : le skill existant garde son id et sa place (les conversations restent reliées) ;
 * - ignorer : rien ne change, mais les « suivants » qui le visent pointent vers l'existant ;
 * - garder les deux : nouveau skill nommé « nom (2) ».
 * Les ids d'origine sont conservés quand ils sont libres ; les « suivants » sont reliés aux nouveaux ids.
 * Nouveaux domaines et nouveaux skills sont ajoutés dans l'ordre de l'archive.
 */
export function mergeImportedSkills(library: Skill[], domains: string[], items: ImportItem[], now = Date.now()) {
  const skills = library.map((x) => ({ ...x }));
  const outDomains = [...domains];
  const usedIds = new Set(skills.map((x) => x.id));
  const usedNames = skills.map((x) => x.name);
  const idMap = new Map<string, string>();
  const createdIds = new Set<string>();
  const touched = new Set<string>();
  let added = 0;
  let replaced = 0;
  let skipped = 0;
  for (const it of items) {
    if (it.domain && !outDomains.includes(it.domain)) outDomains.push(it.domain);
    const existing = skills.find((x) => !createdIds.has(x.id) && sameSkillName(x.name, it.name));
    const choice = existing ? it.choice || 'both' : undefined;
    if (existing && choice === 'skip') {
      if (it.sourceId) idMap.set(it.sourceId, existing.id);
      skipped++;
      continue;
    }
    const refs = it.references.map((r) => ({ id: rid(), name: r.name, content: r.content, addedAt: now }));
    const fields: Omit<Skill, 'id'> = {
      name: it.name.trim() || 'Skill importé',
      description: it.description.trim(),
      domain: it.domain,
      instructions: it.instructions,
      updatedAt: now,
      ...(it.model ? { model: it.model } : {}),
      ...(it.temperature !== undefined ? { temperature: it.temperature } : {}),
      ...(it.maxTokens !== undefined ? { maxTokens: it.maxTokens } : {}),
      ...(refs.length ? { references: refs } : {}),
      ...(it.suivants ? { suivants: [...it.suivants] } : {}),
      version: normVersion(it.version ?? DEFAULT_SKILL_VERSION),
      author: it.author ?? '',
      ...(it.changelog?.length ? { changelog: it.changelog.map((c) => ({ ...c })) } : {}),
    };
    if (existing && choice === 'replace') {
      const i = skills.indexOf(existing);
      skills[i] = { ...fields, id: existing.id, domain: it.domain || existing.domain };
      if (it.sourceId) idMap.set(it.sourceId, existing.id);
      touched.add(existing.id);
      replaced++;
      continue;
    }
    let name = fields.name;
    if (existing) for (let n = 2; usedNames.some((x) => sameSkillName(x, name)); n++) name = `${fields.name} (${n})`;
    usedNames.push(name);
    const id = it.sourceId && !usedIds.has(it.sourceId) ? it.sourceId : sid();
    usedIds.add(id);
    createdIds.add(id);
    touched.add(id);
    if (it.sourceId) idMap.set(it.sourceId, id);
    skills.push({ ...fields, id, name });
    added++;
  }
  // « suivants » des skills importés : ids d'origine → ids dans cette bibliothèque
  for (const x of skills) if (touched.has(x.id) && x.suivants) x.suivants = x.suivants.map((v) => idMap.get(v) || v);
  return { skills, domains: outDomains, added, replaced, skipped };
}

/** Contenu texte d'une archive .zip (fichiers texte et json seulement). */
export function unzipTextEntries(data: Uint8Array): Record<string, string> {
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(data);
  } catch (e) {
    throw new Error(`Archive .zip illisible : ${(e as Error).message}`);
  }
  const out: Record<string, string> = {};
  for (const [p, bytes] of Object.entries(raw)) if (!p.endsWith('/') && (isText(p) || p.endsWith('.json'))) out[p] = strFromU8(bytes);
  return out;
}
