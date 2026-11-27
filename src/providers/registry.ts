/**
 * Registre des adaptateurs. Pour ajouter un protocole : importer l'adaptateur et l'ajouter ici.
 */
import { anthropicAdapter } from './anthropic';
import { geminiAdapter } from './gemini';
import { cloudImages } from './images';
import { mockAdapter } from './mock';
import { ollamaAdapter } from './ollama';
import { openaiCompatAdapter } from './openaiCompat';
import { presetOf, type Preset } from './presets';
import type { ChatAdapter, ChatAdapterType, ImageAdapter, ImageAdapterType, ProviderConfig } from './types';

export const CHAT_ADAPTERS: Record<ChatAdapterType, ChatAdapter> = {
  ollama: ollamaAdapter,
  'openai-compat': openaiCompatAdapter,
  anthropic: anthropicAdapter,
  gemini: geminiAdapter,
  mock: mockAdapter,
};

export const IMAGE_ADAPTERS: Record<ImageAdapterType, ImageAdapter> = cloudImages;

export const chatAdapterOf = (p: ProviderConfig) => CHAT_ADAPTERS[p.adapter as ChatAdapterType];
export const imageAdapterOf = (p: ProviderConfig) => IMAGE_ADAPTERS[p.adapter as ImageAdapterType];

let n = 0;
/** Crée la configuration d'un fournisseur à partir d'un préréglage. */
export function providerFromPreset(preset: Preset | string, over: Partial<ProviderConfig> = {}): ProviderConfig {
  const pr = typeof preset === 'string' ? presetOf(preset)! : preset;
  return {
    id: `${pr.key}-${Date.now().toString(36)}${(n++).toString(36)}`,
    preset: pr.key,
    kind: pr.kind,
    adapter: pr.adapter,
    name: pr.name,
    category: pr.category,
    baseUrl: pr.baseUrl,
    apiKey: '',
    enabled: true,
    extraHeaders: {},
    customModels: [],
    freeOnly: pr.freeOnly,
    models: [],
    ...over,
  };
}
