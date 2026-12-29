/**
 * Stable Diffusion local :
 * - Automatic1111 / Forge : API /sdapi/v1/* (lancer avec --api --cors-allow-origins=*)
 * - ComfyUI : /prompt + /history + /view (lancer avec --enable-cors-header)
 */
import { joinUrl, request, requestJson } from '../http';
import { ProviderError, type ImageAdapter, type ImageParams, type ProviderConfig, type RefImage } from '../types';
import { applyWorkflow, isImageCheckpoint, resolveImageMaps } from './comfyWorkflow';
import { dataUrlToBlob, extOf, fileName, splitDataUrl } from '../http';

const imgCaps = { text: false, vision: false, image: true, audio: false, tools: false, json: false };
const free = { input: 0, output: 0 };

export const a1111Adapter: ImageAdapter = {
  type: 'a1111',
  async listModels(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/sdapi/v1/sd-models'), { headers: p.extraHeaders, label: 'A1111 models' });
    return (j || []).map((m: any) => ({ id: m.title, name: m.model_name || m.title, providerId: p.id, capabilities: imgCaps, pricing: free, free: true }));
  },
  async listSamplers(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/sdapi/v1/samplers'), { headers: p.extraHeaders, label: 'A1111 samplers' });
    return (j || []).map((s: any) => s.name);
  },
  async test(p) {
    const models = await this.listModels(p);
    return `WebUI joignable — ${models.length} checkpoint(s)`;
  },
  async generate(p, s, signal) {
    const body: any = {
      prompt: s.prompt,
      negative_prompt: s.negativePrompt,
      width: s.width,
      height: s.height,
      batch_size: s.count,
      steps: s.steps,
      cfg_scale: s.cfg,
      seed: s.seed ?? -1,
      sampler_name: s.sampler || undefined,
    };
    if (s.model) body.override_settings = { sd_model_checkpoint: s.model };
    // Image de référence → img2img (avec masque d'inpainting éventuel)
    const refs = s.refImages || [];
    if (refs.length) {
      body.init_images = refs.map((r) => splitDataUrl(r.dataUrl).data);
      body.denoising_strength = 0.6;
      if (s.mask) body.mask = splitDataUrl(s.mask.dataUrl).data;
    }
    const endpoint = refs.length ? '/sdapi/v1/img2img' : '/sdapi/v1/txt2img';
    const j = await requestJson(joinUrl(p.baseUrl, endpoint), { body, headers: p.extraHeaders, signal, label: refs.length ? 'A1111 img2img' : 'A1111 txt2img', timeoutMs: 600000 });
    return (j.images || []).map((b: string) => `data:image/png;base64,${b}`);
  },
};

/** Flux de travail ComfyUI minimal "texte → image" construit à partir des réglages. */
function comfyWorkflow(s: ImageParams) {
  const samplerMap: Record<string, string> = { 'Euler a': 'euler_ancestral', Euler: 'euler', 'DPM++ 2M': 'dpmpp_2m', 'DPM++ 2M Karras': 'dpmpp_2m', DDIM: 'ddim' };
  return {
    '3': {
      class_type: 'KSampler',
      inputs: {
        seed: s.seed ?? Math.floor(Math.random() * 1e15),
        steps: s.steps,
        cfg: s.cfg,
        sampler_name: samplerMap[s.sampler] || s.sampler || 'euler',
        scheduler: /karras/i.test(s.sampler) ? 'karras' : 'normal',
        denoise: 1,
        model: ['4', 0],
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
      },
    },
    '4': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: s.model } },
    '5': { class_type: 'EmptyLatentImage', inputs: { width: s.width, height: s.height, batch_size: s.count } },
    '6': { class_type: 'CLIPTextEncode', inputs: { text: s.prompt, clip: ['4', 1] } },
    '7': { class_type: 'CLIPTextEncode', inputs: { text: s.negativePrompt || '', clip: ['4', 1] } },
    '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
    '9': { class_type: 'SaveImage', inputs: { filename_prefix: 'dacs', images: ['8', 0] } },
  };
}

async function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.readAsDataURL(b);
  });
}

export const comfyAdapter: ImageAdapter = {
  type: 'comfyui',
  /**
   * Seuls les checkpoints d'image sont listés (dossier models/checkpoints), filtrés strictement :
   * pas de VAE, CLIP, LoRA, upscalers, modèles audio/musique ni fichiers partiels.
   * Ils ne servent qu'au workflow intégré ; les workflows importés gardent leur propre modèle.
   */
  async listModels(p: ProviderConfig) {
    let names: string[] = [];
    try {
      // Versions récentes : liste du dossier models/checkpoints
      const j = await requestJson(joinUrl(p.baseUrl, '/models/checkpoints'), { headers: p.extraHeaders, label: 'ComfyUI checkpoints' });
      if (Array.isArray(j)) names = j.map((x: any) => (typeof x === 'string' ? x : x?.name)).filter(Boolean);
    } catch {
      /* ancienne version : repli ci-dessous */
    }
    if (!names.length) {
      const j = await requestJson(joinUrl(p.baseUrl, '/object_info/CheckpointLoaderSimple'), { headers: p.extraHeaders, label: 'ComfyUI checkpoints' });
      names = j?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] || [];
    }
    return names.filter(isImageCheckpoint).map((n) => ({ id: n, name: n, providerId: p.id, capabilities: imgCaps, pricing: free, free: true }));
  },
  async listSamplers(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/object_info/KSampler'), { headers: p.extraHeaders, label: 'ComfyUI samplers' });
    return j?.KSampler?.input?.required?.sampler_name?.[0] || [];
  },
  async test(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/system_stats'), { headers: p.extraHeaders, label: 'ComfyUI stats' });
    return `ComfyUI ${j.system?.comfyui_version || ''} joignable`;
  },
  async generate(p, s, signal) {
    // Workflow importé (format API) si choisi, sinon workflow intégré texte → image avec un checkpoint
    let graph: any;
    const refs = s.refImages || [];
    if (s.workflow) {
      graph = applyWorkflow(s.workflow, s);
      // Images de référence : téléversées dans ComfyUI puis placées dans les nœuds « Load Image » mappés
      if (refs.length) {
        const maps = resolveImageMaps(s.workflow).filter((m) => m.slot >= 0 && refs[m.slot]);
        if (!maps.length) throw new ProviderError('badrequest', `Le workflow « ${s.workflow.name} » n'a pas de nœud « Load Image » relié à vos images de référence : mappez-les dans Réglages → Fournisseurs → ComfyUI → Workflows, ou retirez les références.`);
        for (const m of maps) graph[m.nodeId].inputs[m.field] = await uploadToComfy(p, refs[m.slot], signal);
      }
    } else {
      if (!s.model || !isImageCheckpoint(s.model)) throw new ProviderError('badrequest', "Choisissez un checkpoint d'image ComfyUI, ou importez un workflow (Réglages → Fournisseurs → ComfyUI → Workflows).");
      graph = comfyWorkflow(s);
      // Workflow intégré + référence : image → image (la référence remplace l'image latente vide)
      if (refs.length) {
        graph['10'] = { class_type: 'LoadImage', inputs: { image: await uploadToComfy(p, refs[0], signal) } };
        graph['11'] = { class_type: 'VAEEncode', inputs: { pixels: ['10', 0], vae: ['4', 2] } };
        graph['3'].inputs.latent_image = ['11', 0];
        graph['3'].inputs.denoise = 0.65;
        delete graph['5'];
      }
    }
    const clientId = Math.random().toString(36).slice(2);
    const ws = watchComfy(p, clientId);
    let id: string;
    try {
      const r = await requestJson(joinUrl(p.baseUrl, '/prompt'), { body: { prompt: graph, client_id: clientId }, headers: p.extraHeaders, signal, label: 'ComfyUI prompt' });
      id = r.prompt_id;
      if (r.node_errors && Object.keys(r.node_errors).length) throw new ProviderError('badrequest', nodeErrorsText(r.node_errors, graph));
    } catch (e: any) {
      ws.close();
      // ComfyUI renvoie 400 + node_errors quand le workflow est invalide : on affiche le détail par nœud
      if (e?.detail) {
        try {
          const j = JSON.parse(e.detail);
          if (j.node_errors && Object.keys(j.node_errors).length) throw new ProviderError('badrequest', `${j.error?.message || 'Workflow refusé'} — ${nodeErrorsText(j.node_errors, graph)}`, e.status);
        } catch (inner) {
          if (inner instanceof ProviderError) throw inner;
        }
      }
      throw e;
    }
    ws.promptId = id;
    try {
    // Suivi : websocket /ws (réveil immédiat à la fin ou en cas d'erreur) + interrogation de /history/{id}
    for (let i = 0; i < 1800; i++) {
      if (signal.aborted) throw new ProviderError('aborted', 'Annulé');
      await ws.wait(1000);
      if (ws.error) throw new ProviderError('server', `Erreur ComfyUI pendant le rendu : ${ws.error}`);
      const h = await requestJson(joinUrl(p.baseUrl, `/history/${id}`), { headers: p.extraHeaders, signal, label: 'ComfyUI history' });
      const entry = h[id];
      if (!entry) continue;
      const out: string[] = [];
      for (const node of Object.values<any>(entry.outputs || {})) {
        for (const img of node.images || []) {
          const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder || '', type: img.type || 'output' });
          const res = await request(joinUrl(p.baseUrl, `/view?${q}`), { headers: p.extraHeaders, signal, label: 'ComfyUI view' });
          out.push(await blobToDataUrl(await res.blob()));
        }
      }
      if (out.length) return out;
      if (entry.status?.status_str === 'error') {
        // On remonte le vrai message de ComfyUI (ex. taille non supportée, checkpoint introuvable)
        const err = (entry.status.messages || []).find((m: any) => m[0] === 'execution_error')?.[1];
        throw new ProviderError('server', `Erreur ComfyUI pendant le rendu${err ? ` : ${err.exception_message || err.exception_type} (nœud ${err.node_type || err.node_id})` : ''}`);
      }
      if (entry.status?.completed) throw new ProviderError('server', "Le workflow s'est terminé sans produire d'image : ajoutez-y un nœud « Save Image » ou « Preview Image ».");
    }
    throw new ProviderError('network', 'Délai dépassé (ComfyUI)');
    } finally {
      ws.close();
    }
  },
};

/**
 * Téléverse une image de référence dans le dossier « input » de ComfyUI (POST /upload/image)
 * et renvoie le nom à mettre dans le champ « image » du nœud LoadImage.
 */
export async function uploadToComfy(p: ProviderConfig, ref: RefImage, signal: AbortSignal): Promise<string> {
  return uploadBlobToComfy(p, dataUrlToBlob(ref.dataUrl), fileName(`dacs_${ref.id}`, extOf(ref.dataUrl)), signal, "l'image de référence");
}

/**
 * Envoie un fichier binaire quelconque (image, vidéo, audio) dans le dossier « input » de ComfyUI
 * via /upload/image (endpoint générique) et renvoie son nom (éventuellement « sous-dossier/nom »),
 * à placer dans le champ fichier d'un nœud « Load Image / Load Video / Load Audio ».
 */
export async function uploadBlobToComfy(p: ProviderConfig, blob: Blob, name: string, signal: AbortSignal, label = 'le fichier'): Promise<string> {
  const form = new FormData();
  form.append('image', blob, name);
  form.append('type', 'input');
  form.append('overwrite', 'true');
  const r = await requestJson(joinUrl(p.baseUrl, '/upload/image'), { body: form, headers: p.extraHeaders, signal, label: 'ComfyUI upload' });
  if (!r?.name) throw new ProviderError('server', `ComfyUI n'a pas accepté ${label}.`);
  return r.subfolder ? `${r.subfolder}/${r.name}` : r.name;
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

/**
 * Écoute le websocket /ws de ComfyUI pour être prévenu dès la fin du rendu (« executing » avec
 * node = null) ou d'une erreur. Si le websocket est indisponible, l'attente retombe sur un délai fixe.
 */
export function watchComfy(p: ProviderConfig, clientId: string) {
  const state = {
    promptId: '',
    error: '',
    done: false,
    wake: null as null | (() => void),
    sock: null as WebSocket | null,
    wait(ms: number) {
      if (state.done || state.error) return Promise.resolve();
      return new Promise<void>((res) => {
        const t = setTimeout(() => ((state.wake = null), res()), ms);
        state.wake = () => (clearTimeout(t), (state.wake = null), res());
      });
    },
    close() {
      try {
        state.sock?.close();
      } catch {
        /* déjà fermé */
      }
    },
  };
  try {
    const url = p.baseUrl.replace(/^http/, 'ws').replace(/\/+$/, '') + `/ws?clientId=${encodeURIComponent(clientId)}`;
    const sock = new WebSocket(url);
    state.sock = sock;
    sock.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return; // aperçus binaires ignorés
      try {
        const m = JSON.parse(ev.data);
        const d = m.data || {};
        if (state.promptId && d.prompt_id && d.prompt_id !== state.promptId) return;
        if (m.type === 'executing' && d.node === null) state.done = true;
        if (m.type === 'execution_success') state.done = true;
        if (m.type === 'execution_error') state.error = `${d.exception_message || d.exception_type || 'erreur'}${d.node_type ? ` (nœud ${d.node_type})` : ''}`;
        if (state.done || state.error) state.wake?.();
      } catch {
        /* message non JSON */
      }
    };
    sock.onerror = () => {
      /* pas de websocket : l'interrogation de /history suffit */
    };
  } catch {
    /* WebSocket indisponible */
  }
  return state;
}
