/**
 * Images cloud : Flux (API Black Forest Labs, interrogation asynchrone) et Google Imagen (API Gemini).
 */
import { joinUrl, request, requestJson } from '../http';
import { ProviderError, type ImageAdapter } from '../types';

const imgCaps = { text: false, vision: false, image: true, audio: false, tools: false, json: false };

async function urlToDataUrl(url: string, signal: AbortSignal): Promise<string> {
  try {
    const res = await request(url, { signal, label: 'Téléchargement image' });
    const b = await res.blob();
    return await new Promise((ok) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.readAsDataURL(b);
    });
  } catch {
    return url; // Si le CORS bloque le téléchargement, on garde l'URL signée (temporaire)
  }
}

/** Rapport largeur/hauteur → "16:9" etc. */
function ratioOf(w: number, h: number, fallback: string) {
  if (fallback && fallback !== 'custom') return fallback;
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
  const d = g(w, h);
  return `${w / d}:${h / d}`;
}

export const fluxAdapter: ImageAdapter = {
  type: 'flux-bfl',
  async listModels(p) {
    return ['flux-pro-1.1', 'flux-pro-1.1-ultra', 'flux-kontext-pro', 'flux-kontext-max', 'flux-dev'].map((id) => ({ id, name: id, providerId: p.id, capabilities: imgCaps }));
  },
  async test(p) {
    if (!p.apiKey) throw new ProviderError('auth', 'Clé API manquante');
    return 'Clé enregistrée (BFL ne propose pas de point de test gratuit : lancez une génération pour vérifier)';
  },
  async generate(p, s, signal) {
    const model = s.model || 'flux-pro-1.1';
    const out: string[] = [];
    for (let n = 0; n < s.count; n++) {
      const body: any = { prompt: s.prompt, output_format: 'png' };
      if (model.includes('ultra') || model.includes('kontext')) body.aspect_ratio = ratioOf(s.width, s.height, s.ratio);
      else Object.assign(body, { width: s.width, height: s.height });
      if (model === 'flux-dev') Object.assign(body, { steps: s.steps, guidance: s.cfg });
      // Image de référence : édition (Kontext) ou « image prompt » (autres modèles Flux)
      const ref = s.refImages?.[0];
      if (ref) {
        const b64 = ref.dataUrl.split(',')[1] || '';
        if (model.includes('kontext')) body.input_image = b64;
        else body.image_prompt = b64;
      }
      if (s.seed !== null) body.seed = s.seed + n;
      const start = await requestJson(joinUrl(p.baseUrl, `/${model}`), { body, headers: { 'x-key': p.apiKey, ...p.extraHeaders }, signal, label: 'Flux' });
      const poll = start.polling_url || joinUrl(p.baseUrl, `/get_result?id=${start.id}`);
      for (let i = 0; i < 300; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        if (signal.aborted) throw new ProviderError('aborted', 'Annulé');
        const r = await requestJson(poll, { headers: { 'x-key': p.apiKey }, signal, label: 'Flux résultat' });
        if (r.status === 'Ready') {
          out.push(await urlToDataUrl(r.result.sample, signal));
          break;
        }
        if (/error|failed|moderated/i.test(r.status)) throw new ProviderError('server', `Flux : ${r.status}`);
      }
    }
    return out;
  },
};

export const imagenAdapter: ImageAdapter = {
  type: 'imagen',
  async listModels(p) {
    let ids = ['imagen-4.0-generate-001', 'imagen-4.0-ultra-generate-001', 'imagen-4.0-fast-generate-001'];
    try {
      const j = await requestJson(joinUrl(p.baseUrl, '/models?pageSize=200'), { headers: { 'x-goog-api-key': p.apiKey }, label: 'Gemini models' });
      const found = (j.models || []).map((m: any) => m.name.replace('models/', '')).filter((n: string) => n.startsWith('imagen'));
      if (found.length) ids = found;
    } catch {
      /* liste par défaut */
    }
    return ids.map((id) => ({ id, name: id, providerId: p.id, capabilities: imgCaps, pricing: { input: 0, output: 40 } }));
  },
  async test(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/models?pageSize=5'), { headers: { 'x-goog-api-key': p.apiKey }, label: 'Gemini models' });
    return `Clé valide (${(j.models || []).length}+ modèles)`;
  },
  async generate(p, s, signal) {
    const model = s.model || 'imagen-4.0-generate-001';
    if (s.refImages?.length) throw new ProviderError('badrequest', "Imagen (API Gemini) n'accepte pas d'image de référence : retirez-les, ou utilisez GPT-Image, Flux Kontext ou un workflow ComfyUI.");
    // Imagen n'accepte que 5 rapports : on prend le plus proche de la taille choisie
    const allowed: [string, number][] = [['1:1', 1], ['4:3', 4 / 3], ['3:4', 3 / 4], ['16:9', 16 / 9], ['9:16', 9 / 16]];
    const target = s.width / s.height;
    const aspectRatio = allowed.reduce((best, cur) => (Math.abs(Math.log(cur[1] / target)) < Math.abs(Math.log(best[1] / target)) ? cur : best))[0];
    const parameters: any = { sampleCount: Math.min(4, s.count), aspectRatio };
    if (s.negativePrompt) parameters.negativePrompt = s.negativePrompt;
    if (s.seed !== null) {
      parameters.seed = s.seed;
      parameters.addWatermark = false;
    }
    const j = await requestJson(joinUrl(p.baseUrl, `/models/${model}:predict`), {
      body: { instances: [{ prompt: s.prompt }], parameters },
      headers: { 'x-goog-api-key': p.apiKey, ...p.extraHeaders },
      signal,
      label: 'Imagen',
      timeoutMs: 300000,
    });
    const preds = j.predictions || [];
    if (!preds.length) throw new ProviderError('server', 'Aucune image renvoyée (prompt filtré ?)');
    return preds.map((x: any) => `data:${x.mimeType || 'image/png'};base64,${x.bytesBase64Encoded}`);
  },
};
