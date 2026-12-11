/**
 * Studio de prompts : un modèle de chat transforme une idée en prompt image optimisé pour le
 * fournisseur / workflow cible, puis l'affine à la demande. Ce module contient les guides de style,
 * la détection du style adapté à la cible et la lecture de la réponse du modèle.
 */
import type { ComfyWorkflow } from '../providers/images/comfyWorkflow';
import type { ProviderConfig } from '../providers/types';

export type PromptStyle = 'natural' | 'flux' | 'qwen' | 'sd-tags' | 'sdxl';

export const STYLE_LABELS: Record<PromptStyle, string> = {
  natural: 'Langage naturel (GPT-Image, DALL·E, Imagen)',
  flux: 'Flux (prose détaillée, sans négatif)',
  qwen: 'Qwen-Image (descriptif, texte entre guillemets)',
  'sd-tags': 'Stable Diffusion 1.5 (mots-clés + pondérations)',
  sdxl: 'SDXL (phrases courtes + mots-clés)',
};

/** Le style supporte-t-il un prompt négatif utile ? */
export const styleHasNegative = (s: PromptStyle) => s === 'sd-tags' || s === 'sdxl' || s === 'qwen';

const GUIDES: Record<PromptStyle, string> = {
  natural:
    "Écris un paragraphe descriptif fluide en anglais (60 à 120 mots) : sujet, action, décor, composition et cadrage, lumière, ambiance, palette, style artistique ou photographique (objectif, focale si photo). Pas de mots-clés séparés par des virgules, pas de pondérations (mot:1.2). Ces modèles n'ont pas de prompt négatif : intègre ce qu'il faut éviter dans la description si nécessaire et laisse negative_prompt vide.",
  flux:
    "Écris une prose détaillée en anglais (50 à 100 mots), du plus important au moins important : sujet principal, détails visuels, décor, cadrage et angle de caméra, éclairage précis, matières, ambiance, style. Flux comprend bien le langage naturel et le texte à afficher entre guillemets. Pas de pondérations. Flux ignore le prompt négatif : laisse negative_prompt vide.",
  qwen:
    "Écris une description claire en anglais (ou en chinois si l'utilisateur le demande), 40 à 90 mots : sujet, composition, décor, lumière, style. Qwen-Image restitue très bien le texte : mets tout texte à afficher entre guillemets doubles. Propose un prompt négatif court (défauts à éviter : flou, déformations, texte illisible…).",
  'sd-tags':
    "Écris une liste de mots-clés en anglais séparés par des virgules, du plus important au moins important : sujet, détails, décor, cadrage, lumière, style, puis des mots de qualité (masterpiece, best quality, highly detailed). Tu peux pondérer les éléments clés avec la syntaxe (mot:1.2) avec modération. Fournis un prompt négatif en mots-clés (lowres, bad anatomy, blurry, watermark, text…).",
  sdxl:
    "Écris en anglais une ou deux phrases descriptives courtes suivies de mots-clés séparés par des virgules (cadrage, lumière, style, qualité). Pondérations (mot:1.1) possibles avec modération. Fournis un prompt négatif concis (blurry, low quality, deformed, watermark, text…).",
};

/** Devine le style de prompt adapté au fournisseur / workflow / modèle cible. */
export function detectStyle(p: ProviderConfig | undefined, model: string, wf?: ComfyWorkflow): PromptStyle {
  if (!p) return 'natural';
  if (p.adapter === 'openai-images' || p.adapter === 'imagen' || p.adapter === 'gemini-image' || p.adapter === 'mock-image') return 'natural';
  if (p.adapter === 'flux-bfl') return 'flux';
  const hint = (wf ? JSON.stringify(wf.graph) : model).toLowerCase();
  if (/qwen/.test(hint)) return 'qwen';
  if (/flux|chroma|hidream/.test(hint)) return 'flux';
  if (/sd3|stable-diffusion-3|aura|lumina|hunyuan/.test(hint)) return 'natural';
  if (/xl|pony|illustrious|juggernaut|sdxl/.test(hint)) return 'sdxl';
  if (p.adapter === 'a1111' || p.adapter === 'comfyui') return 'sd-tags';
  return 'natural';
}

/** Instructions système envoyées au modèle de chat. */
export function studioSystemPrompt(style: PromptStyle, targetLabel: string, extra: string): string {
  return [
    `Tu es un expert en prompts pour la génération d'images. Cible : ${targetLabel}.`,
    `Règles de style : ${GUIDES[style]}`,
    "À chaque message, réponds UNIQUEMENT avec un objet JSON valide, sans texte autour : {\"prompt\": \"…\", \"negative_prompt\": \"…\", \"notes\": \"une phrase en français expliquant tes choix\"}.",
    "Quand l'utilisateur demande une modification (plus cinématographique, cadrage plus large…), reprends le DERNIER prompt et applique seulement la modification demandée, en gardant le reste.",
    extra ? `Consignes supplémentaires de l'utilisateur : ${extra}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export interface StudioResult {
  prompt: string;
  negative: string;
  notes: string;
}

/** Lit la réponse du modèle : JSON attendu, avec replis tolérants (bloc ```json, texte brut). */
export function parseStudioReply(text: string): StudioResult {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const candidates = [clean, clean.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], clean.match(/\{[\s\S]*\}/)?.[0]].filter(Boolean) as string[];
  for (const c of candidates) {
    try {
      const j = JSON.parse(c);
      const prompt = String(j.prompt ?? j.positive ?? j.positive_prompt ?? '').trim();
      if (prompt) return { prompt, negative: String(j.negative_prompt ?? j.negative ?? '').trim(), notes: String(j.notes ?? j.explanation ?? '').trim() };
    } catch {
      /* essai suivant */
    }
  }
  // Repli : « Prompt : … / Negative : … » ou texte brut
  const pm = clean.match(/prompt\s*[:：]\s*([\s\S]*?)(?:\n\s*neg|$)/i);
  const nm = clean.match(/negative(?:\s*prompt)?\s*[:：]\s*([\s\S]*?)$/i);
  return { prompt: (pm?.[1] || clean).trim().replace(/^["']|["']$/g, ''), negative: (nm?.[1] || '').trim(), notes: '' };
}

/** Raccourcis d'affinage proposés sous le prompt. */
export const REFINE_PRESETS = [
  'Plus cinématographique',
  'Cadrage plus large',
  'Gros plan',
  'Plus de détails',
  'Plus simple et épuré',
  'Lumière dorée de fin de journée',
  'Ambiance nocturne',
  'Photo réaliste',
  'Style illustration',
  'Couleurs plus vives',
];
