/**
 * Plafond du réglage « Tokens max (réponse) » selon le fournisseur (et le modèle Ollama quand sa
 * taille de contexte réelle est connue). Ce sont des constantes d'interface publiques.
 */
import type { GenParams, ModelInfo, ProviderConfig } from '../providers/types';

export const TOKEN_LIMITS = {
  openai: 16384,
  anthropic: 128000,
  gemini: 8192,
  ollama: 1048576,
  openaiCompat: 32768,
  /** Sans fournisseur (ou mode démo) : l'ancien plafond fixe. */
  fallback: 65536,
} as const;

export interface TokenLimit {
  limit: number;
  /** D'où vient le plafond (affiché sous le réglage). */
  source: string;
}

/** Plafond applicable au fournisseur et au modèle choisis. */
export function maxTokensLimit(provider?: ProviderConfig, model?: ModelInfo): TokenLimit {
  if (!provider) return { limit: TOKEN_LIMITS.fallback, source: 'aucun fournisseur' };
  switch (provider.adapter) {
    case 'anthropic':
      return { limit: TOKEN_LIMITS.anthropic, source: 'Claude' };
    case 'gemini':
      return { limit: TOKEN_LIMITS.gemini, source: 'Gemini' };
    case 'ollama':
      // Taille de contexte réelle du modèle (déjà lue dans la liste des modèles ou /api/show)
      if (model?.contextLength && model.contextLength >= 256) return { limit: Math.min(model.contextLength, TOKEN_LIMITS.ollama), source: `Ollama — contexte de ${model.id}` };
      return { limit: TOKEN_LIMITS.ollama, source: 'Ollama' };
    case 'openai-compat':
      return provider.preset === 'openai' ? { limit: TOKEN_LIMITS.openai, source: 'OpenAI' } : { limit: TOKEN_LIMITS.openaiCompat, source: `compatible OpenAI — ${provider.name}` };
    default:
      return { limit: TOKEN_LIMITS.fallback, source: provider.name };
  }
}

/** Paramètres avec « Tokens max » ramené dans le plafond (jamais de valeur invalide envoyée à l'API). */
export function clampMaxTokens(params: GenParams, provider?: ProviderConfig, model?: ModelInfo): GenParams {
  const { limit } = maxTokensLimit(provider, model);
  return params.max_tokens > limit ? { ...params, max_tokens: limit } : params;
}
