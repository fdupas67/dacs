/**
 * Préréglages des fournisseurs connus. Ajouter un fournisseur compatible avec un adaptateur existant
 * = ajouter une entrée ici. Pour un protocole nouveau : écrire un adaptateur et l'enregistrer dans registry.ts.
 */
import type { ChatAdapterType, ImageAdapterType, ParamKey, ProviderCategory, VideoAdapterType } from './types';

export interface Preset {
  key: string;
  name: string;
  kind: 'chat' | 'image' | 'video';
  adapter: ChatAdapterType | ImageAdapterType | VideoAdapterType;
  category: ProviderCategory;
  baseUrl: string;
  needsKey: boolean;
  /** Où obtenir une clé. */
  keyUrl?: string;
  description: string;
  /** Paramètres optionnels acceptés en plus des standards OpenAI. */
  extraParams?: ParamKey[];
  /** Paramètres refusés par l'API (jamais envoyés). */
  unsupported?: ParamKey[];
  /** Envoie stream_options.include_usage pour récupérer les tokens en streaming. */
  streamUsage?: boolean;
  /** Nom du champ "seed" s'il diffère. */
  seedField?: string;
  /** Modèles proposés si l'API ne liste pas ses modèles. */
  defaultModels?: string[];
  freeOnly?: boolean;
  /** Le fournisseur demande max_completion_tokens au lieu de max_tokens. */
  maxCompletionTokens?: boolean;
}

export const PRESETS: Preset[] = [
  // ——— Démo ———
  { key: 'mock', name: 'Démo (sans clé)', kind: 'chat', adapter: 'mock', category: 'demo', baseUrl: 'mock://', needsKey: false, description: 'Modèles simulés pour tester toute l\'interface sans clé ni serveur.' },
  { key: 'mock-image', name: 'Images démo (sans clé)', kind: 'image', adapter: 'mock-image', category: 'demo', baseUrl: 'mock://', needsKey: false, description: 'Génère des images abstraites localement pour tester le panneau Image.' },
  { key: 'comfyui-video', name: 'ComfyUI — Wan 3.0 (vidéo)', kind: 'video', adapter: 'comfyui-video', category: 'local', baseUrl: 'http://127.0.0.1:8188', needsKey: true, keyUrl: 'https://platform.comfy.org', description: 'Génération vidéo via un workflow ComfyUI (ex. Wan 3.0 Reference to Video). Lancer ComfyUI avec --enable-cors-header ; importez votre workflow au format API. Nécessite votre clé API Comfy (platform.comfy.org) pour les nœuds partenaires (Wan, etc.).' },
  { key: 'mock-video', name: 'Vidéos démo (sans clé)', kind: 'video', adapter: 'mock-video', category: 'demo', baseUrl: 'mock://', needsKey: false, description: 'Génère une courte vidéo de test localement pour valider le panneau Vidéo sans clé ni serveur.' },

  // ——— Local / gratuit ———
  { key: 'ollama', name: 'Ollama', kind: 'chat', adapter: 'ollama', category: 'local', baseUrl: 'http://localhost:11434', needsKey: false, description: 'Modèles locaux via Ollama. Détection automatique des modèles installés (/api/tags).' },
  { key: 'lmstudio', name: 'LM Studio', kind: 'chat', adapter: 'openai-compat', category: 'local', baseUrl: 'http://localhost:1234/v1', needsKey: false, extraParams: ['top_k', 'repeat_penalty'], streamUsage: true, description: 'Serveur local LM Studio (onglet Developer > Start server).' },
  { key: 'llamacpp', name: 'llama.cpp (server)', kind: 'chat', adapter: 'openai-compat', category: 'local', baseUrl: 'http://localhost:8080/v1', needsKey: false, extraParams: ['top_k', 'repeat_penalty'], streamUsage: true, description: 'llama-server lancé avec --port 8080.' },
  { key: 'openai-compat', name: 'OpenAI-compatible (générique)', kind: 'chat', adapter: 'openai-compat', category: 'local', baseUrl: 'http://localhost:8000/v1', needsKey: false, extraParams: ['top_k', 'repeat_penalty'], description: 'Tout serveur exposant /v1/chat/completions (vLLM, LocalAI, Jan, text-generation-webui…).' },

  // ——— Cloud gratuit ———
  { key: 'openrouter-free', name: 'OpenRouter (gratuits)', kind: 'chat', adapter: 'openai-compat', category: 'cloud-free', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true, keyUrl: 'https://openrouter.ai/keys', extraParams: ['top_k', 'repeat_penalty'], streamUsage: true, freeOnly: true, description: 'Modèles se terminant par :free, avec une clé OpenRouter gratuite.' },
  { key: 'gemini-free', name: 'Google AI Studio (gratuit)', kind: 'chat', adapter: 'gemini', category: 'cloud-free', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true, keyUrl: 'https://aistudio.google.com/apikey', extraParams: ['top_k'], description: 'Gemini via une clé AI Studio (tier gratuit avec quotas).' },
  { key: 'groq', name: 'Groq', kind: 'chat', adapter: 'openai-compat', category: 'cloud-free', baseUrl: 'https://api.groq.com/openai/v1', needsKey: true, keyUrl: 'https://console.groq.com/keys', unsupported: ['top_k', 'repeat_penalty'], description: 'Inférence ultra-rapide de modèles ouverts (tier gratuit).' },
  { key: 'mistral-free', name: 'Mistral (tier gratuit)', kind: 'chat', adapter: 'openai-compat', category: 'cloud-free', baseUrl: 'https://api.mistral.ai/v1', needsKey: true, keyUrl: 'https://console.mistral.ai/api-keys', unsupported: ['top_k', 'repeat_penalty'], seedField: 'random_seed', description: 'La Plateforme Mistral, offre "Experiment" gratuite.' },
  { key: 'huggingface', name: 'Hugging Face Inference', kind: 'chat', adapter: 'openai-compat', category: 'cloud-free', baseUrl: 'https://router.huggingface.co/v1', needsKey: true, keyUrl: 'https://huggingface.co/settings/tokens', unsupported: ['top_k', 'repeat_penalty'], streamUsage: true, description: 'Routeur d\'inférence Hugging Face (crédits gratuits mensuels).', defaultModels: ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct', 'deepseek-ai/DeepSeek-R1'] },

  // ——— API payantes ———
  { key: 'openai', name: 'OpenAI', kind: 'chat', adapter: 'openai-compat', category: 'paid', baseUrl: 'https://api.openai.com/v1', needsKey: true, keyUrl: 'https://platform.openai.com/api-keys', unsupported: ['top_k', 'repeat_penalty', 'num_ctx'], streamUsage: true, maxCompletionTokens: true, description: 'GPT, o-series. Paiement à l\'usage.' },
  { key: 'anthropic', name: 'Anthropic (Claude)', kind: 'chat', adapter: 'anthropic', category: 'paid', baseUrl: 'https://api.anthropic.com/v1', needsKey: true, keyUrl: 'https://console.anthropic.com/settings/keys', description: 'Modèles Claude (Opus, Sonnet, Haiku).' },
  { key: 'gemini', name: 'Google Gemini', kind: 'chat', adapter: 'gemini', category: 'paid', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true, keyUrl: 'https://aistudio.google.com/apikey', extraParams: ['top_k'], description: 'Gemini avec facturation activée.' },
  { key: 'mistral', name: 'Mistral', kind: 'chat', adapter: 'openai-compat', category: 'paid', baseUrl: 'https://api.mistral.ai/v1', needsKey: true, keyUrl: 'https://console.mistral.ai/api-keys', unsupported: ['top_k', 'repeat_penalty'], seedField: 'random_seed', description: 'Mistral Large, Medium, Codestral…' },
  { key: 'xai', name: 'xAI (Grok)', kind: 'chat', adapter: 'openai-compat', category: 'paid', baseUrl: 'https://api.x.ai/v1', needsKey: true, keyUrl: 'https://console.x.ai', unsupported: ['top_k', 'repeat_penalty'], streamUsage: true, description: 'Modèles Grok.' },
  { key: 'deepseek', name: 'DeepSeek', kind: 'chat', adapter: 'openai-compat', category: 'paid', baseUrl: 'https://api.deepseek.com/v1', needsKey: true, keyUrl: 'https://platform.deepseek.com/api_keys', unsupported: ['top_k', 'repeat_penalty'], streamUsage: true, description: 'DeepSeek Chat et Reasoner.' },
  { key: 'openrouter', name: 'OpenRouter (tous modèles)', kind: 'chat', adapter: 'openai-compat', category: 'paid', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true, keyUrl: 'https://openrouter.ai/keys', extraParams: ['top_k', 'repeat_penalty'], streamUsage: true, description: 'Plus de 300 modèles de tous les fournisseurs via une seule clé.' },

  // ——— Images ———
  { key: 'openai-images', name: 'OpenAI Images (GPT-Image / DALL·E)', kind: 'image', adapter: 'openai-images', category: 'paid', baseUrl: 'https://api.openai.com/v1', needsKey: true, keyUrl: 'https://platform.openai.com/api-keys', description: 'gpt-image-1, dall-e-3, dall-e-2.' },
  { key: 'a1111', name: 'Stable Diffusion — Automatic1111 / Forge', kind: 'image', adapter: 'a1111', category: 'local', baseUrl: 'http://127.0.0.1:7860', needsKey: false, description: 'WebUI lancée avec --api --cors-allow-origins=*.' },
  { key: 'comfyui', name: 'Stable Diffusion — ComfyUI', kind: 'image', adapter: 'comfyui', category: 'local', baseUrl: 'http://127.0.0.1:8188', needsKey: false, description: 'ComfyUI lancé avec --enable-cors-header.' },
  { key: 'flux', name: 'Flux (Black Forest Labs)', kind: 'image', adapter: 'flux-bfl', category: 'paid', baseUrl: 'https://api.bfl.ai/v1', needsKey: true, keyUrl: 'https://dashboard.bfl.ai', description: 'FLUX 1.1 pro, Kontext… (API BFL).' },
  { key: 'imagen', name: 'Google Imagen', kind: 'image', adapter: 'imagen', category: 'paid', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true, keyUrl: 'https://aistudio.google.com/apikey', description: 'Imagen 4 via l\'API Gemini.' },
  { key: 'gemini-image', name: 'Google Gemini Image (Nano Banana)', kind: 'image', adapter: 'gemini-image', category: 'paid', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true, keyUrl: 'https://aistudio.google.com/apikey', description: 'Nano Banana / Nano Banana Pro (Gemini Image) : plusieurs images de référence, ratios libres, 1K à 4K. Clé AI Studio avec facturation activée.' },
];

export const presetOf = (key: string) => PRESETS.find((p) => p.key === key);
