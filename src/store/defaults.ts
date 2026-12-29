/** Valeurs par défaut sensées pour tous les réglages (utilisées aussi par les boutons "Réinitialiser"). */
import { providerFromPreset } from '../providers/registry';
import type { ComfyWorkflow } from '../providers/images/comfyWorkflow';
import type { VideoAudioMode, VideoInputMode, VideoModelId } from '../lib/videoPromptStudio';
import type { GenParams, ImageParams, Project, PromptItem, ProviderConfig, ToolDef, VideoParams } from '../providers/types';
import { GENERAL_PROJECT_ID, generalProject } from '../lib/projects';
import { DEFAULT_SKILL_DOMAINS, DEFAULT_SKILLS, type Skill } from '../lib/skills';

export const DEFAULT_PARAMS: GenParams = {
  systemPrompt: '',
  temperature: 0.7,
  top_p: 1,
  top_k: 40,
  max_tokens: 4096,
  frequency_penalty: 0,
  presence_penalty: 0,
  repeat_penalty: 1.1,
  stop: [],
  seed: null,
  num_ctx: 8192,
  memoryMessages: 0,
  autoSummarize: false,
  summarizeThreshold: 80,
  responseFormat: 'text',
  toolsEnabled: false,
  enabledTools: ['get_current_time', 'calculator', 'random_number'],
  stream: true,
  think: true,
  sendFlags: {
    temperature: true,
    top_p: true,
    top_k: false,
    max_tokens: true,
    frequency_penalty: true,
    presence_penalty: true,
    repeat_penalty: false,
    stop: true,
    seed: true,
    num_ctx: true,
  },
};

export const DEFAULT_IMAGE: ImageParams = {
  prompt: '',
  negativePrompt: '',
  width: 1024,
  height: 1024,
  ratio: '1:1',
  count: 1,
  steps: 25,
  cfg: 7,
  seed: null,
  sampler: 'Euler a',
  model: '',
  quality: 'auto',
  style: 'vivid',
  size: '1024x1024',
  background: 'auto',
  workflowId: '',
  refImageIds: [],
  inputFidelity: 'low',
  maskId: '',
};

export const DEFAULT_VIDEO: VideoParams = {
  prompt: '',
  negativePrompt: '',
  sourceImageId: '',
  refImageIds: [],
  resolution: '720P',
  ratio: '16:9',
  duration: 5,
  audio: true,
  promptExtend: true,
  seed: null,
  workflowId: '',
  format: 'mp4',
};

/** Bornes du réglage « Largeur du fil de discussion » (petits portables → écrans 4K/5K/ultrawide). */
export const CHAT_WIDTH_MIN = 560;
export const CHAT_WIDTH_MAX = 4000;
/** Ramène une largeur enregistrée ou saisie dans les bornes (valeur invalide → largeur par défaut). */
export function clampChatWidth(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return 768;
  return Math.min(CHAT_WIDTH_MAX, Math.max(CHAT_WIDTH_MIN, n));
}

export interface Appearance {
  /** « auto » : bascule clair/sombre selon l'heure locale (jour/nuit), sans dépendre du réglage de l'appareil. */
  theme: 'light' | 'dark' | 'system' | 'auto';
  accent: string;
  fontSize: number;
  chatWidth: number;
  codeFont: string;
  uiFont: string;
  density: 'comfortable' | 'compact';
  showAvatars: boolean;
  codeWrap: boolean;
  /** Thème décoratif (« classic » = modes clair / sombre habituels, sans décoration). */
  decorTheme: string;
  /** Afficher les décorations du thème (motifs, ornements, animation). */
  decorations: boolean;
  /** Densité des particules de premier plan des thèmes « grand » (0.1–1.5). */
  decorDensity: number;
  /** Taille des particules de premier plan des thèmes « grand » (0.5–2). */
  decorScale: number;
  /** Musique d'ambiance du thème (si le thème en a une). */
  themeMusic: boolean;
  /** Volume de la musique d'ambiance (0–1). */
  themeMusicVolume: number;
  /** Ids des thèmes marqués favoris (remontés en tête du sélecteur). */
  favoriteThemes: string[];
}

export interface Behavior {
  language: 'fr' | 'en';
  sendKey: 'enter' | 'shift-enter' | 'ctrl-enter';
  confirmDelete: boolean;
  autoTitle: 'first' | 'ai' | 'off';
  showTokenCounter: boolean;
  showCost: boolean;
  autoScroll: boolean;
  expandReasoning: boolean;
  newChatOnStart: boolean;
}

export interface Voice {
  /** Lit automatiquement à voix haute chaque nouvelle réponse de l'IA, dès qu'elle est terminée. */
  autoRead: boolean;
  /** Voix de synthèse choisie (voiceURI du navigateur ; vide = voix par défaut selon la langue). */
  voiceURI: string;
  /** Vitesse de lecture (0.5–2, 1 = normal). */
  rate: number;
  /** Hauteur de la voix (0–2, 1 = normal). */
  pitch: number;
  /** Volume de la lecture à voix haute (0–1). */
  volume: number;
  /** Moteur de synthèse : navigateur (gratuit), OpenAI (cloud, réutilise la clé du fournisseur OpenAI) ou ElevenLabs (cloud, clé dédiée ci-dessous). */
  provider: 'browser' | 'openai' | 'elevenlabs';
  /** Voix choisie côté OpenAI (modèle gpt-4o-mini-tts). */
  openaiVoice: string;
  /** Clé API ElevenLabs dédiée à la lecture à voix haute (stockée localement, jamais envoyée ailleurs qu'à ElevenLabs). */
  elevenlabsApiKey: string;
  /** Identifiant (voice_id) de la voix ElevenLabs choisie. */
  elevenlabsVoiceId: string;
  /** Nom affiché de la voix ElevenLabs choisie (évite de recharger la liste juste pour l'afficher). */
  elevenlabsVoiceName: string;
}

export interface Advanced {
  debug: boolean;
  proxy: string;
  timeoutSec: number;
  maxToolIterations: number;
}

/** Une version du prompt dans la session du Studio (avec les images générées pour elle). */
export interface StudioVersion {
  id: string;
  instruction: string;
  prompt: string;
  negative: string;
  notes: string;
  imageIds: string[];
  seed: number | null;
  at: number;
}

export interface PromptStudioSettings {
  /** Modèle de chat qui écrit les prompts (vide = modèle global). */
  chatModel: string;
  /** Fournisseur d'images cible (vide = fournisseur d'images par défaut). */
  providerId: string;
  /** Workflow ComfyUI cible (vide = workflow intégré) et modèle pour les autres fournisseurs. */
  workflowId: string;
  /** Images de référence du Studio (hors workflow ComfyUI, qui garde les siennes). */
  refImageIds: string[];
  model: string;
  /** Style de prompt : « auto » = déduit de la cible. */
  style: 'auto' | 'natural' | 'flux' | 'qwen' | 'sd-tags' | 'sdxl';
  /** Consignes permanentes ajoutées au modèle (ex. « toujours en format portrait »). */
  extraInstructions: string;
  temperature: number;
  size: string;
  width: number;
  height: number;
  count: number;
  /** Graine : aléatoire à chaque image, ou fixe. */
  seedMode: 'random' | 'fixed';
  seed: number;
  /** Générer l'image automatiquement après chaque nouveau prompt. */
  autoGenerate: boolean;
  /** Session de l'autre volet (image / vidéo), mise de côté quand on change de volet. */
  modeStash: { idea: string; turns: { role: 'user' | 'assistant'; content: string }[]; versions: StudioVersion[] } | null;
  /** Images à analyser (facultatif) : le modèle de chat les regarde pour écrire ou compléter le prompt. */
  inspireImageIds: string[];
  /** Volet du Studio : prompts d'images (par défaut) ou prompts de vidéos. */
  mode: 'image' | 'video';
  /** Volet vidéo : modèle de génération visé et cahier des charges du clip. */
  videoModel: VideoModelId;
  videoDuration: number;
  /** Nombre de plans (0 = au choix du modèle). */
  videoShots: number;
  videoRatio: string;
  videoAudio: VideoAudioMode;
  videoInput: VideoInputMode;
  /** Rôle de chaque image de référence, dans l'ordre (texte libre). */
  videoRefs: string;
  /** Session en cours (persistée) : idée, échanges avec le modèle et versions du prompt. */
  idea: string;
  turns: { role: 'user' | 'assistant'; content: string }[];
  versions: StudioVersion[];
}

export const DEFAULT_PROMPT_STUDIO: PromptStudioSettings = {
  chatModel: '',
  providerId: '',
  workflowId: '',
  refImageIds: [],
  inspireImageIds: [],
  modeStash: null,
  model: '',
  style: 'auto',
  extraInstructions: '',
  temperature: 0.7,
  size: '1024x1024',
  width: 1024,
  height: 1024,
  count: 1,
  seedMode: 'random',
  seed: 42,
  autoGenerate: false,
  mode: 'image',
  videoModel: 'happywan',
  videoDuration: 10,
  videoShots: 5,
  videoRatio: '16:9',
  videoAudio: 'ambient',
  videoInput: 'refs',
  videoRefs: '',
  idea: '',
  turns: [],
  versions: [],
};

/** Emplacement du numéro de page sur une planche exportée de l'Album BD. */
export type PageNumberPosition = 'bottom-center' | 'bottom-left' | 'bottom-right' | 'top-center' | 'top-left' | 'top-right';

/** Réglages d'affichage du numéro de page (« n / total ») sur chaque planche exportée. */
export interface PageNumberSettings {
  enabled: boolean;
  color: string;
  bold: boolean;
  size: number;
  position: PageNumberPosition;
  /** Petit fond derrière le numéro, pour rester lisible sur une image claire ou chargée. */
  background: boolean;
  bgColor: string;
}

export const DEFAULT_PAGE_NUMBERS: PageNumberSettings = {
  enabled: true,
  color: '#ffffff',
  bold: true,
  size: 9,
  position: 'bottom-center',
  background: true,
  bgColor: '#1f1e1d',
};

export interface Settings {
  version: number;
  providers: ProviderConfig[];
  defaultModel: string;
  imageProvider: string;
  defaultParams: GenParams;
  imageDefaults: ImageParams;
  /** Fournisseur vidéo choisi (vide = aucun) et réglages vidéo par défaut. */
  videoProvider: string;
  videoDefaults: VideoParams;
  modelOverrides: Record<string, { contextLength?: number; pricing?: { input: number; output: number }; capabilities?: Record<string, boolean>; alias?: string }>;
  prompts: PromptItem[];
  /** Prompts par défaut déjà ajoutés à cette bibliothèque (voir SEEDED_PROMPT_IDS). */
  seededPromptIds: string[];
  customTools: ToolDef[];
  /** Workflows ComfyUI importés (format API). */
  comfyWorkflows: ComfyWorkflow[];
  /** Studio de prompts : réglages et session en cours (persistés). */
  promptStudio: PromptStudioSettings;
  appearance: Appearance;
  behavior: Behavior;
  voice: Voice;
  advanced: Advanced;
  folders: string[];
  onboarded: boolean;
  /** Album BD : titre et planches sélectionnées (ids de la galerie), dans l'ordre d'assemblage. */
  bdAlbum: { title: string; imageIds: string[]; pageNumbers: PageNumberSettings };
  /**
   * Storyboard : bibliothèque de référence partagée par catégorie (ids de `refImages`, utilisés
   * aussi par les autres panneaux) et texte libre décrivant la planche à générer en une fois.
   */
  storyboard: { personnageIds: string[]; lieuIds: string[]; objetIds: string[]; prompt: string; providerId?: string; model?: string };
  /** Bibliothèque de skills et domaines (personnalisables). */
  skills: Skill[];
  skillDomains: string[];
  /** L'assistant de configuration a été terminé ou fermé au moins une fois. */
  setupWizardDone: boolean;
  /** Projets (espaces de production par film) ; « Général » toujours présent. */
  projects: Project[];
  /** Projet actif : filtre galerie/vidéos/références et reçoit les nouveaux éléments. */
  activeProjectId: string;
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'system',
  accent: '#c96442',
  fontSize: 15,
  chatWidth: 768,
  codeFont: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
  uiFont: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  density: 'comfortable',
  showAvatars: true,
  codeWrap: false,
  decorTheme: 'classic',
  decorations: true,
  decorDensity: 0.6,
  decorScale: 1,
  themeMusic: false,
  themeMusicVolume: 0.2,
  favoriteThemes: [],
};

export const DEFAULT_BEHAVIOR: Behavior = {
  language: 'fr',
  sendKey: 'enter',
  confirmDelete: true,
  autoTitle: 'first',
  showTokenCounter: true,
  showCost: true,
  autoScroll: true,
  expandReasoning: false,
  newChatOnStart: false,
};

export const DEFAULT_VOICE: Voice = {
  autoRead: false,
  voiceURI: '',
  rate: 1,
  pitch: 1,
  volume: 1,
  provider: 'browser',
  openaiVoice: 'alloy',
  elevenlabsApiKey: '',
  elevenlabsVoiceId: '',
  elevenlabsVoiceName: '',
};

export const DEFAULT_ADVANCED: Advanced = { debug: false, proxy: '', timeoutSec: 120, maxToolIterations: 5 };

/** Prompts ajoutés aux bibliothèques existantes une seule fois (supprimés ensuite par l'utilisateur, ils ne reviennent pas). */
export const SEEDED_PROMPT_IDS = ['pi-character-sheet'];

export const DEFAULT_PROMPTS: PromptItem[] = [
  { id: 'p-assistant', kind: 'persona', name: 'Assistant polyvalent', icon: '✨', content: 'Tu es un assistant serviable, précis et concis. Réponds en français sauf demande contraire.' },
  { id: 'p-dev', kind: 'persona', name: 'Développeur senior', icon: '💻', content: 'Tu es un développeur senior. Donne du code propre, commenté, avec les explications essentielles et les cas limites.', temperature: 0.2 },
  { id: 'p-traducteur', kind: 'persona', name: 'Traducteur', icon: '🌍', content: 'Tu es un traducteur professionnel. Traduis fidèlement le texte fourni en conservant le ton et la mise en forme. Ne commente pas.', temperature: 0.3 },
  { id: 'p-prof', kind: 'persona', name: 'Professeur patient', icon: '🎓', content: 'Tu expliques les notions pas à pas, avec des exemples simples et une question de vérification à la fin.' },
  { id: 'p-resume', kind: 'prompt', name: 'Résumer', icon: '📝', content: 'Résume le texte suivant en 5 points clés :\n\n' },
  { id: 'p-corriger', kind: 'prompt', name: 'Corriger l\'orthographe', icon: '✏️', content: 'Corrige l\'orthographe et la grammaire du texte suivant, sans changer le style :\n\n' },
  { id: 'p-expliquer-code', kind: 'prompt', name: 'Expliquer ce code', icon: '🔍', content: 'Explique ce que fait ce code, ligne par ligne si nécessaire :\n\n```\n\n```' },
  { id: 'pi-character-sheet', kind: 'prompt', target: 'image', name: 'Character sheet 4 vues (avec image de référence)', icon: '🖼️', content: "Planche de personnage professionnelle (character sheet) du sujet de l'image de référence jointe. Hériter et reproduire l'EXACT style artistique, la technique de rendu et le support visuel de la référence (qu'il soit photographique, illustratif ou pictural). Maintenir une cohérence visuelle absolue des traits du visage, des identifiants uniques et de la tenue. La mise en page présente une séquence en plein pied (full-body) selon quatre vues (de gauche à droite) : 1. Face complète, 2. Profil, 3. Trois-quarts, 4. Vue de dos complète. Chaque vue doit correspondre à l'éclairage, à la palette de couleurs et à la qualité du trait/de la texture de l'original. AUCUN ÉLÉMENT D'ARRIÈRE-PLAN, AUCUN ACCESSOIRE, arrière-plan de studio neutre et propre. Résolution ultra-haute, 8k, préservant l'intégrité esthétique de l'original.\n\nNo text." },
];

export function defaultProviders(): ProviderConfig[] {
  return [providerFromPreset('mock', { id: 'demo' }), providerFromPreset('mock-image', { id: 'demo-images' }), providerFromPreset('ollama', { id: 'ollama' })];
}

export function defaultSettings(): Settings {
  return {
    version: 1,
    providers: defaultProviders(),
    defaultModel: 'demo::demo-rapide',
    imageProvider: 'demo-images',
    defaultParams: structuredClone(DEFAULT_PARAMS),
    imageDefaults: structuredClone(DEFAULT_IMAGE),
    videoProvider: '',
    videoDefaults: structuredClone(DEFAULT_VIDEO),
    modelOverrides: {},
    prompts: structuredClone(DEFAULT_PROMPTS),
    seededPromptIds: [...SEEDED_PROMPT_IDS],
    customTools: [
      {
        id: 'tool-meteo',
        name: 'get_weather',
        description: 'Donne la météo actuelle pour une ville (réponse simulée, exemple d\'outil personnalisé).',
        parameters: { type: 'object', properties: { city: { type: 'string', description: 'Nom de la ville' } }, required: ['city'] },
        mockResponse: '{"city": "{{city}}", "temperature_c": 18, "conditions": "partiellement nuageux"}',
      },
    ],
    appearance: { ...DEFAULT_APPEARANCE },
    behavior: { ...DEFAULT_BEHAVIOR },
    voice: { ...DEFAULT_VOICE },
    advanced: { ...DEFAULT_ADVANCED },
    folders: ['Tests', 'Projets'],
    bdAlbum: { title: '', imageIds: [], pageNumbers: { ...DEFAULT_PAGE_NUMBERS } },
    storyboard: { personnageIds: [], lieuIds: [], objetIds: [], prompt: '' },
    comfyWorkflows: [],
    promptStudio: structuredClone(DEFAULT_PROMPT_STUDIO),
    onboarded: false,
    skills: structuredClone(DEFAULT_SKILLS),
    skillDomains: [...DEFAULT_SKILL_DOMAINS],
    setupWizardDone: false,
    projects: [generalProject()],
    activeProjectId: GENERAL_PROJECT_ID,
  };
}
