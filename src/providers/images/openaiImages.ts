/**
 * Adaptateur OpenAI Images : gpt-image-1, dall-e-3, dall-e-2.
 * Sans référence : /images/generations. Avec image(s) de référence et/ou masque : /images/edits.
 */
import { dataUrlToBlob, extOf, fileName, joinUrl, requestJson } from '../http';
import { fidelitySupport, isFidelityRejection, learnFidelitySupport } from './openaiCaps';
import { ProviderError, type ImageAdapter, type ProviderConfig } from '../types';

const headersOf = (p: ProviderConfig) => ({ Authorization: `Bearer ${p.apiKey}`, ...p.extraHeaders });
const imgCaps = { text: false, vision: false, image: true, audio: false, tools: false, json: false };

export const openaiImagesAdapter: ImageAdapter = {
  type: 'openai-images',
  async listModels(p) {
    let ids = ['gpt-image-1', 'dall-e-3', 'dall-e-2'];
    try {
      const j = await requestJson(joinUrl(p.baseUrl, '/models'), { headers: headersOf(p), label: 'OpenAI models' });
      const found = (j.data || []).map((m: any) => m.id).filter((id: string) => /gpt-image|dall-e/.test(id));
      if (found.length) ids = found;
    } catch {
      /* liste par défaut */
    }
    return ids.map((id) => ({ id, name: id, providerId: p.id, capabilities: imgCaps }));
  },
  async test(p) {
    const j = await requestJson(joinUrl(p.baseUrl, '/models'), { headers: headersOf(p), label: 'OpenAI models' });
    return `Clé valide — ${(j.data || []).length} modèles accessibles`;
  },
  async generate(p, params, signal) {
    const model = params.model || 'gpt-image-1';
    // Taille : « auto » est transmis tel quel (GPT-Image), un préréglage « LxH » aussi ; « custom » = largeur × hauteur saisies
    const size = params.size === 'auto' && !model.startsWith('dall-e') ? 'auto' : `${params.width}x${params.height}`;
    const body: any = { model, prompt: params.prompt + (params.negativePrompt ? `\n\nÀ éviter : ${params.negativePrompt}` : ''), n: params.count, size };
    if (model.startsWith('dall-e')) body.response_format = 'b64_json';
    if (model === 'dall-e-3') {
      body.n = 1; // DALL·E 3 ne génère qu'une image par requête
      if (params.quality) body.quality = ['high', 'xhigh', 'max'].includes(params.quality) ? 'hd' : 'standard';
      if (params.style) body.style = params.style;
    } else if (!model.startsWith('dall-e')) {
      // Paramètres propres à GPT-Image, transmis tels quels : si l'API refuse une valeur, son message d'erreur est affiché
      if (params.quality) body.quality = params.quality;
      if (params.background) body.background = params.background;
    }
    // Images de référence (et masque éventuel) → endpoint d'édition /images/edits
    const refs = params.refImages || [];
    if (refs.length || params.mask) {
      if (model === 'dall-e-3') throw new ProviderError('badrequest', "DALL·E 3 n'accepte pas d'image de référence : choisissez gpt-image-1 (ou dall-e-2 pour une seule image carrée).");
      if (!refs.length) throw new ProviderError('badrequest', 'Un masque nécessite au moins une image de référence (celle à retoucher).');
      /** Formulaire d'édition ; les images de référence sont TOUJOURS jointes, input_fidelity seulement si demandé. */
      const makeForm = (withFidelity: boolean) => {
        const form = new FormData();
        form.append('model', model);
        form.append('prompt', body.prompt);
        form.append('n', String(body.n));
        form.append('size', size);
        if (model === 'dall-e-2') {
          // DALL·E 2 : une seule image (PNG carré), masque optionnel
          form.append('image', dataUrlToBlob(refs[0].dataUrl), fileName(refs[0].name, extOf(refs[0].dataUrl)));
          form.append('response_format', 'b64_json');
        } else {
          // GPT-Image : plusieurs images de référence possibles (image[]) — le modèle les exploite nativement
          for (const r of refs) form.append('image[]', dataUrlToBlob(r.dataUrl), fileName(r.name, extOf(r.dataUrl)));
          if (params.quality) form.append('quality', params.quality);
          if (params.background) form.append('background', params.background);
          if (withFidelity && params.inputFidelity) form.append('input_fidelity', params.inputFidelity);
        }
        // Masque : zones transparentes = à régénérer (même taille que la première image)
        if (params.mask) form.append('mask', dataUrlToBlob(params.mask.dataUrl), fileName(params.mask.name, 'png'));
        return form;
      };
      const send = (withFidelity: boolean) =>
        requestJson(joinUrl(p.baseUrl, '/images/edits'), { body: makeForm(withFidelity), headers: headersOf(p), signal, label: `OpenAI images (édition${withFidelity ? ', input_fidelity' : ''})`, timeoutMs: 300000 });

      // input_fidelity n'est envoyé qu'aux modèles qui le prennent en charge (ou que l'utilisateur veut essayer)
      const wantFidelity = model !== 'dall-e-2' && fidelitySupport(model) === 'yes';
      let notice = '';
      let je: any;
      try {
        je = await send(wantFidelity);
        if (wantFidelity) learnFidelitySupport(model.toLowerCase(), true);
      } catch (e) {
        // Secours : le modèle refuse input_fidelity → même requête (avec les références) sans ce paramètre
        if (!wantFidelity || !isFidelityRejection(e)) throw e;
        learnFidelitySupport(model.toLowerCase(), false);
        je = await send(false);
        notice = `${model} n'accepte pas input_fidelity : l'image a été générée avec vos références, mais sans réglage de fidélité.`;
      }
      if (!(je.data || []).length) throw new ProviderError('server', "L'API n'a renvoyé aucune image (prompt refusé par la modération ?)");
      const out: string[] & { notice?: string } = (je.data || []).map((d: any) => (d.b64_json ? `data:image/png;base64,${d.b64_json}` : d.url));
      if (notice) out.notice = notice;
      return out;
    }

    const j = await requestJson(joinUrl(p.baseUrl, '/images/generations'), { body, headers: headersOf(p), signal, label: 'OpenAI images', timeoutMs: 300000 });
    if (!(j.data || []).length) throw new ProviderError('server', "L'API n'a renvoyé aucune image (prompt refusé par la modération ?)");
    return (j.data || []).map((d: any) => (d.b64_json ? `data:image/png;base64,${d.b64_json}` : d.url));
  },
};
