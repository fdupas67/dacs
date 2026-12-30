/**
 * Adaptateur vidéo ComfyUI GÉNÉRIQUE : n'importe quel workflow vidéo importé au format API
 * (Wan 3.0, LTX, MiniMax…). Réutilise le moteur ComfyUI du panneau Image : téléversement des images
 * de référence (uploadToComfy), suivi par websocket (watchComfy) et interrogation de /history.
 *
 * Pilotage, dans cet ordre :
 *  1. marqueurs génériques partout dans le graphe : %prompt%, %negative%, %seed%, %duration% ;
 *  2. nœud vidéo principal (le nœud Wan s'il existe, sinon le nœud vidéo qui porte le plus de champs
 *     pilotables) : durée (duration / model.duration / length) écrite en respectant son type ; prompt et
 *     prompt négatif s'il n'y a pas de marqueur. Graine (seed / noise_seed / rand_seed) dans TOUS les nœuds ;
 *     nœuds séparés : « … duration » (champ value) et ResolutionSelector (megapixels, aspect_ratio) ;
 *  3. seulement si un nœud Wan est présent : ses champs « model.* » (clés littérales avec un point).
 * Une clé n'est écrite que si elle existe déjà dans le workflow. Le nœud SaveVideo reçoit le format.
 */
import { log } from '../../lib/logs';
import { dataUrlToBlob, joinUrl, request, requestJson } from '../http';
import { MAX_COMFY_SEED, detectMediaSlots, resolveAudioInput, resolveImageMaps, resolveTargets, resolveVideoInput, type ComfyWorkflow } from '../images/comfyWorkflow';
import { uploadBlobToComfy, uploadToComfy, watchComfy } from '../images/stableDiffusion';
import { ProviderError, type ModelInfo, type ProviderConfig, type VideoAdapter } from '../types';

type Graph = ComfyWorkflow['graph'];
type Inputs = Record<string, unknown>;

/** Nœud vidéo Wan du graphe (ex. « Wan3ReferenceToVideoApi »), ou null. */
export function findWanNode(graph: Graph | null | undefined): string | null {
  if (!graph) return null;
  return Object.keys(graph).find((id) => /Wan.*Video/i.test(graph[id]?.class_type || '')) || null;
}

/** Nœud partenaire (exécuté par Comfy.org, clé API requise) : class_type en « …Api » ou nœud Wan. */
export const isPartnerNode = (classType: string) => /Api$/.test(classType) || /Wan.*Video/i.test(classType);

/** Nœud d'enregistrement vidéo (class_type contenant « SaveVideo »), ou null. */
function findSaveVideoNode(graph: Graph): string | null {
  return Object.keys(graph).find((id) => (graph[id]?.class_type || '').includes('SaveVideo')) || null;
}

const SEED_KEYS = ['seed', 'noise_seed', 'rand_seed', 'model.seed'];
const DURATION_KEYS = ['duration', 'model.duration', 'length'];
const PROMPT_KEYS = ['model.prompt', 'prompt', 'prompt_text', 'positive_prompt', 'text'];
const NEGATIVE_KEYS = ['model.negative_prompt', 'negative_prompt', 'negative'];
/** Nœuds qui ne sont pas « le » nœud de génération (entrées, sorties, assemblage). */
const NOT_MAIN = /Save|Load|Preview|Combine|CreateVideo|GetVideo|Upscale/i;

/**
 * Nœud vidéo principal : le nœud Wan s'il existe, sinon le nœud dont le class_type évoque la vidéo
 * (ou un nœud partenaire « …Api ») qui porte le plus de champs pilotables (graine, durée, prompt).
 */
export function findMainVideoNode(graph: Graph | null | undefined): string | null {
  if (!graph) return null;
  const wan = findWanNode(graph);
  if (wan) return wan;
  let best: string | null = null;
  let score = 0;
  for (const id of Object.keys(graph)) {
    const ct = graph[id]?.class_type || '';
    if (NOT_MAIN.test(ct) || !/video|Api$/i.test(ct)) continue;
    const inp = (graph[id].inputs || {}) as Inputs;
    const sc = 1 + [...SEED_KEYS, ...DURATION_KEYS, ...PROMPT_KEYS, ...NEGATIVE_KEYS].filter((k) => k in inp).length;
    if (sc > score) (best = id), (score = sc);
  }
  return best;
}

/** Workflow vidéo (pour l'éditeur de workflows) : nœud vidéo principal ou nœud d'enregistrement vidéo. */
export function isVideoWorkflow(graph: Graph | null | undefined): boolean {
  if (!graph) return false;
  return !!findMainVideoNode(graph) || !!findSaveVideoNode(graph) || Object.values(graph).some((n) => /VideoCombine|CreateVideo/i.test(n?.class_type || ''));
}

/** Remplace les marqueurs dans tous les champs texte (un champ réduit à un marqueur prend la valeur telle quelle). */
function replaceMarkers(g: Graph, markers: Record<string, string | number>) {
  const re = new RegExp(Object.keys(markers).map((m) => m.replace(/%/g, '%')).join('|'), 'g');
  for (const node of Object.values(g)) {
    const inp = (node.inputs || {}) as Inputs;
    for (const [k, v] of Object.entries(inp)) {
      if (typeof v !== 'string' || !v.includes('%')) continue;
      if (v.trim() in markers) inp[k] = markers[v.trim()];
      else inp[k] = v.replace(re, (m) => String(markers[m]));
    }
  }
}

/** Écrit une valeur dans un champ EXISTANT en gardant son type (nombre → nombre, texte → texte ; un lien n'est pas touché). */
function writeTyped(inp: Inputs, key: string, value: number | string | boolean) {
  if (!(key in inp)) return false;
  const cur = inp[key];
  if (Array.isArray(cur)) return false;
  if (typeof cur === 'number') inp[key] = Number(value);
  else if (typeof cur === 'string') inp[key] = String(value);
  else inp[key] = value;
  return true;
}

/** Mégapixels du nœud ResolutionSelector selon la résolution choisie (0.9 si inconnue). */
const MEGAPIXELS: Record<string, number> = { '480p': 0.4, '720p': 0.9, '1080p': 2.0 };
/** Libellés EXACTS du champ aspect_ratio de ResolutionSelector ; un ratio absent de la table n'est pas écrit. */
export const ASPECT_LABELS: Record<string, string> = {
  '16:9': '16:9 (Widescreen)',
  '9:16': '9:16 (Portrait Widescreen)',
  '4:3': '4:3 (Standard)',
  '3:4': '3:4 (Portrait Standard)',
  '1:1': '1:1 (Square)',
};

/**
 * Durée et résolution quand elles vivent dans des nœuds séparés du nœud vidéo principal :
 * - durée : nœud dont le titre contient « duration » et qui a un champ numérique « value » (ex. PrimitiveFloat « Float (duration) ») ;
 * - résolution : nœud ResolutionSelector (megapixels selon 480p / 720p / 1080p, aspect_ratio selon la table).
 */
export function applySeparateNodes(g: Graph, duration: number, resolution: string, ratio: string) {
  for (const n of Object.values(g)) {
    const inp = (n.inputs || {}) as Inputs;
    const title = String((n as { _meta?: { title?: string } })._meta?.title || '');
    if (/duration/i.test(title) && typeof inp.value === 'number') inp.value = Number(duration);
    if (n.class_type === 'ResolutionSelector') {
      if ('megapixels' in inp && !Array.isArray(inp.megapixels)) inp.megapixels = MEGAPIXELS[String(resolution || '').toLowerCase()] ?? 0.9;
      const label = ASPECT_LABELS[ratio];
      if (label && 'aspect_ratio' in inp && !Array.isArray(inp.aspect_ratio)) inp.aspect_ratio = label;
    }
  }
}

/** Texte lisible des erreurs de validation par nœud renvoyées par ComfyUI. */
function nodeErrorsText(nodeErrors: Record<string, any>, graph: any): string {
  return Object.entries(nodeErrors)
    .map(([nid, ne]: [string, any]) => {
      const title = graph?.[nid]?._meta?.title || ne.class_type || graph?.[nid]?.class_type || '';
      const msgs = (ne.errors || []).map((er: any) => `${er.message}${er.details ? ` (${er.details})` : ''}`).join(' ; ');
      return `nœud ${nid}${title ? ` « ${title} »` : ''} : ${msgs}`;
    })
    .join(' | ');
}

const VIDEO_EXT = /\.(mp4|webm|mov|gif|mkv)$/i;
const MIME_OF: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', gif: 'image/gif', mkv: 'video/x-matroska' };

const caps = { text: false, vision: false, image: false, audio: false, tools: false, json: false };

export const comfyVideoAdapter: VideoAdapter = {
  type: 'comfyui-video',
  async listModels(p: ProviderConfig): Promise<ModelInfo[]> {
    return [{ id: 'wan3.0-video', name: 'Wan 3.0 (workflow ComfyUI)', providerId: p.id, capabilities: caps }];
  },
  async test(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/system_stats'), { headers: p.extraHeaders, label: 'ComfyUI stats' });
    return `ComfyUI ${j.system?.comfyui_version || ''} joignable`;
  },
  async generate(p, params, signal) {
    const wf = params.workflow;
    if (!wf) throw new ProviderError('badrequest', "Choisissez d'abord votre workflow vidéo dans le sélecteur Workflow du panneau Vidéo.");
    // Graine normalisée dans [0, 2 147 483 647] (int32 max) : certains nœuds (ex. HappyWan Video Edit)
    // rejettent toute valeur au-delà. Une graine trop grande fournie à la main est ramenée par modulo.
    const rawSeed = params.seed ?? Math.floor(Math.random() * (MAX_COMFY_SEED + 1));
    const seed = (((rawSeed % (MAX_COMFY_SEED + 1)) + (MAX_COMFY_SEED + 1)) % (MAX_COMFY_SEED + 1));
    // Clé API Comfy seulement pour les nœuds partenaires (« …Api », Wan) ; un workflow local n'en demande pas.
    // Vérifié avant tout envoi (téléversements compris).
    if (!p.apiKey && Object.values(wf.graph).some((n) => isPartnerNode(n?.class_type || ''))) {
      throw new ProviderError('auth', 'Ajoutez votre clé API Comfy (platform.comfy.org → API Keys) dans ce fournisseur pour utiliser les nœuds partenaires (Wan, etc.).');
    }

    const g: Graph = structuredClone(wf.graph);
    const raw = JSON.stringify(wf.graph);
    // 1. Marqueurs génériques, partout
    replaceMarkers(g, { '%prompt%': params.prompt, '%negative%': params.negativePrompt || '', '%seed%': seed, '%duration%': params.duration });

    // 2. Nœud vidéo principal : graine et durée (même dans des champs numériques), prompt sans marqueur
    const mainId = findMainVideoNode(g);
    const wanId = findWanNode(g);
    const main = mainId ? ((g[mainId].inputs || (g[mainId].inputs = {})) as Inputs) : null;
    if (main) for (const k of DURATION_KEYS) writeTyped(main, k, params.duration);
    // Graine : champs seed / noise_seed / rand_seed de TOUS les nœuds (ex. RandomNoise.noise_seed), type gardé
    for (const n of Object.values(g)) {
      const inp = (n.inputs || {}) as Inputs;
      for (const k of SEED_KEYS) writeTyped(inp, k, seed);
    }
    // Paramètres portés par des nœuds séparés (ex. MiniMax-H3) : durée et résolution
    applySeparateNodes(g, params.duration, params.resolution, params.ratio);
    if (!raw.includes('%prompt%')) {
      const key = main && PROMPT_KEYS.find((k) => typeof main[k] === 'string');
      if (main && key) main[key] = params.prompt;
      else {
        // Repli : champ de prompt détecté (ou choisi) dans l'éditeur de workflows
        const tg = resolveTargets(wf);
        if (tg.positive) for (const f of tg.positive.fields) if (g[tg.positive.nodeId]) g[tg.positive.nodeId].inputs[f] = params.prompt;
      }
    }
    if (!raw.includes('%negative%') && params.negativePrompt && main) {
      const key = NEGATIVE_KEYS.find((k) => typeof main[k] === 'string');
      if (key) main[key] = params.negativePrompt;
    }

    // 3. Seulement avec un nœud Wan : ses champs spécifiques (s'ils existent)
    if (wanId) {
      const w = (g[wanId].inputs || (g[wanId].inputs = {})) as Inputs;
      writeTyped(w, 'model.prompt', params.prompt);
      writeTyped(w, 'model.resolution', params.resolution);
      writeTyped(w, 'model.ratio', params.ratio);
      writeTyped(w, 'model.audio', params.audio);
      writeTyped(w, 'model.prompt_extend', params.promptExtend);
      writeTyped(w, 'watermark', false);
    }

    // Nœud SaveVideo : format choisi (codec / encodage inchangés)
    const saveId = findSaveVideoNode(g);
    if (saveId && 'format' in (g[saveId].inputs || {})) g[saveId].inputs.format = params.format || 'mp4';

    // Entrées média par SLOT : chaque Load Image/Video/Audio réellement câblé du workflow est un slot.
    // Un slot assigné reçoit son média ; un slot NON fourni est délié (on retire la connexion vers le
    // nœud consommateur), pour qu'aucune image/vidéo/audio « fantôme » du workflow ne soit utilisée.
    const slots = detectMediaSlots(wf.graph);
    if (params.slotAssignments !== undefined && slots.length) {
      const EXT: Record<string, string> = { image: 'png', video: 'mp4', audio: 'mp3' };
      const byKey = new Map((params.slotAssignments || []).map((a) => [`${a.consumerNodeId}:${a.consumerField}`, a]));
      let filled = 0;
      let unlinked = 0;
      for (const slot of slots) {
        const a = byKey.get(`${slot.consumerNodeId}:${slot.consumerField}`);
        const blob = a?.blob || (a?.dataUrl ? dataUrlToBlob(a.dataUrl) : null);
        if (blob) {
          const name = a?.name || `dacs_${slot.kind}${slot.index}.${EXT[slot.kind]}`;
          g[slot.loaderNodeId].inputs[slot.loaderField] = await uploadBlobToComfy(p, blob, name, signal, 'un média de référence');
          filled++;
        } else if (g[slot.consumerNodeId]?.inputs) {
          delete g[slot.consumerNodeId].inputs[slot.consumerField];
          unlinked++;
        }
      }
      log('info', `ComfyUI vidéo : ${slots.length} slot(s) détecté(s) — ${filled} fourni(s), ${unlinked} délié(s)`);
    } else {
      // Compat : workflow sans slot câblé, ou appel sans slotAssignments (ancien mapping par ordre).
      const refs = params.refImages || [];
      if (refs.length) {
        const maps = resolveImageMaps(wf).filter((m) => m.slot >= 0 && refs[m.slot]);
        if (!maps.length) throw new ProviderError('badrequest', `Le workflow « ${wf.name} » n'a pas de nœud « Load Image » relié à vos images de référence : ajoutez-en un, mappez-les dans Réglages → Fournisseurs → ComfyUI (vidéo) → Workflows, ou retirez les références.`);
        for (const m of maps) g[m.nodeId].inputs[m.field] = await uploadToComfy(p, refs[m.slot], signal);
        log('info', `ComfyUI vidéo : ${maps.length} image(s) de référence placée(s)`, maps.map((m) => `@image${m.slot + 1} → nœud ${m.nodeId}.${m.field} = ${g[m.nodeId].inputs[m.field]}`).join(' ; '));
      }
      if (params.sourceVideoBlob) {
        const vin = resolveVideoInput(wf);
        if (!vin) throw new ProviderError('badrequest', `Le workflow « ${wf.name} » n'a pas de nœud « Load Video » : ajoutez-en un pour éditer une vidéo source, ou retirez la vidéo.`);
        g[vin.nodeId].inputs[vin.field] = await uploadBlobToComfy(p, params.sourceVideoBlob, params.sourceVideoName || 'dacs_source.mp4', signal, 'la vidéo source');
      }
      if (params.audioBlob) {
        const ain = resolveAudioInput(wf);
        if (!ain) throw new ProviderError('badrequest', `Le workflow « ${wf.name} » n'a pas de nœud « Load Audio » : ajoutez-en un pour fournir une piste audio, ou retirez l'audio.`);
        g[ain.nodeId].inputs[ain.field] = await uploadBlobToComfy(p, params.audioBlob, params.audioName || 'dacs_audio.mp3', signal, "la piste audio");
      }
    }

    // Envoi
    const clientId = Math.random().toString(36).slice(2);
    const ws = watchComfy(p, clientId);
    let id: string;
    try {
      const r = await requestJson(joinUrl(p.baseUrl, '/prompt'), { body: { prompt: g, client_id: clientId, ...(p.apiKey ? { extra_data: { api_key_comfy_org: p.apiKey } } : {}) }, headers: p.extraHeaders, signal, label: 'ComfyUI prompt' });
      id = r.prompt_id;
      if (r.node_errors && Object.keys(r.node_errors).length) throw new ProviderError('badrequest', nodeErrorsText(r.node_errors, g));
    } catch (e: any) {
      ws.close();
      if (e?.detail) {
        try {
          const j = JSON.parse(e.detail);
          if (j.node_errors && Object.keys(j.node_errors).length) throw new ProviderError('badrequest', `${j.error?.message || 'Workflow refusé'} — ${nodeErrorsText(j.node_errors, g)}`, e.status);
        } catch (inner) {
          if (inner instanceof ProviderError) throw inner;
        }
      }
      throw e;
    }
    ws.promptId = id;

    // Suivi : websocket + interrogation de /history (la vidéo peut être longue : jusqu'à ~30 min)
    try {
      for (let i = 0; i < 1800; i++) {
        if (signal.aborted) throw new ProviderError('aborted', 'Annulé');
        await ws.wait(1000);
        if (ws.error) throw new ProviderError('server', `Erreur ComfyUI pendant le rendu : ${ws.error}`);
        const h = await requestJson(joinUrl(p.baseUrl, `/history/${id}`), { headers: p.extraHeaders, signal, label: 'ComfyUI history' });
        const entry = h[id];
        if (!entry) continue;
        const outputs = entry.outputs || {};
        // On prend la vidéo du nœud SaveVideo en PRIORITÉ ; sinon un autre nœud de sortie.
        // On exclut les fichiers « type: input » : en édition vidéo, le nœud « Load Video » publie
        // un aperçu de la vidéo SOURCE, qu'il ne faut surtout pas confondre avec le résultat.
        const orderedNodes: any[] = saveId && outputs[saveId] ? [outputs[saveId], ...Object.entries<any>(outputs).filter(([nid]) => nid !== saveId).map(([, n]) => n)] : Object.values<any>(outputs);
        let file: any = null;
        for (const node of orderedNodes) {
          const files = [...(node.videos || []), ...(node.gifs || []), ...(node.images || [])];
          const cand = files.find((f: any) => f?.filename && f.type !== 'input' && (VIDEO_EXT.test(f.filename) || /^video\//.test(f.format || f.mime_type || '')));
          if (cand) {
            file = cand;
            break;
          }
        }
        if (file) {
          const q = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder || '', type: file.type || 'output' });
          const res = await request(joinUrl(p.baseUrl, `/view?${q}`), { headers: p.extraHeaders, signal, label: 'ComfyUI view' });
          const raw = await res.blob();
          const ext = (file.filename.split('.').pop() || '').toLowerCase();
          const type = raw.type && raw.type !== 'application/octet-stream' ? raw.type : MIME_OF[ext] || 'video/mp4';
          return { blob: raw.type === type ? raw : new Blob([raw], { type }) };
        }
        if (entry.status?.status_str === 'error') {
          const err = (entry.status.messages || []).find((m: any) => m[0] === 'execution_error')?.[1];
          throw new ProviderError('server', `Erreur ComfyUI pendant le rendu${err ? ` : ${err.exception_message || err.exception_type} (nœud ${err.node_type || err.node_id})` : ''}`);
        }
        if (entry.status?.completed) throw new ProviderError('server', "Le workflow s'est terminé sans produire de vidéo : vérifiez qu'il contient un nœud SaveVideo.");
      }
      throw new ProviderError('network', 'Délai dépassé (ComfyUI)');
    } finally {
      ws.close();
    }
  },
};
