/**
 * Workflows ComfyUI au FORMAT API (menu ComfyUI : « Save (API Format) » / « Export (API) »).
 * Un workflow est un objet { "<id du nœud>": { class_type, inputs, _meta? } }.
 *
 * À chaque génération, DACS :
 *  1. repère le nœud d'échantillonnage (KSampler, KSamplerAdvanced, SamplerCustom, SamplerCustomAdvanced…) ;
 *  2. remonte ses entrées « positive » / « negative » (directement ou via un guider / FluxGuidance /
 *     ConditioningCombine…) jusqu'aux nœuds d'encodage de texte, et y injecte le prompt et le prompt négatif
 *     (sauf si l'utilisateur a désigné les nœuds à la main dans « Gérer les workflows ») ;
 *  3. met une graine neuve dans le champ seed / noise_seed (aléatoire, ou celle saisie), et transmet steps et CFG ;
 *  4. envoie une requête neuve (nouveau client_id) : la graine change, donc ComfyUI ne renvoie pas l'image en cache.
 *
 * Marqueurs reconnus dans n'importe quelle valeur texte du workflow :
 *   %prompt%  %negative%  %seed%  %width%  %height%  %steps%  %cfg%  %count%
 * (une valeur égale à un marqueur numérique devient un nombre). Si %prompt% est présent, il est utilisé à la place de l'injection.
 */
import type { ImageParams } from '../types';
import { ProviderError } from '../types';

type Graph = Record<string, { class_type: string; inputs: Record<string, any>; _meta?: { title?: string } }>;

export interface ComfyWorkflow {
  id: string;
  name: string;
  /** Graphe au format API. */
  graph: Graph;
  /** « auto » : détection à chaque génération ; « manual » : nœuds choisis par l'utilisateur. */
  promptMode?: 'auto' | 'manual';
  /** Choix manuel : nœud + champ du prompt positif / négatif. */
  promptNodeId: string;
  promptField: string;
  negativeNodeId: string;
  negativeField: string;
  /** Appliquer la taille choisie aux nœuds qui ont width/height (ex. EmptyLatentImage). */
  applySize: boolean;
  /** Transmettre steps et CFG de DACS au nœud d'échantillonnage (vrai par défaut). */
  passStepsCfg?: boolean;
  /** Ancien réglage, conservé pour compatibilité : la graine est désormais renouvelée à chaque génération. */
  overrideSeed?: boolean;
  /**
   * Correspondances manuelles (prioritaires sur la détection), une par rôle, mémorisées par workflow.
   * null / absent = détection automatique ; pour le négatif, { nodeId: '' } = aucun prompt négatif.
   */
  promptMap?: FieldRef | null;
  negativeMap?: FieldRef | null;
  seedMap?: FieldRef | null;
  /**
   * Images de référence : quel nœud « Load Image » reçoit quelle image (slot = position dans
   * refImageIds, -1 = garder l'image du workflow). Absent = attribution automatique dans l'ordre des nœuds.
   */
  imageMaps?: ImageMap[];
  /** Images de référence propres à ce workflow (ids de la bibliothèque), mémorisées avec lui. */
  refImageIds?: string[];
  createdAt: number;
  /** Type de workflow : « image » (panneau Images) ou « video » (panneau Vidéo). Absent = déduit. */
  kind?: 'image' | 'video';
}

export interface ImageMap extends FieldRef {
  slot: number;
}

/** Un champ précis d'un nœud (ex. nœud « 459:474 », champ « on_false »). */
export interface FieldRef {
  nodeId: string;
  field: string;
}

/** Champ éditable listé dans « Gérer les workflows ». */
export interface EditableField {
  nodeId: string;
  title: string;
  classType: string;
  field: string;
  kind: 'text' | 'seed' | 'number';
  /** Aperçu de la valeur actuelle. */
  preview: string;
}

export interface WorkflowNode {
  id: string;
  classType: string;
  title: string;
  /** Champs texte modifiables (valeurs chaînes). */
  textFields: string[];
}

/** Cible d'injection : un nœud et ses champs de texte de prompt. */
export interface PromptTarget {
  nodeId: string;
  fields: string[];
  title: string;
}

export interface Targets {
  positive: PromptTarget | null;
  negative: PromptTarget | null;
  samplerIds: string[];
  /** Champs de graine où écrire une graine neuve à chaque génération. */
  seedFields: FieldRef[];
  usesMarker: boolean;
  /** Comment le positif a été trouvé (pour l'affichage). */
  how: 'marker' | 'sampler' | 'fallback' | 'manual' | 'none';
  /** Rôles réglés à la main. */
  manual: { positive: boolean; negative: boolean; seed: boolean };
}

/** Vérifie et lit un JSON de workflow ; refuse clairement le format « interface » (nodes + links). */
export function parseWorkflowJson(text: string): Graph {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`JSON invalide : ${(e as Error).message}`);
  }
  if (data && Array.isArray(data.nodes) && data.links) {
    throw new Error('Ce fichier est au format « interface » de ComfyUI. Ré-exportez-le avec « Save (API Format) » (ou Workflow → Export (API)).');
  }
  // Certains exports enveloppent le graphe dans { prompt: {...} }
  if (data && data.prompt && typeof data.prompt === 'object' && !data.class_type) data = data.prompt;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Le JSON doit être un objet { "id": { class_type, inputs } }.');
  const entries = Object.entries(data);
  if (!entries.length) throw new Error('Workflow vide.');
  for (const [id, n] of entries) {
    if (!n || typeof n !== 'object' || typeof (n as any).class_type !== 'string' || typeof (n as any).inputs !== 'object') {
      throw new Error(`Le nœud « ${id} » n'a pas class_type / inputs : ce n'est pas un workflow au format API.`);
    }
  }
  return data;
}

const isLink = (v: unknown): v is [string | number, number] => Array.isArray(v) && v.length === 2 && (typeof v[0] === 'string' || typeof v[0] === 'number') && typeof v[1] === 'number';

/** Champs qui contiennent un prompt positif dans les encodeurs connus (CLIPTextEncode, SDXL, Flux, SD3, Qwen…). */
const PROMPT_KEYS = ['text', 'text_g', 'text_l', 'clip_l', 't5xxl', 'prompt', 'positive_prompt', 'string', 'positive', 'user_prompt'];
/** Champs de prompt négatif portés par le même nœud (encodeurs « tout-en-un » type Qwen). */
const NEGATIVE_KEYS = ['negative_prompt', 'negative', 'neg_prompt'];

/** Un nœud est-il un encodeur de texte (CLIPTextEncode, TextEncodeQwenImage…, ou équivalent) ? */
function isTextEncoder(n: Graph[string]): boolean {
  if (/TextEncode|CLIPText|PromptEncode|Qwen.*(Encode|Prompt|Text)|Encode.*Qwen|T5.*Encode/i.test(n.class_type)) return true;
  return Object.keys(n.inputs || {}).some((k) => ['text', 'prompt', 'text_g', 't5xxl'].includes(k)) && Object.values(n.inputs).some(isLink);
}

/** Champs de prompt (positif) d'un nœud : valeurs texte, ou liens vers un nœud amont à remplir à la place. */
function promptFields(n: Graph[string]): string[] {
  const keys = Object.keys(n.inputs || {}).filter((k) => !NEGATIVE_KEYS.includes(k));
  const named = keys.filter((k) => PROMPT_KEYS.includes(k) && (typeof n.inputs[k] === 'string' || isLink(n.inputs[k])));
  if (named.length) return named;
  return keys.filter((k) => typeof n.inputs[k] === 'string' && !/name|prefix|sampler|scheduler|method|mode|device|type|format|unit|path|file/i.test(k));
}

const titleOf = (g: Graph, id: string) => g[id]?._meta?.title || g[id]?.class_type || id;

/**
 * Remonte une valeur texte reliée (switch, primitive string, concaténation…) jusqu'au champ qui la contient.
 * Pour un switch (on_true / on_false + booléen), suit la branche active.
 */
function traceTextSource(g: Graph, link: unknown, depth = 0): FieldRef | null {
  if (!isLink(link) || depth > 6) return null;
  const id = String(link[0]);
  const n = g[id];
  if (!n) return null;
  const inp = n.inputs || {};
  // Switch : branche choisie par le booléen (switch / boolean / select…)
  if ('on_true' in inp || 'on_false' in inp) {
    const flag = Object.entries(inp).find(([k, v]) => typeof v === 'boolean' || /^(switch|boolean|select|condition)$/i.test(k))?.[1];
    const branch = flag === true || flag === 1 ? 'on_true' : 'on_false';
    const v = inp[branch];
    if (typeof v === 'string') return { nodeId: id, field: branch };
    if (isLink(v)) return traceTextSource(g, v, depth + 1);
  }
  const strField = Object.keys(inp).find((k) => typeof inp[k] === 'string' && /text|string|value|prompt/i.test(k));
  if (strField) return { nodeId: id, field: strField };
  // Nœud intermédiaire : on suit le premier lien de type texte
  const next = Object.keys(inp).find((k) => isLink(inp[k]) && /text|string|value|prompt|input/i.test(k));
  return next ? traceTextSource(g, inp[next], depth + 1) : null;
}

/** Cible finale d'un nœud encodeur : son champ texte, ou le champ amont (switch, primitive…) qui l'alimente. */
function targetOfEncoder(g: Graph, id: string): PromptTarget | null {
  const n = g[id];
  if (!n) return null;
  const fields = promptFields(n);
  const direct = fields.filter((f) => typeof n.inputs[f] === 'string');
  if (direct.length) return { nodeId: id, fields: direct, title: titleOf(g, id) };
  const linked = fields.find((f) => isLink(n.inputs[f]));
  if (linked) {
    const src = traceTextSource(g, n.inputs[linked]);
    if (src) return { nodeId: src.nodeId, fields: [src.field], title: titleOf(g, src.nodeId) };
  }
  return null;
}

/** Négatif porté par le nœud encodeur lui-même (champ negative_prompt…), ou par son amont. */
function negativeInEncoder(g: Graph, id: string): PromptTarget | null {
  const n = g[id];
  if (!n) return null;
  const k = Object.keys(n.inputs || {}).find((x) => NEGATIVE_KEYS.includes(x));
  if (!k) return null;
  if (typeof n.inputs[k] === 'string') return { nodeId: id, fields: [k], title: titleOf(g, id) };
  const src = traceTextSource(g, n.inputs[k]);
  return src ? { nodeId: src.nodeId, fields: [src.field], title: titleOf(g, src.nodeId) } : null;
}

const numSort = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** TOUS les champs éditables de TOUS les nœuds : chaque champ texte et chaque champ de type graine (seed, noise_seed…). */
export function editableFields(g: Graph): EditableField[] {
  const out: EditableField[] = [];
  for (const id of Object.keys(g).sort(numSort)) {
    const n = g[id];
    for (const [field, v] of Object.entries(n.inputs || {})) {
      if (typeof v === 'string') out.push({ nodeId: id, title: titleOf(g, id), classType: n.class_type, field, kind: 'text', preview: v.length > 40 ? v.slice(0, 40) + '…' : v });
      else if (typeof v === 'number' && /seed/i.test(field)) out.push({ nodeId: id, title: titleOf(g, id), classType: n.class_type, field, kind: 'seed', preview: String(v) });
    }
  }
  return out;
}

/** Champs proposés comme candidats au prompt positif / négatif / graine par la détection automatique. */
export function candidateFields(g: Graph): { positive: FieldRef[]; negative: FieldRef[]; seed: FieldRef[] } {
  const t = detectTargets(g);
  const refs = (x: PromptTarget | null) => (x ? x.fields.map((f) => ({ nodeId: x.nodeId, field: f })) : []);
  return { positive: refs(t.positive), negative: refs(t.negative), seed: t.seedFields };
}

/** Remonte un lien de conditionnement (via FluxGuidance, ConditioningCombine, ControlNetApply…) jusqu'à un encodeur de texte. */
function traceToEncoder(g: Graph, link: unknown, depth = 0, seen = new Set<string>()): string | null {
  if (!isLink(link) || depth > 12) return null;
  const id = String(link[0]);
  if (seen.has(id)) return null;
  seen.add(id);
  const n = g[id];
  if (!n) return null;
  if (isTextEncoder(n)) return id;
  // Entrées de conditionnement à suivre, les plus probables d'abord
  const keys = Object.keys(n.inputs || {}).sort((a, b) => score(b) - score(a));
  for (const k of keys) {
    if (!isLink(n.inputs[k])) continue;
    if (!/cond|positive|negative/i.test(k)) continue;
    const found = traceToEncoder(g, n.inputs[k], depth + 1, seen);
    if (found) return found;
  }
  return null;
  function score(k: string) {
    return k === 'conditioning' ? 3 : k.startsWith('conditioning') ? 2 : /cond/i.test(k) ? 1 : 0;
  }
}

/** Nœuds d'échantillonnage (reçoivent positive/negative, ou un guider). */
function samplersOf(g: Graph): string[] {
  return Object.entries(g)
    .filter(([, n]) => isLink(n.inputs?.positive) || isLink(n.inputs?.guider) || /KSampler|SamplerCustom/i.test(n.class_type))
    .map(([id]) => id);
}

/** Lien positif / négatif d'un échantillonneur, en passant par son guider (CFGGuider, BasicGuider, DualCFGGuider…). */
function condLinks(g: Graph, samplerId: string) {
  const s = g[samplerId];
  let pos = s.inputs?.positive;
  let neg = s.inputs?.negative;
  if (!isLink(pos) && isLink(s.inputs?.guider)) {
    const gd = g[String(s.inputs.guider[0])];
    if (gd) {
      pos = gd.inputs?.positive ?? gd.inputs?.conditioning ?? gd.inputs?.cond1;
      neg = gd.inputs?.negative ?? gd.inputs?.cond2;
    }
  }
  return { pos, neg };
}

/** Détection automatique : nœud positif relié à « positive », négatif relié à « negative ». */
export function detectTargets(g: Graph): Targets {
  const samplerIds = samplersOf(g);
  const usesMarker = JSON.stringify(g).includes('%prompt%');
  let positive: PromptTarget | null = null;
  let negative: PromptTarget | null = null;
  for (const sid of samplerIds) {
    const { pos, neg } = condLinks(g, sid);
    const pe = traceToEncoder(g, pos);
    const ne = traceToEncoder(g, neg);
    if (!positive && pe) positive = targetOfEncoder(g, pe);
    if (!negative && ne && ne !== pe) negative = targetOfEncoder(g, ne) || negativeInEncoder(g, ne);
    if (positive) break;
  }
  // Négatif porté par l'encodeur positif lui-même (encodeurs Qwen / « tout-en-un » avec negative_prompt)
  if (!negative && positive) {
    const posEnc = samplerIds.map((sid) => traceToEncoder(g, condLinks(g, sid).pos)).find(Boolean);
    if (posEnc) negative = negativeInEncoder(g, posEnc);
  }
  let how: Targets['how'] = positive ? 'sampler' : 'none';
  if (!positive) {
    // Repli : premier encodeur de texte du graphe (CLIPTextEncode, TextEncodeQwen…)
    const first = Object.keys(g).sort(numSort).find((id) => isTextEncoder(g[id]) && targetOfEncoder(g, id));
    if (first) {
      positive = targetOfEncoder(g, first);
      negative = negative || negativeInEncoder(g, first);
      how = positive ? 'fallback' : 'none';
    }
  }
  if (usesMarker) how = 'marker';
  return { positive, negative, samplerIds, seedFields: detectSeedFields(g, samplerIds), usesMarker, how, manual: { positive: false, negative: false, seed: false } };
}

/** Champs de graine : ceux du sampler (ou du nœud qui les alimente, ex. RandomNoise / nœud Seed), puis toute autre graine numérique. */
function detectSeedFields(g: Graph, samplerIds: string[]): FieldRef[] {
  const out: FieldRef[] = [];
  const add = (r: FieldRef | null) => r && !out.some((x) => x.nodeId === r.nodeId && x.field === r.field) && out.push(r);
  const resolve = (nodeId: string, field: string): FieldRef | null => {
    const v = g[nodeId]?.inputs?.[field];
    if (typeof v === 'number') return { nodeId, field };
    if (isLink(v)) {
      const src = String(v[0]);
      const k = Object.keys(g[src]?.inputs || {}).find((x) => typeof g[src].inputs[x] === 'number' && /seed|value|int|number/i.test(x));
      return k ? { nodeId: src, field: k } : null;
    }
    return null;
  };
  for (const sid of samplerIds) {
    const sn = g[sid];
    add(resolve(sid, 'seed') || resolve(sid, 'noise_seed'));
    if (isLink(sn.inputs?.noise)) {
      const nid = String(sn.inputs.noise[0]);
      add(resolve(nid, 'noise_seed') || resolve(nid, 'seed'));
    }
  }
  for (const id of Object.keys(g).sort(numSort)) {
    for (const f of ['seed', 'noise_seed']) if (typeof g[id].inputs?.[f] === 'number') add({ nodeId: id, field: f });
  }
  return out;
}

const refOk = (g: Graph, r: FieldRef | null | undefined) => !!r && !!r.nodeId && !!g[r.nodeId] && r.field in (g[r.nodeId].inputs || {});

/** Cibles effectives d'un workflow : correspondances manuelles (par rôle) prioritaires, détection automatique sinon. */
export function resolveTargets(wf: ComfyWorkflow): Targets {
  const g = wf.graph;
  const t = detectTargets(g);
  // Ancien format (choix manuel global) → correspondances par rôle
  const promptMap = wf.promptMap ?? (wf.promptMode === 'manual' && wf.promptNodeId ? { nodeId: wf.promptNodeId, field: wf.promptField || 'text' } : null);
  const negativeMap = wf.negativeMap ?? (wf.promptMode === 'manual' ? { nodeId: wf.negativeNodeId || '', field: wf.negativeField || 'text' } : null);
  if (refOk(g, promptMap)) {
    t.positive = { nodeId: promptMap!.nodeId, fields: [promptMap!.field], title: titleOf(g, promptMap!.nodeId) };
    t.manual.positive = true;
    t.how = 'manual';
  }
  if (negativeMap) {
    t.negative = refOk(g, negativeMap) ? { nodeId: negativeMap.nodeId, fields: [negativeMap.field], title: titleOf(g, negativeMap.nodeId) } : negativeMap.nodeId === '' ? null : t.negative;
    t.manual.negative = true;
  }
  if (refOk(g, wf.seedMap)) {
    // La graine mappée passe en premier (les autres graines du graphe sont aussi renouvelées)
    t.seedFields = [wf.seedMap!, ...t.seedFields.filter((x) => !(x.nodeId === wf.seedMap!.nodeId && x.field === wf.seedMap!.field))];
    t.manual.seed = true;
  }
  return t;
}

/** Texte lisible « nœud 6 « CLIP Text Encode » → text » pour l'interface. */
export function describeTargets(t: Targets): string {
  const one = (x: PromptTarget) => `nœud ${x.nodeId} « ${x.title} » → ${x.fields.join(' + ')}`;
  const pos = t.how === 'marker' && !t.manual.positive ? '%prompt% (marqueur)' : t.positive ? one(t.positive) : 'aucun nœud de prompt trouvé';
  const how = t.manual.positive ? 'manuel' : t.how === 'sampler' ? 'détecté via le sampler' : t.how === 'fallback' ? 'premier encodeur trouvé' : '';
  const neg = t.negative ? ` ; négatif : ${one(t.negative)}${t.manual.negative ? ' (manuel)' : ''}` : '';
  const seed = t.seedFields[0] ? ` ; graine : nœud ${t.seedFields[0].nodeId} → ${t.seedFields[0].field}${t.manual.seed ? ' (manuel)' : ''}` : ' ; aucune graine trouvée';
  return `${pos}${how ? ` (${how})` : ''}${neg}${seed}`;
}

/** Nœuds texte du workflow : encodeurs d'abord (conservé pour compatibilité). */
export function workflowNodes(g: Graph): WorkflowNode[] {
  return Object.entries(g)
    .map(([id, n]) => ({ id, classType: n.class_type, title: titleOf(g, id), textFields: Object.keys(n.inputs || {}).filter((f) => typeof n.inputs[f] === 'string') }))
    .filter((n) => n.textFields.length)
    .sort((a, b) => Number(isTextEncoder(g[b.id])) - Number(isTextEncoder(g[a.id])) || numSort(a.id, b.id));
}

/** Compatibilité avec l'ancien import : détection exprimée en champs de workflow. */
export function detectPromptNodes(g: Graph) {
  const t = detectTargets(g);
  return {
    promptNodeId: t.positive?.nodeId || '',
    promptField: t.positive?.fields[0] || 'text',
    negativeNodeId: t.negative?.nodeId || '',
    negativeField: t.negative?.fields[0] || 'text',
    usesMarker: t.usesMarker,
  };
}

/** Pose une valeur numérique dans un champ, ou dans le nœud source si le champ est relié (ex. nœud « Seed »). */
function setNumber(g: Graph, nodeId: string, field: string, value: number) {
  const n = g[nodeId];
  if (!n || !(field in (n.inputs || {}))) return false;
  const v = n.inputs[field];
  // Nombre, ou nombre écrit en texte (certains nœuds personnalisés)
  if (typeof v === 'number' || (typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v))) {
    n.inputs[field] = value;
    return true;
  }
  if (isLink(v)) {
    const src = g[String(v[0])];
    const k = src && Object.keys(src.inputs || {}).find((x) => typeof src.inputs[x] === 'number' && /seed|value|int|number/i.test(x));
    if (k) {
      src.inputs[k] = value;
      return true;
    }
  }
  return false;
}

/** Graine maximale acceptée universellement par les nœuds ComfyUI (entier signé 32 bits). */
export const MAX_COMFY_SEED = 2147483647;

/** Remplit le workflow avec le prompt et les réglages choisis, prêt pour POST /prompt. */
export function applyWorkflow(wf: ComfyWorkflow, s: ImageParams): Graph {
  const g: Graph = structuredClone(wf.graph);
  // Graine neuve à chaque génération (sauf si l'utilisateur en a fixé une) : évite l'image en cache.
  // Normalisée dans [0, 2 147 483 647] (int32 max) : certains nœuds rejettent toute valeur au-delà.
  const rawSeed = s.seed ?? Math.floor(Math.random() * (MAX_COMFY_SEED + 1));
  const seed = (((rawSeed % (MAX_COMFY_SEED + 1)) + (MAX_COMFY_SEED + 1)) % (MAX_COMFY_SEED + 1));
  const markers: Record<string, string | number> = {
    '%prompt%': s.prompt,
    '%negative%': s.negativePrompt || '',
    '%seed%': seed,
    '%width%': s.width,
    '%height%': s.height,
    '%steps%': s.steps,
    '%cfg%': s.cfg,
    '%count%': s.count,
  };
  for (const node of Object.values(g)) {
    for (const [k, v] of Object.entries(node.inputs || {})) {
      if (typeof v !== 'string' || !v.includes('%')) continue;
      if (v.trim() in markers) node.inputs[k] = markers[v.trim()];
      else node.inputs[k] = v.replace(/%(prompt|negative|seed|width|height|steps|cfg|count)%/g, (m) => String(markers[m]));
    }
  }

  // Injection du prompt (le marqueur %prompt%, s'il existe, a déjà été remplacé)
  const t = resolveTargets(wf);
  if (!t.usesMarker || t.manual.positive) {
    if (!t.positive) throw new ProviderError('badrequest', `Workflow « ${wf.name} » : aucun champ de prompt trouvé. Mappez « Prompt positif » dans Réglages → Fournisseurs → ComfyUI → Workflows, ou placez %prompt% dans le workflow.`);
    for (const f of t.positive.fields) if (g[t.positive.nodeId]) g[t.positive.nodeId].inputs[f] = s.prompt;
  }
  if (t.negative && (t.manual.negative || !JSON.stringify(wf.graph).includes('%negative%'))) {
    for (const f of t.negative.fields) if (g[t.negative.nodeId]) g[t.negative.nodeId].inputs[f] = s.negativePrompt || '';
  }

  // Graine neuve dans le(s) champ(s) de graine (mappé en premier, puis seed / noise_seed détectés)
  for (const r of t.seedFields) setNumber(g, r.nodeId, r.field, seed);

  // Échantillonneur : steps et CFG (et nœuds liés : planificateur, guider)
  const passStepsCfg = wf.passStepsCfg !== false;
  for (const sid of t.samplerIds) {
    const sn = g[sid];
    if (passStepsCfg) {
      setNumber(g, sid, 'steps', s.steps);
      if (isLink(sn.inputs?.sigmas)) setNumber(g, String(sn.inputs.sigmas[0]), 'steps', s.steps);
      setNumber(g, sid, 'cfg', s.cfg);
      if (isLink(sn.inputs?.guider)) setNumber(g, String(sn.inputs.guider[0]), 'cfg', s.cfg);
    }
  }
  // Toute autre graine numérique du graphe est aussi renouvelée (ex. RandomNoise non relié directement)
  for (const n of Object.values(g)) {
    if (typeof n.inputs?.seed === 'number') n.inputs.seed = seed;
    if (typeof n.inputs?.noise_seed === 'number') n.inputs.noise_seed = seed;
  }

  if (wf.applySize) {
    for (const n of Object.values(g)) {
      const inp = n.inputs || {};
      if (typeof inp.width === 'number' && typeof inp.height === 'number') {
        inp.width = s.width;
        inp.height = s.height;
        if (typeof inp.batch_size === 'number') inp.batch_size = s.count;
      }
    }
  }
  return g;
}

/**
 * Nœuds d'entrée d'image du workflow (LoadImage, LoadImageMask, chargeurs d'images personnalisés…) :
 * champ texte « image » (nom de fichier dans le dossier input de ComfyUI) ou équivalent.
 */
export function detectImageInputs(g: Graph): (FieldRef & { title: string; classType: string })[] {
  const out: (FieldRef & { title: string; classType: string })[] = [];
  for (const id of Object.keys(g).sort(numSort)) {
    const n = g[id];
    const inp = n.inputs || {};
    const byClass = /LoadImage|Load ?Image|ImageLoader|LoadImageMask|ImageInput|ReferenceImage/i.test(n.class_type);
    for (const [k, v] of Object.entries(inp)) {
      if (typeof v !== 'string') continue;
      const imageField = k === 'image' || /(^|_)image(_path|_name|_file)?$/i.test(k) || /\.(png|jpe?g|webp)$/i.test(v);
      if ((byClass && (k === 'image' || imageField)) || (!byClass && k === 'image' && /\.(png|jpe?g|webp)/i.test(v))) {
        out.push({ nodeId: id, field: k, title: titleOf(g, id), classType: n.class_type });
      }
    }
  }
  return out;
}

/** Correspondances effectives des images : celles du workflow, sinon nœud n°i ← référence n°i. */
export function resolveImageMaps(wf: ComfyWorkflow): ImageMap[] {
  if (wf.imageMaps?.length) return wf.imageMaps.filter((m) => wf.graph[m.nodeId] && m.field in (wf.graph[m.nodeId].inputs || {}));
  return detectImageInputs(wf.graph).map((x, i) => ({ nodeId: x.nodeId, field: x.field, slot: i }));
}

const VIDEO_FILE_EXT = /\.(mp4|mov|webm|mkv|avi|gif|m4v)$/i;
const AUDIO_FILE_EXT = /\.(mp3|wav|flac|m4a|ogg|aac|opus)$/i;

/**
 * Nœuds d'entrée vidéo du workflow (Load Video, VHS_LoadVideo, chargeurs vidéo…) : on ne retient
 * qu'un champ littéral (chaîne = nom de fichier dans le dossier input de ComfyUI), jamais une entrée
 * reliée à un autre nœud (celle-ci est un tableau [id, slot], pas une chaîne).
 */
export function detectVideoInputs(g: Graph): (FieldRef & { title: string; classType: string })[] {
  const out: (FieldRef & { title: string; classType: string })[] = [];
  for (const id of Object.keys(g).sort(numSort)) {
    const n = g[id];
    const byClass = /LoadVideo|VHS_LoadVideo|Load ?Video|VideoLoader|VideoLoad/i.test(n.class_type);
    for (const [k, v] of Object.entries(n.inputs || {})) {
      if (typeof v !== 'string') continue;
      const field = (byClass && (k === 'video' || k === 'file' || k === 'video_path')) || VIDEO_FILE_EXT.test(v);
      if (field) out.push({ nodeId: id, field: k, title: titleOf(g, id), classType: n.class_type });
    }
  }
  return out;
}

/** Nœuds d'entrée audio du workflow (Load Audio, VHS_LoadAudio…), même logique de champ littéral. */
export function detectAudioInputs(g: Graph): (FieldRef & { title: string; classType: string })[] {
  const out: (FieldRef & { title: string; classType: string })[] = [];
  for (const id of Object.keys(g).sort(numSort)) {
    const n = g[id];
    const byClass = /LoadAudio|VHS_LoadAudio|Load ?Audio|AudioLoader|AudioLoad/i.test(n.class_type);
    for (const [k, v] of Object.entries(n.inputs || {})) {
      if (typeof v !== 'string') continue;
      const field = (byClass && (k === 'audio' || k === 'file' || k === 'audio_path')) || AUDIO_FILE_EXT.test(v);
      if (field) out.push({ nodeId: id, field: k, title: titleOf(g, id), classType: n.class_type });
    }
  }
  return out;
}

/** Premier nœud d'entrée vidéo du workflow (ou null). */
export function resolveVideoInput(wf: ComfyWorkflow): FieldRef | null {
  const v = detectVideoInputs(wf.graph)[0];
  return v ? { nodeId: v.nodeId, field: v.field } : null;
}

/** Premier nœud d'entrée audio du workflow (ou null). */
export function resolveAudioInput(wf: ComfyWorkflow): FieldRef | null {
  const a = detectAudioInputs(wf.graph)[0];
  return a ? { nodeId: a.nodeId, field: a.field } : null;
}

/** Déduit si un workflow est « video » (présence d'un nœud vidéo) ou « image », d'après son graphe. */
export function workflowKind(g: Graph): 'image' | 'video' {
  const isVideo = Object.values(g).some((n) => /SaveVideo|VideoCombine|CreateVideo|LoadVideo|Wan[^a-z]*Video|ImageToVideo|ReferenceToVideo|TextToVideo|(^|[^a-z])[tir]2v([^a-z]|$)|HunyuanVideo|CogVideo|LTX.*Video|Mochi|AnimateDiff|(^|[^a-z])svd([^a-z]|$)|VHS_/i.test(n?.class_type || ''));
  return isVideo ? 'video' : 'image';
}

/** Un emplacement d'entrée média du workflow, relié à un nœud consommateur. */
export interface MediaSlot {
  kind: 'image' | 'video' | 'audio';
  /** Nom du champ du nœud consommateur (ex. « first_frame », « image1 », « video1 », « audio1 »). */
  role: string;
  /** Nœud chargeur (Load Image / Load Video / Load Audio) et son champ fichier. */
  loaderNodeId: string;
  loaderField: string;
  /** Nœud qui consomme la sortie du chargeur, et le champ par lequel il la reçoit. */
  consumerNodeId: string;
  consumerField: string;
  /** Position 1-based dans sa catégorie (image1 = 1re image, etc.), pour la convention @imageN du prompt. */
  index: number;
}

/**
 * Emplacements d'entrée média RÉELLEMENT câblés du workflow : chaque nœud Load Image / Load Video /
 * Load Audio dont la sortie est connectée à un autre nœud devient un slot. Un chargeur présent mais
 * dont la sortie ne va nulle part est ignoré (non lié) — comme une image de galerie non utilisée.
 */
export function detectMediaSlots(g: Graph): MediaSlot[] {
  // 1. Index des nœuds chargeurs (type + champ fichier). Un nœud n'est que d'un seul type.
  const loaders = new Map<string, { kind: 'image' | 'video' | 'audio'; field: string }>();
  for (const x of detectImageInputs(g)) if (!loaders.has(x.nodeId)) loaders.set(x.nodeId, { kind: 'image', field: x.field });
  for (const x of detectVideoInputs(g)) if (!loaders.has(x.nodeId)) loaders.set(x.nodeId, { kind: 'video', field: x.field });
  for (const x of detectAudioInputs(g)) if (!loaders.has(x.nodeId)) loaders.set(x.nodeId, { kind: 'audio', field: x.field });

  // 2. Slots = chargeurs dont la sortie est consommée par une entrée d'un autre nœud
  const seen = new Set<string>();
  const found: Omit<MediaSlot, 'index'>[] = [];
  for (const cid of Object.keys(g).sort(numSort)) {
    for (const [field, v] of Object.entries(g[cid].inputs || {})) {
      if (!isLink(v)) continue;
      const loader = loaders.get(String(v[0]));
      if (!loader) continue;
      const key = `${cid}:${field}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ kind: loader.kind, role: field, loaderNodeId: String(v[0]), loaderField: loader.field, consumerNodeId: cid, consumerField: field });
    }
  }

  // 3. Tri par catégorie (image → vidéo → audio) puis par nom de rôle, numérotation par catégorie
  const order: Record<MediaSlot['kind'], number> = { image: 0, video: 1, audio: 2 };
  found.sort((a, b) => order[a.kind] - order[b.kind] || a.role.localeCompare(b.role, undefined, { numeric: true }));
  const counters: Record<MediaSlot['kind'], number> = { image: 0, video: 0, audio: 0 };
  return found.map((f) => ({ ...f, index: ++counters[f.kind] }));
}

const NOT_IMAGE: RegExp[] = [
  // Composants partiels : VAE, encodeurs de texte / CLIP, LoRA, ControlNet, IP-Adapter, embeddings
  /(^|[^a-z])(vae|taesd)([^a-z]|$)/,
  /clip/,
  /(^|[^a-z])u?m?t5/,
  /text[_-]?encoder/,
  /lora|lycoris|locon/,
  /controlnet|ip-?adapter|embedding/,
  // Agrandisseurs
  /upscal|esrgan|swinir|ultrasharp/,
  // Audio / musique / voix
  /audio|music|ace[_-]?step|(^|[^a-z])yue|musicgen|whisper|(^|[^a-z])tts|vocoder/,
  // Vidéo
  /(^|[^a-z])wan\d|(^|[^a-z])ltx|hunyuan[_-]?video|cogvideo|mochi|animatediff|(^|[^a-z])svd|(^|[^a-z])[it]2v([^a-z]|$)|video/,
  // 3D et segmentation
  /hunyuan[_-]?3d|triposr|(^|[^a-z])sam\d|segment/,
  // Fichiers partiels / en cours de téléchargement
  /partial|incomplete|\.part$|\.tmp$|-\d{5}-of-\d{5}/,
];

/**
 * Filtre STRICT des checkpoints d'image : extensions de modèles complets seulement, et exclusion
 * des VAE, CLIP / encodeurs de texte, LoRA, upscalers, ControlNet, modèles audio/musique, vidéo, 3D
 * et fichiers partiels ou en cours de téléchargement.
 */
export function isImageCheckpoint(name: string): boolean {
  if (!/\.(safetensors|ckpt|pt|pth|bin|gguf)$/i.test(name)) return false;
  const base = name.toLowerCase().split(/[\\/]/).pop() || '';
  const folder = name.toLowerCase().includes('/') || name.includes('\\') ? name.toLowerCase().replace(/[^\\/]+$/, '') : '';
  return !NOT_IMAGE.some((re) => re.test(base) || (folder && re.test(folder)));
}
