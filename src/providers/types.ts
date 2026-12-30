/**
 * Types partagés par toute l'application.
 * L'architecture "provider" repose sur l'interface ChatAdapter / ImageAdapter :
 * ajouter un fournisseur = écrire un adaptateur + l'enregistrer dans registry.ts.
 */

/** Catégorie d'un fournisseur (pour le tri dans l'UI). */
export type ProviderCategory = 'local' | 'cloud-free' | 'paid' | 'demo';

/** Type technique d'adaptateur de chat. */
export type ChatAdapterType = 'ollama' | 'openai-compat' | 'anthropic' | 'gemini' | 'mock';

/** Type technique d'adaptateur d'image. */
export type ImageAdapterType = 'openai-images' | 'a1111' | 'comfyui' | 'flux-bfl' | 'imagen' | 'gemini-image' | 'mock-image';

/** Type technique d'adaptateur de vidéo. */
export type VideoAdapterType = 'comfyui-video' | 'wan-api' | 'mock-video';

/** Capacités d'un modèle. */
export interface Capabilities {
  text: boolean;
  vision: boolean;
  image: boolean; // génération d'images
  audio: boolean;
  tools: boolean; // function calling
  json: boolean; // mode JSON
  thinking?: boolean; // raisonnement visible
}

/** Informations sur un modèle (issues de l'API, du catalogue intégré ou des surcharges utilisateur). */
export interface ModelInfo {
  id: string; // identifiant côté fournisseur
  name: string; // nom affiché
  providerId: string;
  contextLength?: number;
  capabilities: Capabilities;
  /** Prix en dollars par million de tokens. */
  pricing?: { input: number; output: number };
  /** Taille/quantification (modèles locaux). */
  details?: string;
  free?: boolean;
}

/** Configuration d'un fournisseur saisie par l'utilisateur (stockée en local). */
export interface ProviderConfig {
  id: string;
  preset: string; // clé du préréglage (voir registry.ts)
  kind: 'chat' | 'image' | 'video';
  adapter: ChatAdapterType | ImageAdapterType | VideoAdapterType;
  name: string;
  category: ProviderCategory;
  baseUrl: string;
  apiKey: string;
  enabled: boolean;
  /** En-têtes HTTP supplémentaires (JSON). */
  extraHeaders: Record<string, string>;
  /** Identifiants de modèles ajoutés à la main. */
  customModels: string[];
  /** OpenRouter : n'afficher que les modèles gratuits (:free). */
  freeOnly?: boolean;
  /** Modèles détectés lors du dernier rafraîchissement. */
  models: ModelInfo[];
  lastTest?: { ok: boolean; message: string; at: number };
  /** Date de la dernière modification faite par l'utilisateur (départage les doublons). */
  editedAt?: number;
  lastRefresh?: number;
  /** Modèles cochés dans l'assistant de configuration (absent = tous les modèles détectés). */
  selectedModels?: string[];
}

/** Pièce jointe d'un message. */
export interface Attachment {
  id: string;
  kind: 'image' | 'pdf' | 'text' | 'audio' | 'file';
  name: string;
  mime: string;
  size: number;
  /** data URL (images, pdf, audio). */
  dataUrl?: string;
  /** Texte extrait (pdf, fichiers texte). */
  text?: string;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: string; // JSON brut
}

export interface Usage {
  input: number;
  output: number;
  estimated: boolean;
}

/** Message d'une conversation (format interne, converti par chaque adaptateur). */
export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  createdAt: number;
  attachments?: Attachment[];
  /** Modèle ayant produit la réponse (ref "providerId::modelId"). */
  model?: string;
  usage?: Usage;
  cost?: number;
  durationMs?: number;
  error?: string;
  errorKind?: ErrorKind;
  reasoning?: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
  toolName?: string;
  /** Images générées (data URL). */
  images?: string[];
  pending?: boolean;
  /** Skill actif au moment de la réponse (nom mémorisé pour l'historique). */
  skillName?: string;
  /** Le modèle local (Ollama) est en cours de chargement en mémoire : aucun token reçu pour l'instant. */
  loadingModel?: boolean;
}

/** Paramètres de génération (par conversation + valeurs par défaut). */
export interface GenParams {
  systemPrompt: string;
  temperature: number;
  top_p: number;
  top_k: number;
  max_tokens: number;
  frequency_penalty: number;
  presence_penalty: number;
  repeat_penalty: number;
  stop: string[];
  seed: number | null;
  num_ctx: number;
  memoryMessages: number; // 0 = tout l'historique
  autoSummarize: boolean;
  summarizeThreshold: number; // en % de la taille de contexte
  responseFormat: 'text' | 'json';
  toolsEnabled: boolean;
  enabledTools: string[];
  stream: boolean;
  think: boolean; // demander le raisonnement (si supporté)
  /** Paramètres envoyés : un paramètre désactivé n'est pas transmis à l'API. */
  sendFlags: Partial<Record<ParamKey, boolean>>;
}

export type ParamKey =
  | 'temperature'
  | 'top_p'
  | 'top_k'
  | 'max_tokens'
  | 'frequency_penalty'
  | 'presence_penalty'
  | 'repeat_penalty'
  | 'stop'
  | 'seed'
  | 'num_ctx';

/** Définition d'un outil (function calling). */
export interface ToolDef {
  id: string;
  name: string;
  description: string;
  parameters: any; // JSON Schema
  builtin?: boolean;
  /** Réponse simulée pour les outils personnalisés (gabarit, {{args}} remplacé). */
  mockResponse?: string;
}

/** Message "plat" envoyé à l'adaptateur. */
export interface ChatRequest {
  provider: ProviderConfig;
  model: ModelInfo;
  messages: Message[];
  params: GenParams;
  tools: ToolDef[];
  /** Résumé du contexte long (ajouté au prompt système). */
  summary?: string;
  signal: AbortSignal;
  onDelta: (d: { content?: string; reasoning?: string }) => void;
}

export interface ChatResult {
  content: string;
  reasoning?: string;
  toolCalls?: ToolCall[];
  usage?: { input: number; output: number };
  images?: string[];
}

export type ErrorKind = 'auth' | 'notfound' | 'quota' | 'network' | 'cors' | 'badrequest' | 'server' | 'aborted' | 'unknown';

/** Erreur normalisée renvoyée par les adaptateurs. */
export class ProviderError extends Error {
  kind: ErrorKind;
  status?: number;
  detail?: string;
  constructor(kind: ErrorKind, message: string, status?: number, detail?: string) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.detail = detail;
  }
}

/** Contrat d'un adaptateur de chat. */
export interface ChatAdapter {
  type: ChatAdapterType;
  /** Liste les modèles disponibles. */
  listModels(p: ProviderConfig): Promise<ModelInfo[]>;
  /** Teste la connexion (renvoie un message lisible). */
  test(p: ProviderConfig): Promise<string>;
  /** Envoie une conversation et diffuse la réponse. */
  chat(req: ChatRequest): Promise<ChatResult>;
}

/** Options de génération d'images. */
export interface ImageParams {
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  ratio: string;
  count: number;
  steps: number;
  cfg: number;
  seed: number | null;
  sampler: string;
  model: string; // modèle / checkpoint
  quality: string;
  style: string;
  /** Taille choisie : « auto », « LxH » (préréglage) ou « custom » (largeur × hauteur libres). */
  size: string;
  /** Fond (GPT-Image) : auto, transparent, opaque. */
  background: string;
  /** ComfyUI : workflow importé choisi (vide = workflow intégré avec un checkpoint). */
  workflowId: string;
  /** Images de référence choisies (ids de la bibliothèque de références, stockée dans IndexedDB). */
  refImageIds: string[];
  /** GPT-Image (édition) : fidélité à l'image de référence — « low » (standard) ou « high ». */
  inputFidelity: 'low' | 'high';
  /** Masque optionnel pour l'inpainting (id d'une image de référence ; vide = aucun). */
  maskId: string;
  /** Rempli au moment de la génération : images de référence et masque (non sauvegardés ici). */
  refImages?: RefImage[];
  mask?: RefImage;
  /** Rempli au moment de la génération avec le workflow choisi (non sauvegardé). */
  workflow?: import('./images/comfyWorkflow').ComfyWorkflow;
}

export interface ImageAdapter {
  type: ImageAdapterType;
  listModels(p: ProviderConfig): Promise<ModelInfo[]>;
  /** Échantillonneurs disponibles (Stable Diffusion). */
  listSamplers?(p: ProviderConfig): Promise<string[]>;
  test(p: ProviderConfig): Promise<string>;
  generate(p: ProviderConfig, params: ImageParams, signal: AbortSignal): Promise<string[]>;
}

/** Options de génération de vidéos. */
export interface VideoParams {
  prompt: string;
  negativePrompt: string;
  /** Image de la galerie à laquelle la vidéo sera rattachée (vide = aucune). */
  sourceImageId: string;
  /** Images de référence choisies (ids de la bibliothèque de références ; 10 au maximum). */
  refImageIds: string[];
  resolution: '480P' | '720P' | '1080P';
  ratio: '16:9' | '9:16' | '4:3' | '3:4' | '1:1' | 'adaptive';
  /** Durée en secondes (2 à 30). */
  duration: number;
  audio: boolean;
  /** Laisser le fournisseur enrichir le prompt. */
  promptExtend: boolean;
  seed: number | null;
  /** ComfyUI : workflow vidéo importé choisi. */
  workflowId: string;
  /** Format du fichier produit (ComfyUI : champ « format » du nœud SaveVideo). */
  format: 'mp4' | 'webm';
  /** Remplis au moment de la génération (non sauvegardés). */
  refImages?: RefImage[];
  sourceImage?: RefImage;
  workflow?: import('./images/comfyWorkflow').ComfyWorkflow;
  /** Vidéo source à éditer (upload ponctuel, jamais conservé) : blob + nom de fichier. */
  sourceVideoBlob?: Blob;
  sourceVideoName?: string;
  /** Piste audio d'entrée (lip-sync…), upload ponctuel jamais conservé : blob + nom de fichier. */
  audioBlob?: Blob;
  audioName?: string;
  /**
   * Entrées média par slot (ComfyUI) : une assignation par slot rempli. Un slot détecté dans le
   * workflow mais absent d'ici est DÉLIÉ à la génération. Défini (même vide) = mode slots actif.
   */
  slotAssignments?: VideoSlotAssignment[];
}

/** Assignation d'un média à un slot d'entrée du workflow (image/vidéo/audio), non persistée. */
export interface VideoSlotAssignment {
  consumerNodeId: string;
  consumerField: string;
  kind: 'image' | 'video' | 'audio';
  /** Image : data URL. Vidéo / audio : blob (upload ponctuel). */
  dataUrl?: string;
  blob?: Blob;
  name?: string;
}

/** Vidéo produite par un adaptateur. */
export interface VideoResult {
  blob: Blob;
  durationSec?: number;
  width?: number;
  height?: number;
}

/** Contrat d'un adaptateur de vidéo. */
export interface VideoAdapter {
  type: VideoAdapterType;
  listModels(p: ProviderConfig): Promise<ModelInfo[]>;
  test(p: ProviderConfig): Promise<string>;
  generate(p: ProviderConfig, params: VideoParams, signal: AbortSignal): Promise<VideoResult>;
}

/** Projet : espace regroupant la production visuelle d'un film (galerie, vidéos, dossiers, références). */
export interface Project {
  id: string;
  name: string;
  createdAt: number;
  /** Couleur de pastille (optionnelle). */
  color?: string;
}

/** Image enregistrée dans la galerie. */
/** Image de référence (personnage, décor, masque…), conservée dans IndexedDB. */
/** Catégorie d'une image de référence dans la bibliothèque (Storyboard) : vide = non classée, utilisable partout. */
export type RefCategory = 'personnage' | 'lieu' | 'objet';

export interface RefImage {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: number;
  /** Catégorie dans la bibliothèque de référence (personnage, lieu, objet) ; vide = non classée. */
  category?: RefCategory;
  /** Projet propriétaire (absent = « Général ») ou « common » = partagée avec tous les projets. */
  projectId?: string;
}

export interface GalleryImage {
  id: string;
  dataUrl: string;
  prompt: string;
  params: ImageParams;
  providerId: string;
  providerName: string;
  createdAt: number;
  /** Studio de prompts : origine, idée de départ, graine réellement utilisée, paire sauvegardée. */
  source?: 'image' | 'studio' | 'chat';
  idea?: string;
  seed?: number | null;
  saved?: boolean;
  /** Nom du workflow ComfyUI utilisé, s'il y en a un. */
  workflowName?: string;
  // ---- Galerie de projet (v0.7) : ajoutés par la migration, sans toucher aux champs ci-dessus ----
  /** Nom libre (scène, plan…) ; vide = la vignette affiche le prompt comme avant. */
  name?: string;
  /** Dossier ; null = racine (« Non classées »). */
  folderId?: string | null;
  /** Ordre dans son dossier (storyboard), croissant. */
  order?: number;
  tags?: string[];
  /** Vidéos rattachées à cette image (ids du magasin « videos »). */
  videoIds?: string[];
  /** Projet propriétaire (absent = « Général »). */
  projectId?: string;
}

/** Dossier de la galerie (sous-dossiers sur plusieurs niveaux). */
export interface GalleryFolder {
  id: string;
  name: string;
  /** null = à la racine. */
  parentId: string | null;
  order: number;
  createdAt: number;
  /** Tri choisi pour ce dossier (l'ordre manuel reste mémorisé dans `order` de chaque image). */
  sort?: GallerySort;
  /** Projet propriétaire (absent = « Général »). */
  projectId?: string;
}

export type GallerySort = 'manual' | 'date' | 'name' | 'model';

/**
 * Vidéo rattachée à une image source. Schéma générique, prévu pour les futurs modèles vidéo :
 * ils appelleront attachVideoToImage(imageId, blob, metadata).
 * En mémoire, le fichier (`blob`) n'est pas gardé : il est relu d'IndexedDB à la lecture.
 */
export interface GalleryVideo {
  id: string;
  /**
   * Image d'origine (anciennes vidéos rattachées) ; absent pour une vidéo autonome.
   * Depuis la v0.10, une vidéo est un élément à part entière de la galerie : ce champ ne pilote plus l'affichage.
   */
  imageId?: string | null;
  /** Classement dans la galerie, comme les images : dossier (null = racine), ordre, tags. */
  folderId?: string | null;
  order?: number;
  tags?: string[];
  /** Vignette : 1re image de la vidéo (data URL PNG), créée à la génération ou à la volée. */
  poster?: string;
  /** Nom du fournisseur qui l'a générée (vidéos générées depuis la v0.11). */
  providerName?: string;
  blob?: Blob;
  mimeType: string;
  name: string;
  model: string;
  prompt: string;
  settings: Record<string, unknown>;
  /** Durée en secondes. */
  duration: number;
  width: number;
  height: number;
  seed: number | null;
  createdAt: number;
  /** Taille du fichier en octets (pour l'indicateur de stockage). */
  size?: number;
  /** Projet propriétaire (absent = « Général »). */
  projectId?: string;
}

/** Persona / prompt réutilisable. */
export interface PromptItem {
  id: string;
  kind: 'persona' | 'prompt';
  name: string;
  icon: string;
  content: string;
  /** Où le prompt est proposé : chat (défaut, menu « / »), panneau Image ou panneau Vidéo. */
  target?: 'chat' | 'image' | 'video';
  /** Persona : modèle préféré (ref) et température. */
  model?: string;
  temperature?: number;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  pinned: boolean;
  folder: string;
  tags: string[];
  /** Ref du modèle "providerId::modelId", vide = modèle global. */
  model: string;
  params: GenParams;
  messages: Message[];
  summary?: string;
  summaryUpTo?: string;
  personaId?: string;
  /** Skill actif de la conversation (id dans la bibliothèque) et son nom au moment du choix. */
  skillId?: string;
  skillName?: string;
}

export type ModelRef = string;
export const makeRef = (providerId: string, modelId: string) => `${providerId}::${modelId}`;
export const parseRef = (ref: string) => {
  const i = ref.indexOf('::');
  return i < 0 ? { providerId: '', modelId: ref } : { providerId: ref.slice(0, i), modelId: ref.slice(i + 2) };
};
