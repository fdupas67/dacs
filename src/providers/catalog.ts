/**
 * Catalogue intégré : métadonnées connues (contexte, capacités, prix indicatifs en $/million de tokens)
 * utilisées quand l'API du fournisseur ne les renvoie pas. Les prix sont des ESTIMATIONS
 * modifiables dans Réglages > Fournisseurs > (modèle) ; vérifiez les tarifs officiels.
 */
import type { Capabilities, ModelInfo } from './types';

export const baseCaps = (over: Partial<Capabilities> = {}): Capabilities => ({
  text: true,
  vision: false,
  image: false,
  audio: false,
  tools: false,
  json: false,
  thinking: false,
  ...over,
});

interface CatalogEntry {
  match: RegExp;
  ctx?: number;
  caps?: Partial<Capabilities>;
  price?: [number, number];
}

// L'ordre compte : la première règle qui correspond l'emporte.
const ENTRIES: CatalogEntry[] = [
  // OpenAI
  { match: /gpt-5.*mini/i, ctx: 400000, caps: { vision: true, tools: true, json: true, thinking: true }, price: [0.25, 2] },
  { match: /gpt-5.*nano/i, ctx: 400000, caps: { vision: true, tools: true, json: true }, price: [0.05, 0.4] },
  { match: /gpt-5/i, ctx: 400000, caps: { vision: true, tools: true, json: true, thinking: true }, price: [1.25, 10] },
  { match: /gpt-4\.1-mini/i, ctx: 1047576, caps: { vision: true, tools: true, json: true }, price: [0.4, 1.6] },
  { match: /gpt-4\.1-nano/i, ctx: 1047576, caps: { vision: true, tools: true, json: true }, price: [0.1, 0.4] },
  { match: /gpt-4\.1/i, ctx: 1047576, caps: { vision: true, tools: true, json: true }, price: [2, 8] },
  { match: /gpt-4o-mini/i, ctx: 128000, caps: { vision: true, tools: true, json: true }, price: [0.15, 0.6] },
  { match: /gpt-4o/i, ctx: 128000, caps: { vision: true, tools: true, json: true, audio: true }, price: [2.5, 10] },
  { match: /\bo[134](-mini)?/i, ctx: 200000, caps: { vision: true, tools: true, json: true, thinking: true }, price: [1.1, 4.4] },
  { match: /gpt-image|dall-e/i, caps: { text: false, image: true }, price: [5, 40] },
  { match: /gpt-3\.5/i, ctx: 16385, caps: { tools: true, json: true }, price: [0.5, 1.5] },
  // Anthropic
  { match: /claude.*opus/i, ctx: 200000, caps: { vision: true, tools: true, thinking: true }, price: [15, 75] },
  { match: /claude.*sonnet/i, ctx: 200000, caps: { vision: true, tools: true, thinking: true }, price: [3, 15] },
  { match: /claude.*haiku/i, ctx: 200000, caps: { vision: true, tools: true }, price: [1, 5] },
  { match: /claude/i, ctx: 200000, caps: { vision: true, tools: true }, price: [3, 15] },
  // Google
  { match: /gemini.*flash.*image|imagen/i, caps: { image: true, vision: true }, price: [0.3, 30] },
  { match: /gemini.*pro/i, ctx: 1048576, caps: { vision: true, tools: true, json: true, audio: true, thinking: true }, price: [1.25, 10] },
  { match: /gemini.*flash-lite/i, ctx: 1048576, caps: { vision: true, tools: true, json: true, audio: true }, price: [0.1, 0.4] },
  { match: /gemini.*flash/i, ctx: 1048576, caps: { vision: true, tools: true, json: true, audio: true, thinking: true }, price: [0.3, 2.5] },
  { match: /gemma/i, ctx: 128000, caps: { vision: true }, price: [0, 0] },
  // Mistral
  { match: /mistral-large/i, ctx: 128000, caps: { tools: true, json: true }, price: [2, 6] },
  { match: /mistral-medium/i, ctx: 128000, caps: { vision: true, tools: true, json: true }, price: [0.4, 2] },
  { match: /mistral-small/i, ctx: 128000, caps: { vision: true, tools: true, json: true }, price: [0.1, 0.3] },
  { match: /pixtral/i, ctx: 128000, caps: { vision: true, tools: true, json: true }, price: [0.15, 0.15] },
  { match: /codestral/i, ctx: 256000, caps: { tools: true, json: true }, price: [0.3, 0.9] },
  { match: /ministral/i, ctx: 128000, caps: { tools: true, json: true }, price: [0.1, 0.1] },
  { match: /magistral/i, ctx: 40000, caps: { tools: true, json: true, thinking: true }, price: [2, 5] },
  // xAI
  { match: /grok.*mini/i, ctx: 131072, caps: { tools: true, json: true, thinking: true }, price: [0.3, 0.5] },
  { match: /grok.*image/i, caps: { image: true }, price: [0, 0] },
  { match: /grok.*vision/i, ctx: 32768, caps: { vision: true, tools: true }, price: [2, 10] },
  { match: /grok/i, ctx: 256000, caps: { vision: true, tools: true, json: true }, price: [3, 15] },
  // DeepSeek
  { match: /deepseek-reasoner|deepseek-r1/i, ctx: 128000, caps: { thinking: true, json: true }, price: [0.55, 2.19] },
  { match: /deepseek/i, ctx: 128000, caps: { tools: true, json: true }, price: [0.27, 1.1] },
  // Modèles ouverts (Groq, OpenRouter, Ollama…)
  { match: /llama-?3\.2.*vision|llava|llama-4|qwen.*vl|minicpm-v|moondream|bakllava/i, ctx: 128000, caps: { vision: true, tools: true } },
  { match: /qwen/i, ctx: 128000, caps: { tools: true, json: true } },
  { match: /llama/i, ctx: 128000, caps: { tools: true, json: true } },
  { match: /phi/i, ctx: 128000, caps: {} },
  { match: /whisper/i, caps: { text: false, audio: true } },
  { match: /flux|stable-diffusion|sdxl/i, caps: { text: false, image: true } },
];

/** Complète un ModelInfo partiel avec le catalogue (sans écraser ce que l'API a fourni). */
export function enrichModel(m: Omit<Partial<ModelInfo>, 'capabilities'> & { id: string; providerId: string; capabilities?: Partial<Capabilities> }, opts: { local?: boolean } = {}): ModelInfo {
  const entry = ENTRIES.find((e) => e.match.test(m.id));
  const caps = baseCaps({ ...(entry?.caps || {}), ...(m.capabilities || {}) });
  let pricing = m.pricing;
  if (!pricing && entry?.price) pricing = { input: entry.price[0], output: entry.price[1] };
  if (opts.local || m.free) pricing = { input: 0, output: 0 };
  return {
    id: m.id,
    name: m.name || m.id,
    providerId: m.providerId,
    contextLength: m.contextLength ?? entry?.ctx,
    capabilities: caps,
    pricing,
    details: m.details,
    free: m.free || opts.local || (pricing ? pricing.input === 0 && pricing.output === 0 : false),
  };
}
