/**
 * Google Gemini Image (« Nano Banana », « Nano Banana Pro ») : génération et édition d'images
 * par l'API Gemini (generateContent), avec plusieurs images de référence, rapport largeur/hauteur
 * libre et résolution 1K / 2K / 4K. Même clé AI Studio que Gemini (chat) et Imagen ; les modèles
 * image demandent une facturation activée côté Google.
 */
import { joinUrl, requestJson } from '../http';
import { ProviderError, type ImageAdapter, type ModelInfo, type ProviderConfig } from '../types';

const imgCaps = { text: false, vision: true, image: true, audio: false, tools: false, json: false };

/** Même libellé que la convention « Réf. N = Catégorie : Nom » utilisée dans les prompts (Storyboard notamment). */
const CATEGORY_LABEL: Record<string, string> = { personnage: 'Personnage', lieu: 'Lieu', objet: 'Objet' };

/** Rapports acceptés par les modèles Gemini Image. */
const RATIOS: [string, number][] = [
  ['1:1', 1],
  ['2:3', 2 / 3],
  ['3:2', 3 / 2],
  ['3:4', 3 / 4],
  ['4:3', 4 / 3],
  ['4:5', 4 / 5],
  ['5:4', 5 / 4],
  ['9:16', 9 / 16],
  ['16:9', 16 / 9],
  ['21:9', 21 / 9],
];

/** Rapport accepté le plus proche de la taille choisie dans le panneau Image. */
export function nearestRatio(w: number, h: number): string {
  const target = w / h;
  return RATIOS.reduce((best, cur) => (Math.abs(Math.log(cur[1] / target)) < Math.abs(Math.log(best[1] / target)) ? cur : best))[0];
}

/** Palier de résolution selon le plus grand côté demandé (1024 → 1K, 2048 → 2K, 3840 → 4K). */
export function imageTier(w: number, h: number): '1K' | '2K' | '4K' {
  const m = Math.max(w, h);
  return m <= 1536 ? '1K' : m <= 2560 ? '2K' : '4K';
}

/** Le Nano Banana d'origine (2.5 Flash Image) n'a pas de choix de résolution et accepte 3 références. */
const isFlash25 = (model: string) => /2\.5-flash-image/.test(model);
const maxRefs = (model: string) => (isFlash25(model) ? 3 : 14);

const DEFAULT_MODELS = ['gemini-3-pro-image-preview', 'gemini-3-pro-image', 'gemini-2.5-flash-image'];

const headersOf = (p: ProviderConfig) => ({ 'x-goog-api-key': p.apiKey, ...p.extraHeaders });

function splitDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const m = /^data:([^;,]+);base64,([\s\S]*)$/.exec(dataUrl);
  if (!m) throw new ProviderError('badrequest', "Une image de référence est illisible (format attendu : image encodée en base64).");
  return { mimeType: m[1], data: m[2] };
}

/** Images renvoyées (les « images de réflexion » intermédiaires de Gemini 3 sont ignorées). */
function extractImages(j: any): string[] {
  const out: string[] = [];
  for (const c of j?.candidates || []) {
    for (const part of c?.content?.parts || []) {
      const d = part.inlineData || part.inline_data;
      if (d?.data && !part.thought) out.push(`data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}`);
    }
  }
  return out;
}

/** Message lisible quand l'API répond sans image. */
function explainEmpty(j: any): string {
  const block = j?.promptFeedback?.blockReason;
  if (block) return `Gemini a bloqué la demande (${block}). Reformulez le prompt.`;
  const c = j?.candidates?.[0];
  const text = (c?.content?.parts || [])
    .map((x: any) => x.text)
    .filter(Boolean)
    .join(' ')
    .trim();
  const finish = c?.finishReason;
  return `Aucune image renvoyée${finish ? ` (${finish})` : ''}${text ? ` — réponse du modèle : « ${text.slice(0, 300)} »` : ''}. Le modèle a peut-être refusé la demande : reformulez-la.`;
}

export const geminiImageAdapter: ImageAdapter = {
  type: 'gemini-image',
  async listModels(p) {
    let found: ModelInfo[] = [];
    try {
      const j = await requestJson(joinUrl(p.baseUrl, '/models?pageSize=200'), { headers: headersOf(p), label: 'Gemini models' });
      found = (j.models || [])
        .filter((m: any) => /image/i.test(m.name) && !/imagen/i.test(m.name) && (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m: any) => {
          const id = String(m.name).replace('models/', '');
          return { id, name: m.displayName ? `${m.displayName} (${id})` : id, providerId: p.id, capabilities: imgCaps } as ModelInfo;
        });
    } catch {
      /* liste par défaut */
    }
    if (!found.length) found = DEFAULT_MODELS.map((id) => ({ id, name: id, providerId: p.id, capabilities: imgCaps }));
    // Les modèles « pro » d'abord : ce sont ceux qui acceptent 14 références et la 4K
    return found.sort((a, b) => Number(/pro/i.test(b.id)) - Number(/pro/i.test(a.id)));
  },
  async test(p) {
    if (!p.apiKey) throw new ProviderError('auth', 'Clé API manquante');
    const j = await requestJson(joinUrl(p.baseUrl, '/models?pageSize=200'), { headers: headersOf(p), label: 'Gemini models' });
    const n = (j.models || []).filter((m: any) => /image/i.test(m.name) && !/imagen/i.test(m.name)).length;
    return n ? `Clé valide (${n} modèle${n > 1 ? 's' : ''} image disponible${n > 1 ? 's' : ''})` : "Clé valide, mais aucun modèle image n'est listé : vérifiez que la facturation est activée sur votre projet Google.";
  },
  async generate(p, s, signal) {
    const model = s.model || DEFAULT_MODELS[0];
    if (s.mask) throw new ProviderError('badrequest', "Gemini Image ne gère pas de masque : retirez-le et décrivez la zone à modifier dans le prompt.");
    const refs = s.refImages || [];
    if (refs.length > maxRefs(model)) throw new ProviderError('badrequest', `Ce modèle accepte au plus ${maxRefs(model)} images de référence (${refs.length} jointes).`);

    // Pas de prompt négatif natif : il est ajouté au prompt comme consigne
    const prompt = s.negativePrompt ? `${s.prompt}\n\nAvoid: ${s.negativePrompt}` : s.prompt;
    // Texte d'abord, puis chaque référence précédée de sa propre étiquette (« Réf. N : Catégorie : Nom »)
    // juste avant son image, plutôt qu'un empilement brut d'images après un seul bloc de texte : Nano
    // Banana Pro ancre nettement moins bien les références numérotées par simple comptage positionnel
    // dès qu'il y en a plusieurs (rapporté par Google et par des utilisateurs dès 3-4 images) ; répéter
    // ici la numérotation déjà vue à l'écran (badges « Réf. N ») réduit ce risque de confusion.
    const parts: any[] = [{ text: prompt }];
    refs.forEach((r, i) => {
      const label = r.category ? `${CATEGORY_LABEL[r.category] || r.category} : ${r.name}` : r.name;
      parts.push({ text: `Réf. ${i + 1} : ${label}` });
      parts.push({ inlineData: splitDataUrl(r.dataUrl) });
    });
    const imageConfig: any = { aspectRatio: nearestRatio(s.width, s.height) };
    if (!isFlash25(model)) imageConfig.imageSize = imageTier(s.width, s.height);

    const out: string[] = [];
    for (let n = 0; n < s.count; n++) {
      if (signal.aborted) throw new ProviderError('aborted', 'Annulé');
      const generationConfig: any = { responseModalities: ['IMAGE'], imageConfig };
      if (s.seed !== null) generationConfig.seed = s.seed + n;
      try {
        const j = await requestJson(joinUrl(p.baseUrl, `/models/${model}:generateContent`), {
          body: { contents: [{ role: 'user', parts }], generationConfig },
          headers: headersOf(p),
          signal,
          label: 'Gemini Image',
          timeoutMs: 300000,
        });
        const imgs = extractImages(j);
        if (!imgs.length) throw new ProviderError('server', explainEmpty(j));
        out.push(...imgs);
      } catch (e) {
        // Un échec après des images réussies : on garde celles déjà reçues
        if (out.length && !signal.aborted) break;
        throw e;
      }
    }
    return out;
  },
};
