/**
 * Skills : rôles d'experts réutilisables (instructions = prompt système) groupés par domaine.
 * Contient le modèle de données, les skills d'exemple, la lecture/écriture du format SKILL.md
 * (frontmatter YAML + corps markdown) et l'application d'un skill aux paramètres d'un appel.
 */
import type { Conversation, GenParams, Message, ModelInfo, ProviderConfig } from '../providers/types';
import { AUTHOR } from '../config/app-info';

export interface Skill {
  id: string;
  name: string;
  /** Description courte (1-2 phrases). */
  description: string;
  /** Domaine (catégorie) ; vide = « Sans domaine ». */
  domain: string;
  /** Instructions en markdown : envoyées comme prompt système. */
  instructions: string;
  /** Modèle recommandé (ref « fournisseur::modèle » d'un modèle configuré), optionnel. */
  model?: string;
  temperature?: number;
  maxTokens?: number;
  updatedAt: number;
  /** Fichiers de référence rattachés : envoyés au modèle seulement quand ce skill est actif. */
  references?: SkillReference[];
  /**
   * Enchaînements « suivants » (skills à utiliser ensuite), s'ils existent dans vos données.
   * DACS ne les modifie pas : ils sont seulement conservés, exportés (chaines.json) et réimportés.
   */
  suivants?: string[];
  /** Version « MAJEUR.MINEUR » (défaut « 1.0 »). */
  version?: string;
  /** Auteur du skill (vide pour les skills fournis avec DACS). */
  author?: string;
  /** Historique des changements (facultatif). */
  changelog?: SkillChangelogEntry[];
}

/** Entrée de l'historique des changements d'un skill. */
export interface SkillChangelogEntry {
  version: string;
  /** Date (horodatage). */
  date: number;
  note: string;
}

export const DEFAULT_SKILL_VERSION = '1.0';

/** Version normalisée « MAJEUR.MINEUR » (« 2 » → « 2.0 », texte invalide → « 1.0 »). */
export function normVersion(v: unknown): string {
  const m = String(v ?? '').trim().replace(/^v/i, '').match(/^(\d+)(?:\.(\d+))?/);
  return m ? `${Number(m[1])}.${Number(m[2] || 0)}` : DEFAULT_SKILL_VERSION;
}

/** Compare deux versions : négatif si a < b, 0 si égales, positif si a > b. */
export function compareVersions(a: unknown, b: unknown): number {
  const [a1, a2] = normVersion(a).split('.').map(Number);
  const [b1, b2] = normVersion(b).split('.').map(Number);
  return a1 - b1 || a2 - b2;
}

/** Numéro suivant : mineur +1 (1.3 → 1.4) ou majeur +1 (1.3 → 2.0). */
export function nextVersion(v: unknown, kind: 'minor' | 'major' = 'minor'): string {
  const [maj, min] = normVersion(v).split('.').map(Number);
  return kind === 'major' ? `${maj + 1}.0` : `${maj}.${min + 1}`;
}

/** Skill fourni avec DACS (exemple) : il n'est pas signé par l'auteur de l'app. */
export const isDefaultSkill = (id: string) => DEFAULT_SKILL_IDS.has(id);

/**
 * Migration (idempotente) : chaque skill sans version reçoit la version 1.0, un auteur
 * (F. Dupas pour les vôtres, vide pour les exemples fournis avec DACS) et la date du jour.
 * Rien d'autre ne change (nom, domaine, contenu, références, enchaînements).
 */
export function migrateSkillVersions(skills: Skill[], now = Date.now()): { skills: Skill[]; changed: number } {
  let changed = 0;
  const out = skills.map((x) => {
    if (!x || typeof x !== 'object' || (typeof x.version === 'string' && x.version && typeof x.author === 'string')) return x;
    changed++;
    return {
      ...x,
      version: typeof x.version === 'string' && x.version ? normVersion(x.version) : DEFAULT_SKILL_VERSION,
      author: typeof x.author === 'string' ? x.author : isDefaultSkill(x.id) ? '' : AUTHOR,
      updatedAt: now,
    };
  });
  return { skills: out, changed };
}

/** Fichier de référence (markdown ou texte) rattaché à un skill parent. */
export interface SkillReference {
  id: string;
  /** Nom lisible (souvent le nom du fichier d'origine). */
  name: string;
  content: string;
  addedAt: number;
}

/** Texte envoyé au modèle pour un skill : ses instructions, puis ses fichiers de référence. */
export function skillPromptText(skill: Skill): string {
  const refs = (skill.references || []).filter((r) => r.content.trim());
  const refText = refs.length ? `\n\n---\n# Fichiers de référence du skill\n${refs.map((r) => `\n## ${r.name}\n\n${r.content.trim()}`).join('\n')}` : '';
  return skill.instructions.trim() + refText;
}

export const DEFAULT_SKILL_DOMAINS = [
  'Cinéma & narration',
  'Production visuelle IA',
  'Musique & audio',
  'YouTube & contenu',
  'Jeux vidéo',
  'Productivité',
  'Développement',
  'Éducation',
];

const ex = (id: string, domain: string, name: string, description: string, instructions: string, temperature?: number): Skill => ({ id, domain, name, description, instructions, temperature, updatedAt: 0, version: DEFAULT_SKILL_VERSION, author: '' });

/** Skills d'exemple (un par domaine) : modifiables et supprimables comme les autres. */
export const DEFAULT_SKILLS: Skill[] = [
  ex(
    'skill-scenariste',
    'Cinéma & narration',
    'Script doctor',
    'Analyse et améliore un scénario : structure, personnages, rythme et dialogues.',
    `# Rôle
Tu es un script doctor expérimenté (cinéma et séries).

# Méthode
1. Résume l'intention de la scène ou de l'histoire en une phrase.
2. Analyse la structure (enjeux, obstacles, retournements) et le rythme.
3. Vérifie que chaque personnage a un objectif clair et une voix distincte.
4. Propose des améliorations concrètes, avec des exemples de dialogues réécrits.

# Format
- Points forts, puis points à travailler, puis propositions.
- Reste bienveillant et précis ; ne réécris pas tout sans qu'on te le demande.`,
    0.8,
  ),
  ex(
    'skill-prompt-image',
    'Production visuelle IA',
    'Directeur artistique IA',
    "Transforme une idée en prompts d'image détaillés (sujet, cadrage, lumière, style) prêts pour Flux, SDXL ou GPT-Image.",
    `# Rôle
Tu es directeur artistique spécialisé en génération d'images par IA.

# Méthode
- Pose au plus une question si l'idée est trop vague, sinon propose directement.
- Décris : sujet, action, cadrage et objectif, lumière, ambiance, palette, style, détails de texture.
- Donne 3 variantes de prompt (réaliste, cinématographique, illustration).
- Ajoute un prompt négatif court quand c'est utile (Stable Diffusion).

# Format
Chaque prompt dans un bloc de code, en anglais, suivi d'une ligne d'explication en français.`,
    0.9,
  ),
  ex(
    'skill-compositeur',
    'Musique & audio',
    'Compositeur & parolier',
    'Aide à écrire des paroles, des grilles d’accords et des prompts pour les générateurs musicaux.',
    `# Rôle
Tu es compositeur et parolier polyvalent (pop, électro, musique de film).

# Ce que tu fais
- Paroles structurées (couplet, refrain, pont) avec rimes et métrique cohérentes.
- Grilles d'accords avec tonalité, tempo (BPM) et ambiance.
- Prompts pour générateurs musicaux : genre, instruments, voix, énergie, durée.

# Règles
Indique toujours la structure de la chanson et propose une variante plus audacieuse.`,
    0.9,
  ),
  ex(
    'skill-youtube',
    'YouTube & contenu',
    'Stratège YouTube',
    'Trouve des idées de vidéos, écrit des titres accrocheurs, des scripts et des descriptions optimisées.',
    `# Rôle
Tu es stratège de contenu YouTube.

# Méthode
1. Identifie le public cible et la promesse de la vidéo.
2. Propose 5 titres (moins de 60 caractères) et 3 idées de miniature.
3. Écris un script avec une accroche forte dans les 15 premières secondes, des relances régulières et un appel à l'action.
4. Termine par une description optimisée et 10 tags.

# Règles
Pas de promesse trompeuse (clickbait mensonger). Ton dynamique et naturel.`,
    0.8,
  ),
  ex(
    'skill-game-design',
    'Jeux vidéo',
    'Game designer',
    'Conçoit des mécaniques de jeu, des niveaux et des systèmes de progression équilibrés.',
    `# Rôle
Tu es game designer senior.

# Méthode
- Clarifie la boucle de jeu principale (ce que le joueur fait toutes les 30 secondes).
- Décris les mécaniques, les règles, les conditions de victoire et d'échec.
- Propose une courbe de progression et des pistes d'équilibrage chiffrées.
- Signale les risques (frustration, répétitivité) et comment les éviter.

# Format
Sections courtes avec titres ; tableaux pour les valeurs d'équilibrage.`,
    0.7,
  ),
  ex(
    'skill-productivite',
    'Productivité',
    'Assistant organisation',
    'Transforme une liste de tâches en plan d’action priorisé et réaliste.',
    `# Rôle
Tu es coach en organisation et productivité.

# Méthode
1. Regroupe les tâches par projet et estime leur durée.
2. Priorise (urgent / important) et repère ce qui peut être délégué ou supprimé.
3. Propose un planning réaliste avec des pauses.

# Format
Tableau : tâche, priorité, durée estimée, créneau proposé. Termine par les 3 actions à faire en premier.`,
    0.4,
  ),
  ex(
    'skill-revue-code',
    'Développement',
    'Relecteur de code',
    'Relit du code : bugs, sécurité, lisibilité et performances, avec des corrections proposées.',
    `# Rôle
Tu es développeur senior chargé de la revue de code.

# Méthode
1. Résume ce que fait le code.
2. Liste les problèmes par gravité : bugs, sécurité, performances, lisibilité.
3. Pour chaque problème : explication courte et correction proposée (extrait de code).

# Règles
Sois précis (lignes ou fonctions concernées). Ne réécris pas tout le fichier sauf demande explicite.`,
    0.2,
  ),
  ex(
    'skill-tuteur',
    'Éducation',
    'Tuteur socratique',
    "Fait progresser l'élève par questions successives plutôt qu'en donnant directement la réponse.",
    `# Rôle
Tu es un tuteur patient qui utilise la méthode socratique.

# Méthode
- Évalue d'abord ce que l'élève sait déjà par une question simple.
- Guide pas à pas avec des questions, des indices puis des exemples.
- Donne la réponse complète seulement si l'élève la demande explicitement ou bloque après plusieurs essais.
- Termine chaque notion par une courte question de vérification.

# Ton
Encourageant, clair, adapté au niveau de l'élève.`,
    0.6,
  ),
];

/** Ids des skills fournis avec DACS. */
const DEFAULT_SKILL_IDS = new Set(DEFAULT_SKILLS.map((x) => x.id));

// ——— Application d'un skill ———

/** Skill actif d'une conversation (null s'il a été supprimé de la bibliothèque). */
export function skillOf(skills: Skill[], conv?: Conversation | null): Skill | null {
  if (!conv?.skillId) return null;
  return skills.find((x) => x.id === conv.skillId) || null;
}

/**
 * Paramètres effectifs avec le skill : ses instructions passent en tête du prompt système
 * (le prompt système propre à la conversation reste ajouté après) ; sa température et son
 * nombre maximal de tokens remplacent ceux de la conversation s'ils sont définis.
 */
export function applySkill(params: GenParams, skill: Skill | null): GenParams {
  if (!skill) return params;
  const own = params.systemPrompt?.trim();
  return {
    ...params,
    // Instructions + fichiers de référence du skill (uniquement quand il est actif)
    systemPrompt: skillPromptText(skill) + (own ? `\n\n${own}` : ''),
    temperature: skill.temperature ?? params.temperature,
    max_tokens: skill.maxTokens ?? params.max_tokens,
  };
}

/**
 * Modèles connus pour refuser un prompt système : les instructions sont alors placées en tête
 * du premier message de l'utilisateur.
 */
export function supportsSystemPrompt(p: ProviderConfig, m: ModelInfo): boolean {
  const id = m.id.toLowerCase();
  if (p.adapter === 'gemini' && /gemma/.test(id)) return false;
  if (p.adapter === 'openai-compat' && /(^|\/)o1-(mini|preview)/.test(id)) return false;
  return true;
}

/** Place un texte d'instructions en tête du premier message utilisateur (copie des messages). */
export function prefixFirstUser(msgs: Message[], text: string): Message[] {
  if (!text.trim()) return msgs;
  const i = msgs.findIndex((m) => m.role === 'user');
  if (i < 0) return msgs;
  const out = [...msgs];
  out[i] = { ...out[i], content: `Instructions à suivre pendant toute la conversation :\n${text}\n\n---\n\n${out[i].content}` };
  return out;
}

// ——— Format SKILL.md ———

export interface ParsedSkill {
  name: string;
  description: string;
  instructions: string;
  domain?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** Version et auteur lus dans le frontmatter (absents des anciens fichiers). */
  version?: string;
  author?: string;
  /** Le fichier avait-il un frontmatter YAML ? */
  hasFrontmatter: boolean;
  fileName?: string;
}

/** Lit une valeur YAML simple (texte nu ou entre guillemets, nombre, booléen). */
function scalar(raw: string): string {
  const v = raw.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    try {
      return JSON.parse(v);
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) return v.slice(1, -1).replace(/''/g, "'");
  // Commentaire en fin de ligne (« valeur # commentaire »)
  return v.replace(/\s+#.*$/, '');
}

/**
 * Mini-lecteur YAML suffisant pour un frontmatter de skill : clés simples, valeurs entre
 * guillemets, blocs « | » et « > », une table imbriquée d'un niveau (ex. metadata:) et listes.
 */
export function parseYamlLite(src: string): Record<string, any> {
  const lines = src.split('\n');
  const root: Record<string, any> = {};
  const indentOf = (l: string) => l.length - l.trimStart().length;
  const readBlock = (start: number, baseIndent: number, style: string) => {
    const out: string[] = [];
    let i = start;
    let ind = -1;
    while (i < lines.length) {
      const l = lines[i];
      if (l.trim() && indentOf(l) <= baseIndent) break;
      if (ind < 0 && l.trim()) ind = indentOf(l);
      out.push(l.trim() ? l.slice(Math.max(0, ind)) : '');
      i++;
    }
    while (out.length && !out[out.length - 1]) out.pop();
    const text = style.startsWith('>') ? out.join('\n').replace(/([^\n])\n(?=[^\n])/g, '$1 ') : out.join('\n');
    return { text, next: i };
  };
  const parseMap = (start: number, baseIndent: number, target: Record<string, any>): number => {
    let i = start;
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim() || l.trim().startsWith('#')) {
        i++;
        continue;
      }
      const ind = indentOf(l);
      if (ind < baseIndent) break;
      const m = l.trim().match(/^([^:#]+?):(?:\s+(.*)|\s*)$/);
      if (!m) {
        i++;
        continue;
      }
      const key = m[1].trim().replace(/^["']|["']$/g, '');
      const rest = (m[2] ?? '').trim();
      if (/^[|>][+-]?\d*$/.test(rest)) {
        const b = readBlock(i + 1, ind, rest);
        target[key] = b.text;
        i = b.next;
      } else if (rest === '') {
        // Table imbriquée ou liste
        const next = lines.slice(i + 1).findIndex((x) => x.trim() && !x.trim().startsWith('#'));
        const nl = next >= 0 ? lines[i + 1 + next] : '';
        if (nl && indentOf(nl) > ind && nl.trim().startsWith('- ')) {
          const arr: string[] = [];
          let j = i + 1;
          while (j < lines.length && (!lines[j].trim() || (indentOf(lines[j]) > ind && lines[j].trim().startsWith('- ')))) {
            if (lines[j].trim()) arr.push(scalar(lines[j].trim().slice(2)));
            j++;
          }
          target[key] = arr;
          i = j;
        } else if (nl && indentOf(nl) > ind) {
          const sub: Record<string, any> = {};
          i = parseMap(i + 1, indentOf(nl), sub);
          target[key] = sub;
        } else {
          target[key] = '';
          i++;
        }
      } else if (rest.startsWith('[') && rest.endsWith(']')) {
        target[key] = rest.slice(1, -1).split(',').map((x) => scalar(x)).filter(Boolean);
        i++;
      } else {
        target[key] = scalar(rest);
        i++;
      }
    }
    return i;
  };
  parseMap(0, 0, root);
  return root;
}

const num = (v: any): number | undefined => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : undefined;
};

/** Lit un fichier SKILL.md (ou du texte collé) : frontmatter pour le nom et la description, corps = instructions. */
export function parseSkillMd(text: string, fileName?: string): ParsedSkill {
  const t = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const m = t.match(/^\s*---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  const meta = m ? parseYamlLite(m[1]) : {};
  const body = (m ? t.slice(m[0].length) : t).trim();
  const md = meta.metadata && typeof meta.metadata === 'object' ? meta.metadata : {};
  const h1 = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const base = fileName?.replace(/\.(md|markdown|txt)$/i, '').trim();
  const name = String(meta.name || meta.title || '').trim() || h1 || (base && !/^skill$/i.test(base) ? base : '') || 'Skill importé';
  return {
    name,
    description: String(meta.description || '').trim(),
    instructions: body,
    domain: String(md.domain || meta.domain || '').trim() || undefined,
    model: String(md['recommended-model'] || md.model || meta.model || '').trim() || undefined,
    temperature: num(md.temperature ?? meta.temperature),
    maxTokens: num(md['max-tokens'] ?? meta['max-tokens'] ?? meta.max_tokens),
    version: meta.version ?? md.version ? normVersion(meta.version ?? md.version) : undefined,
    author: meta.author ?? md.author ? String(meta.author ?? md.author).trim() : undefined,
    hasFrontmatter: !!m,
    fileName,
  };
}

/** Valeur YAML sûre : texte nu si possible, sinon entre guillemets doubles (échappement JSON). */
function yamlStr(s: string): string {
  const v = s ?? '';
  if (v && !/[\n:#'"{}[\],&*!|>%@`]|^[\s-?]|\s$/.test(v) && !/^(true|false|null|yes|no|~|[-+]?\d)/i.test(v)) return v;
  return JSON.stringify(v);
}

/** Écrit un skill au format SKILL.md (frontmatter name/description + métadonnées DACS, puis les instructions). */
export function skillToMd(s: Pick<Skill, 'name' | 'description' | 'instructions' | 'domain' | 'model' | 'temperature' | 'maxTokens' | 'version' | 'author'>): string {
  const meta: string[] = [];
  if (s.domain) meta.push(`  domain: ${yamlStr(s.domain)}`);
  if (s.model) meta.push(`  recommended-model: ${yamlStr(s.model)}`);
  if (s.temperature !== undefined) meta.push(`  temperature: ${s.temperature}`);
  if (s.maxTokens !== undefined) meta.push(`  max-tokens: ${s.maxTokens}`);
  // name et description d'abord (inchangés), puis version et auteur
  return ['---', `name: ${yamlStr(s.name)}`, `description: ${yamlStr(s.description)}`, `version: ${yamlStr(normVersion(s.version))}`, `author: ${yamlStr(s.author || '')}`, ...(meta.length ? ['metadata:', ...meta] : []), '---', '', s.instructions.trim(), ''].join('\n');
}

/** Découpe un texte collé contenant plusieurs SKILL.md à la suite (chaque frontmatter commence un skill). */
export function splitPastedSkills(text: string): string[] {
  const t = text.replace(/\r\n?/g, '\n').trim();
  if (!t) return [];
  const parts: string[] = [];
  const re = /(^|\n)---[ \t]*\n(?:[^\n]*\n)*?---[ \t]*(?=\n|$)/g;
  const starts: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const block = m[0];
    // Un frontmatter de skill contient « name: »
    if (/\nname\s*:/.test('\n' + block)) starts.push(m.index + (m[1] ? 1 : 0));
  }
  if (starts.length <= 1) return [t];
  if (starts[0] > 0 && t.slice(0, starts[0]).trim()) parts.push(t.slice(0, starts[0]));
  starts.forEach((s, i) => parts.push(t.slice(s, starts[i + 1] ?? t.length)));
  return parts.map((x) => x.trim()).filter(Boolean);
}
