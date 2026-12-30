/**
 * État global (zustand). Réglages → localStorage ; conversations et galerie → IndexedDB.
 */
import { create } from 'zustand';
import { enrichModel } from '../providers/catalog';
import { setHttpConfig } from '../providers/http';
import { sizeFromDims } from '../providers/images/sizes';
import { presetOf } from '../providers/presets';
import { chatAdapterOf, imageAdapterOf, providerFromPreset, videoAdapterOf } from '../providers/registry';
import type { Conversation, GalleryFolder, GalleryImage, GalleryVideo, GenParams, ModelInfo, Project, PromptItem, ProviderConfig, RefCategory, RefImage } from '../providers/types';
import { makeRef, parseRef } from '../providers/types';
import { idb, storageEstimate } from '../lib/db';
import { collectGarbage, dehydrateConversation, dehydrateGalleryImage, forgetDataUrl, hasInlineImages, hydrateConversation, isImageRef } from '../lib/imageStore';
import { endOrder, migrateGalleryRecords, migrateVideoRecords, startOrder, type FolderView } from '../lib/galleryModel';
import { workflowKind } from '../providers/images/comfyWorkflow';
import { refreshStorage, setStorageSource } from '../lib/storageMeter';
import { GENERAL_PROJECT_ID, generalProject } from '../lib/projects';
import { log } from '../lib/logs';
import { migrateSkillVersions } from '../lib/skills';
import { APP_VERSION } from '../config/app-info';
import { uid } from '../lib/util';
import { clampChatWidth, DEFAULT_PROMPTS, defaultSettings, SEEDED_PROMPT_IDS, type Settings } from './defaults';

const SETTINGS_KEY = 'dacs:settings';
/** Ancienne clé (avant le renommage en DACS) : relue une fois pour ne rien perdre. */
const LEGACY_SETTINGS_KEY = 'studio-ia:settings';
/** Copie dédiée de la bibliothèque de skills et des domaines (relue si la sauvegarde complète l'a perdue). */
const SKILLS_KEY = 'dacs:skills';
/** Copie de secours des skills prise avant la migration des versions (v0.8) ; supprimable après vérification. */
export const SKILLS_BACKUP_KEY = 'dacs:skills-backup-v0.8';

/** Premier lancement : aucune configuration enregistrée dans ce navigateur (ouvre l'assistant). */
export const FIRST_LAUNCH = (() => {
  try {
    return !localStorage.getItem(SETTINGS_KEY) && !localStorage.getItem(LEGACY_SETTINGS_KEY) && !localStorage.getItem('dacs:providers');
  } catch {
    return false;
  }
})();

export type View = 'chat' | 'image' | 'video' | 'studio' | 'skills' | 'bdalbum' | 'storyboard' | 'compare' | 'settings' | 'help';
export type SettingsTab = 'providers' | 'models' | 'prompts' | 'reflib' | 'tools' | 'appearance' | 'behavior' | 'voice' | 'security' | 'data' | 'advanced' | 'about';

export interface Toast {
  id: string;
  kind: 'info' | 'success' | 'error';
  text: string;
}

interface State {
  loaded: boolean;
  settings: Settings;
  conversations: Record<string, Conversation>;
  activeId: string | null;
  view: View;
  settingsTab: SettingsTab;
  sidebarOpen: boolean;
  paramsOpen: boolean;
  streaming: Record<string, AbortController>;
  /**
   * Galerie : fiches légères (l'image n'y est qu'une référence « dacs-img: », relue à la demande ;
   * la grille affiche des miniatures).
   */
  gallery: GalleryImage[];
  /** Dossiers de la galerie. */
  folders: GalleryFolder[];
  /** Vidéos rattachées aux images (sans leur fichier, relu à la lecture). */
  videos: GalleryVideo[];
  /** Dossier ouvert dans la galerie (les nouvelles images y sont rangées). */
  galleryView: FolderView;
  /** Bibliothèque d'images de référence (IndexedDB), par id. */
  refImages: Record<string, RefImage>;
  toasts: Toast[];
  confirmState: { text: string; resolve: (ok: boolean) => void; danger?: boolean } | null;
  promptState: { title: string; value: string; resolve: (v: string | null) => void } | null;
  modelPickerFor: 'global' | 'conversation' | null;
  searchFocus: number;
  /** Assistant de configuration ouvert. */
  wizardOpen: boolean;
  /** Skill à ouvrir dans l'éditeur de la bibliothèque (depuis le chat). */
  skillEdit: string | null;
  /** Message à faire défiler/surligner à l'ouverture du chat (depuis un résultat de recherche de l'historique). */
  scrollToMessageId: string | null;
  /** Terme recherché associé (pour localiser le passage exact dans le message, pas juste le message entier). */
  scrollToQuery: string | null;

  setView: (v: View, tab?: SettingsTab) => void;
  set: (p: Partial<State>) => void;
  updateSettings: (fn: (s: Settings) => void) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  confirm: (text: string, danger?: boolean) => Promise<boolean>;
  ask: (title: string, value?: string) => Promise<string | null>;

  // Fournisseurs
  updateProvider: (id: string, patch: Partial<ProviderConfig>) => void;
  addProvider: (p: ProviderConfig) => void;
  removeProvider: (id: string) => void;
  refreshModels: (id: string, silent?: boolean) => Promise<void>;
  testProvider: (id: string) => Promise<void>;

  // Conversations
  newConversation: (opts?: Partial<Conversation>) => string;
  updateConversation: (id: string, fn: (c: Conversation) => void) => void;
  deleteConversation: (id: string) => Promise<void>;
  selectConversation: (id: string | null, scrollToMessageId?: string, scrollToQuery?: string) => void;

  // Galerie
  addImages: (imgs: GalleryImage[]) => void;
  removeImage: (id: string) => void;
  updateImage: (id: string, patch: Partial<GalleryImage>) => void;
  addRefImage: (dataUrl: string, name: string, category?: RefCategory) => string;
  deleteRefImage: (id: string) => void;
  /** Renomme / recatégorise une image de référence (sans toucher aux endroits qui l'utilisent). */
  updateRefImage: (id: string, patch: Partial<Pick<RefImage, 'name' | 'category'>>) => void;
  /** Supprime une image de référence partout où elle est utilisée (réglages par défaut, Studio, ComfyUI, Storyboard), puis la bibliothèque. */
  removeRefImageEverywhere: (id: string) => void;

  // Projets
  /** Change le projet actif (filtre la galerie/vidéos/références et reçoit les nouveaux éléments). */
  setActiveProject: (id: string) => void;
  /** Crée un projet et renvoie son id. */
  addProject: (name: string) => string;
  /** Renomme un projet. */
  renameProject: (id: string, name: string) => void;
  /** Supprime un projet (sauf « Général ») : son contenu est réaffecté au projet « Général ». */
  deleteProject: (id: string) => Promise<void>;
  /** Déplace une image de référence vers un projet (ou « common » = partagée partout). */
  setRefProject: (id: string, projectId: string) => void;
}

/**
 * Fiche dédiée aux réglages saisis pour chaque fournisseur (URL de base, clé API, en-têtes,
 * activé/désactivé…). Petite et écrite à chaque modification : même si la sauvegarde complète
 * des réglages échoue (stockage plein), ces valeurs ne sont jamais perdues.
 */
const PROVIDERS_KEY = 'dacs:providers';
const USER_FIELDS = ['name', 'baseUrl', 'apiKey', 'extraHeaders', 'enabled', 'category', 'customModels', 'freeOnly', 'editedAt', 'selectedModels'] as const;
type ProviderUserConfig = Pick<ProviderConfig, 'id' | 'preset' | 'kind' | 'adapter'> & Partial<Pick<ProviderConfig, (typeof USER_FIELDS)[number]>>;

function userConfigOf(p: ProviderConfig): ProviderUserConfig {
  const out: any = { id: p.id, preset: p.preset, kind: p.kind, adapter: p.adapter };
  for (const k of USER_FIELDS) if (p[k] !== undefined) out[k] = p[k];
  return out;
}

/** Correspondance ancien id → id conservé après fusion de doublons (pour les conversations). */
export const providerAliases: Record<string, string> = {};

/** Degré de personnalisation par l'utilisateur (sert à choisir quelle entrée garder). */
function customisation(p: ProviderConfig): number {
  const pr = presetOf(p.preset);
  let score = 0;
  if (pr && p.baseUrl !== pr.baseUrl) score += 4;
  if (p.apiKey) score += 4;
  if (Object.keys(p.extraHeaders || {}).length) score += 2;
  if (p.customModels?.length) score += 1;
  return score;
}

/**
 * Fusionne les fournisseurs en double (même préréglage, sauf le générique « OpenAI-compatible »
 * qui peut légitimement exister plusieurs fois avec des URL différentes) : on garde l'entrée
 * modifiée le plus récemment, sinon la plus personnalisée.
 */
export function dedupeProviders(s: Settings): Settings {
  const kept: ProviderConfig[] = [];
  for (const p of s.providers) {
    const twin = p.preset !== 'openai-compat' ? kept.find((k) => k.preset === p.preset && k.kind === p.kind) : undefined;
    if (!twin) {
      kept.push(p);
      continue;
    }
    const pe = p.editedAt || 0;
    const te = twin.editedAt || 0;
    const better = pe !== te ? (pe > te ? p : twin) : customisation(p) > customisation(twin) ? p : twin;
    const merged = better === p ? twin : p;
    if (better === p) kept[kept.indexOf(twin)] = p;
    providerAliases[merged.id] = better.id;
    log('info', `Fournisseur en double fusionné : ${merged.name} (${merged.id}) → ${better.id}`);
  }
  if (kept.length === s.providers.length) return s;
  const remap = (ref: string) => {
    const i = ref.indexOf('::');
    const pid = i < 0 ? ref : ref.slice(0, i);
    return providerAliases[pid] ? providerAliases[pid] + ref.slice(pid.length) : ref;
  };
  return { ...s, providers: kept, imageProvider: providerAliases[s.imageProvider] || s.imageProvider, defaultModel: remap(s.defaultModel) };
}

/** Copie dédiée des workflows ComfyUI importés (avec leurs correspondances prompt / graine). */
const WORKFLOWS_KEY = 'dacs:comfy-workflows';
/** Copie dédiée des prompts et personas : les protège d'une saturation de `dacs:settings`. */
const PROMPTS_KEY = 'dacs:prompts';

/** Bibliothèque de prompts : ajoute une seule fois les prompts par défaut introduits après coup (sans ressusciter ceux qu'on a supprimés). */
function seedPrompts(s: any, def: Settings): { prompts: PromptItem[]; seededPromptIds: string[] } {
  const prompts: PromptItem[] = [...(Array.isArray(s.prompts) ? s.prompts : def.prompts)];
  const seeded = new Set<string>(Array.isArray(s.seededPromptIds) ? s.seededPromptIds : []);
  for (const id of SEEDED_PROMPT_IDS) {
    if (seeded.has(id)) continue;
    seeded.add(id);
    const d = DEFAULT_PROMPTS.find((x) => x.id === id);
    if (d && !prompts.some((x) => x.id === id)) prompts.push(structuredClone(d));
  }
  return { prompts, seededPromptIds: [...seeded] };
}

/**
 * Complète une configuration (sauvegardée ou importée) avec les valeurs par défaut, pour accepter
 * les réglages ajoutés dans une version ultérieure. Les valeurs fournies priment toujours.
 */
export function mergeWithDefaults(s: any): Settings {
  const def = defaultSettings();
  if (!s || typeof s !== 'object') return def;
  return {
    ...def,
    ...s,
    providers: Array.isArray(s.providers) ? s.providers.map((p: any): ProviderConfig => ({ extraHeaders: {}, customModels: [], models: [], enabled: true, apiKey: '', ...p })) : def.providers,
    defaultParams: { ...def.defaultParams, ...s.defaultParams, sendFlags: { ...def.defaultParams.sendFlags, ...s.defaultParams?.sendFlags } },
    imageDefaults: {
      ...def.imageDefaults,
      ...s.imageDefaults,
      // Anciennes sauvegardes sans « size » : on la déduit de la largeur/hauteur enregistrées
      size: s.imageDefaults?.size || (s.imageDefaults?.width ? sizeFromDims(s.imageDefaults.width, s.imageDefaults.height) : def.imageDefaults.size),
    },
    // Vidéo (v0.10) : fusion douce, les anciennes configurations sans ces champs restent valides
    videoProvider: s.videoProvider ?? '',
    videoDefaults: { ...def.videoDefaults, ...s.videoDefaults },
    // Largeur du fil : valeur enregistrée conservée (même au-delà de 1600 px), seulement ramenée dans les bornes
    appearance: { ...def.appearance, ...s.appearance, chatWidth: clampChatWidth(s.appearance?.chatWidth ?? def.appearance.chatWidth), favoriteThemes: Array.isArray(s.appearance?.favoriteThemes) ? s.appearance.favoriteThemes : def.appearance.favoriteThemes },
    behavior: { ...def.behavior, ...s.behavior },
    voice: { ...def.voice, ...s.voice },
    advanced: { ...def.advanced, ...s.advanced },
    modelOverrides: { ...(s.modelOverrides || {}) },
    ...seedPrompts(s, def),
    customTools: Array.isArray(s.customTools) ? s.customTools : def.customTools,
    comfyWorkflows: Array.isArray(s.comfyWorkflows) ? s.comfyWorkflows : [],
    promptStudio: { ...def.promptStudio, ...(s.promptStudio || {}) },
    folders: Array.isArray(s.folders) ? s.folders : def.folders,
    bdAlbum: {
      title: typeof s.bdAlbum?.title === 'string' ? s.bdAlbum.title : def.bdAlbum.title,
      imageIds: Array.isArray(s.bdAlbum?.imageIds) ? s.bdAlbum.imageIds.filter((x: any) => typeof x === 'string') : def.bdAlbum.imageIds,
      pageNumbers: { ...def.bdAlbum.pageNumbers, ...(s.bdAlbum?.pageNumbers || {}) },
    },
    storyboard: {
      personnageIds: Array.isArray(s.storyboard?.personnageIds) ? s.storyboard.personnageIds.filter((x: any) => typeof x === 'string') : def.storyboard.personnageIds,
      lieuIds: Array.isArray(s.storyboard?.lieuIds) ? s.storyboard.lieuIds.filter((x: any) => typeof x === 'string') : def.storyboard.lieuIds,
      objetIds: Array.isArray(s.storyboard?.objetIds) ? s.storyboard.objetIds.filter((x: any) => typeof x === 'string') : def.storyboard.objetIds,
      prompt: typeof s.storyboard?.prompt === 'string' ? s.storyboard.prompt : def.storyboard.prompt,
    },
    skills: Array.isArray(s.skills) ? s.skills.filter((x: any) => x && x.id) : def.skills,
    skillDomains: Array.isArray(s.skillDomains) ? s.skillDomains.filter((x: any) => typeof x === 'string') : def.skillDomains,
    setupWizardDone: !!s.setupWizardDone,
    ...mergeProjects(s, def),
  };
}

/** Fusion douce des projets : « Général » toujours présent, projet actif pointant vers un projet réel. */
function mergeProjects(s: any, def: Settings): { projects: Project[]; activeProjectId: string } {
  const raw: Project[] = Array.isArray(s.projects) ? s.projects.filter((p: any) => p && typeof p.id === 'string' && typeof p.name === 'string') : [];
  const projects = raw.some((p) => p.id === GENERAL_PROJECT_ID) ? raw : [generalProject(), ...raw];
  const active = typeof s.activeProjectId === 'string' && projects.some((p) => p.id === s.activeProjectId) ? s.activeProjectId : GENERAL_PROJECT_ID;
  return { projects, activeProjectId: active };
}

function loadSettings(): Settings {
  const def = defaultSettings();
  let settings: Settings = def;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY) ?? localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (raw) settings = mergeWithDefaults(JSON.parse(raw));
  } catch {
    settings = def;
  }
  // Workflows ComfyUI : copie dédiée (ils sont volumineux) si la sauvegarde complète les a perdus
  try {
    const rawW = localStorage.getItem(WORKFLOWS_KEY);
    if (rawW) {
      const saved: Settings['comfyWorkflows'] = JSON.parse(rawW);
      const ids = new Set(settings.comfyWorkflows.map((w) => w.id));
      settings = { ...settings, comfyWorkflows: [...settings.comfyWorkflows, ...saved.filter((w) => w && !ids.has(w.id))] };
    }
  } catch {
    /* copie illisible : on garde les réglages */
  }
  // Skills : copie dédiée, utile si la sauvegarde complète a échoué (stockage plein)
  try {
    const rawS = localStorage.getItem(SKILLS_KEY);
    if (rawS) {
      const saved: { skills?: Settings['skills']; domains?: string[]; at?: number } = JSON.parse(rawS);
      const ids = new Set(settings.skills.map((x) => x.id));
      const extra = (saved.skills || []).filter((x) => x?.id && !ids.has(x.id));
      if (extra.length) settings = { ...settings, skills: [...settings.skills, ...extra] };
      const doms = (saved.domains || []).filter((d) => typeof d === 'string' && !settings.skillDomains.includes(d));
      if (doms.length) settings = { ...settings, skillDomains: [...settings.skillDomains, ...doms] };
    }
  } catch {
    /* copie illisible : on garde les réglages */
  }
  // Versions des skills (v0.8) : copie de secours d'abord, puis version 1.0, auteur et date pour les
  // skills qui n'en ont pas encore (rien d'autre ne change ; sans copie possible, on attend)
  try {
    const mig = migrateSkillVersions(settings.skills);
    if (mig.changed) {
      if (!localStorage.getItem(SKILLS_BACKUP_KEY)) localStorage.setItem(SKILLS_BACKUP_KEY, JSON.stringify({ at: Date.now(), appVersion: APP_VERSION, skills: settings.skills, domains: settings.skillDomains }));
      settings = { ...settings, skills: mig.skills };
    }
  } catch {
    /* copie de secours impossible (stockage plein) : migration reportée, les skills restent tels quels */
  }
  // Les valeurs saisies pour chaque fournisseur priment toujours sur les valeurs par défaut
  try {
    const rawP = localStorage.getItem(PROVIDERS_KEY);
    if (rawP) {
      const saved: ProviderUserConfig[] = JSON.parse(rawP);
      const providers = settings.providers.map((p) => {
        const u = saved.find((x) => x.id === p.id);
        return u ? { ...p, ...u } : p;
      });
      // Présent dans la fiche mais absent des réglages (sauvegarde complète échouée) : on le recrée
      for (const u of saved) {
        if (!providers.some((p) => p.id === u.id) && presetOf(u.preset)) providers.push({ ...providerFromPreset(u.preset), ...u, models: [] } as ProviderConfig);
      }
      settings = { ...settings, providers };
    }
  } catch {
    /* fiche illisible : on garde les réglages */
  }
  // Prompts et personas : copie dédiée relue si la sauvegarde complète les a perdus (stockage plein).
  // On réintègre ceux qui manquent dans les réglages, et on complète les ids « semés ».
  try {
    const rawPr = localStorage.getItem(PROMPTS_KEY);
    if (rawPr) {
      const saved: { prompts?: PromptItem[]; seededPromptIds?: string[] } = JSON.parse(rawPr);
      const ids = new Set(settings.prompts.map((x) => x.id));
      const extra = (saved.prompts || []).filter((x) => x?.id && !ids.has(x.id));
      if (extra.length) settings = { ...settings, prompts: [...settings.prompts, ...extra] };
      const seeds = new Set([...(settings.seededPromptIds || []), ...(saved.seededPromptIds || [])]);
      settings = { ...settings, seededPromptIds: [...seeds] };
    }
  } catch {
    /* copie illisible : on garde les réglages */
  }
  // Workflows ComfyUI : déduire le type (image / vidéo) de ceux qui n'en ont pas encore, pour les
  // séparer entre le fournisseur Images et le fournisseur Vidéo (un workflow vidéo n'apparaît plus côté image).
  if (settings.comfyWorkflows.some((w) => !w.kind)) {
    settings = { ...settings, comfyWorkflows: settings.comfyWorkflows.map((w) => (w.kind ? w : { ...w, kind: workflowKind(w.graph) })) };
  }
  return dedupeProviders(settings);
}

const dirty = new Set<string>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const { conversations } = useStore.getState();
    const ids = [...dirty];
    dirty.clear();
    for (const id of ids) {
      const c = conversations[id];
      try {
        // Images enregistrées à part (Blob) ; la conversation ne garde que leurs références
        if (c) await idb.set('conversations', id, await dehydrateConversation(c, reportStorageError));
      } catch (e) {
        log('error', 'Sauvegarde IndexedDB impossible', String(e));
        reportStorageError(e);
      }
    }
    scheduleImageCleanup();
  }, 400);
}

/** Écriture refusée par le navigateur (stockage plein…) : message clair, au plus une fois toutes les 30 s. */
let lastStorageWarning = 0;
export function reportStorageError(e: unknown) {
  log('error', 'Stockage du navigateur : écriture refusée', String((e as any)?.message || e));
  if (Date.now() - lastStorageWarning < 30000) return;
  lastStorageWarning = Date.now();
  const full = /quota|space|full|plein/i.test(String((e as any)?.name || '') + String((e as any)?.message || ''));
  useStore
    .getState()
    .toast(
      full
        ? "Stockage du navigateur plein : la dernière image ou conversation n'a pas pu être enregistrée. Elle reste affichée pour cette session ; exportez une sauvegarde puis libérez de la place (Réglages → Données)."
        : "Le navigateur a refusé d'enregistrer des données (images ou conversation). Elles restent affichées pour cette session ; exportez une sauvegarde par précaution (Réglages → Données).",
      'error',
    );
}

/** Avertit (une fois par session) quand l'espace de stockage du site est presque plein. */
let quotaChecked = 0;
async function checkQuota() {
  if (Date.now() - quotaChecked < 60000) return;
  quotaChecked = Date.now();
  const est = await storageEstimate();
  if (est && est.quota && est.usage / est.quota > 0.9) {
    useStore.getState().toast(`Stockage du navigateur presque plein (${Math.round((100 * est.usage) / est.quota)} %). Exportez une sauvegarde et supprimez des images ou conversations inutiles (Réglages → Données).`, 'error');
  }
}

/**
 * Nettoyage des fichiers d'images orphelins (image ou conversation supprimée). Jamais avant la fin
 * du chargement initial, pour ne rien effacer qui ne serait pas encore relu.
 */
let hydrated = false;
let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
export function scheduleImageCleanup(delay = 4000) {
  if (!hydrated) return;
  clearTimeout(cleanupTimer);
  cleanupTimer = setTimeout(async () => {
    const { conversations, gallery } = useStore.getState();
    const inUse: string[] = [];
    for (const c of Object.values(conversations)) for (const m of c.messages) if (m.images) inUse.push(...m.images);
    for (const g of gallery) inUse.push(g.dataUrl);
    try {
      const n = await collectGarbage(inUse);
      if (n) log('info', `${n} fichier(s) d'image orphelin(s) supprimé(s) du stockage`);
    } catch (e) {
      log('error', "Nettoyage des images impossible", String(e));
    }
  }, delay);
}

/**
 * Enregistre une fiche de galerie (image stockée à part). Une fois le fichier enregistré, la fiche
 * en mémoire ne garde que sa référence : l'image complète n'occupe plus la mémoire.
 */
export async function saveGalleryImage(g: GalleryImage) {
  try {
    const stored = await dehydrateGalleryImage(g, reportStorageError);
    await idb.set('gallery', g.id, stored);
    if (stored.dataUrl !== g.dataUrl && isImageRef(stored.dataUrl)) {
      useStore.setState((s) => ({ gallery: s.gallery.map((x) => (x.id === g.id && x.dataUrl === g.dataUrl ? { ...x, dataUrl: stored.dataUrl } : x)) }));
      forgetDataUrl(g.dataUrl);
    }
    checkQuota();
    refreshStorage();
  } catch (e) {
    log('error', 'Galerie : sauvegarde impossible', String(e));
    reportStorageError(e);
  }
}

export const useStore = create<State>((set, get) => ({
  loaded: false,
  settings: loadSettings(),
  conversations: {},
  activeId: null,
  view: 'chat',
  settingsTab: 'providers',
  sidebarOpen: typeof window !== 'undefined' ? window.innerWidth > 900 : true,
  paramsOpen: false,
  streaming: {},
  gallery: [],
  folders: [],
  videos: [],
  galleryView: 'all',
  refImages: {},
  toasts: [],
  confirmState: null,
  promptState: null,
  modelPickerFor: null,
  searchFocus: 0,
  wizardOpen: false,
  skillEdit: null,
  scrollToMessageId: null,
  scrollToQuery: null,

  setView: (v, tab) => set((s) => ({ view: v, settingsTab: tab || s.settingsTab, sidebarOpen: window.innerWidth <= 900 ? false : s.sidebarOpen })),
  set: (p) => set(p),

  updateSettings: (fn) =>
    set((s) => {
      const next = structuredClone(s.settings);
      fn(next);
      return { settings: next };
    }),

  toast: (text, kind = 'info') => {
    const id = uid();
    set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 7000 : 3500);
  },

  confirm: (text, danger) =>
    new Promise((resolve) => {
      set({ confirmState: { text, danger, resolve: (ok) => (set({ confirmState: null }), resolve(ok)) } });
    }),

  ask: (title, value = '') =>
    new Promise((resolve) => {
      set({ promptState: { title, value, resolve: (v) => (set({ promptState: null }), resolve(v)) } });
    }),

  updateProvider: (id, patch) =>
    get().updateSettings((s) => {
      const p = s.providers.find((x) => x.id === id);
      if (!p) return;
      Object.assign(p, patch);
      // Une modification saisie par l'utilisateur est horodatée (sert à départager les doublons)
      if (USER_FIELDS.some((k) => k !== 'editedAt' && k in patch)) p.editedAt = Date.now();
    }),
  addProvider: (p) => get().updateSettings((s) => void s.providers.push(p)),
  removeProvider: (id) =>
    get().updateSettings((s) => {
      s.providers = s.providers.filter((p) => p.id !== id);
      if (s.imageProvider === id) s.imageProvider = '';
      if (s.videoProvider === id) s.videoProvider = '';
    }),

  refreshModels: async (id, silent) => {
    const p = get().settings.providers.find((x) => x.id === id);
    if (!p) return;
    try {
      const models = p.kind === 'chat' ? await chatAdapterOf(p).listModels(p) : p.kind === 'video' ? await videoAdapterOf(p).listModels(p) : await imageAdapterOf(p).listModels(p);
      get().updateProvider(id, { models, lastRefresh: Date.now() });
      if (!silent) get().toast(`${p.name} : ${models.length} modèle(s) détecté(s)`, 'success');
    } catch (e: any) {
      log('error', `Liste des modèles — ${p.name}`, e?.message);
      if (!silent) get().toast(describeError(e, p), 'error');
      throw e;
    }
  },

  testProvider: async (id) => {
    const p = get().settings.providers.find((x) => x.id === id);
    if (!p) return;
    try {
      const msg = p.kind === 'chat' ? await chatAdapterOf(p).test(p) : p.kind === 'video' ? await videoAdapterOf(p).test(p) : await imageAdapterOf(p).test(p);
      get().updateProvider(id, { lastTest: { ok: true, message: msg, at: Date.now() } });
      get().toast(`${p.name} : ${msg}`, 'success');
      get().refreshModels(id, true).catch(() => {});
    } catch (e: any) {
      const msg = describeError(e, p);
      get().updateProvider(id, { lastTest: { ok: false, message: msg, at: Date.now() } });
      get().toast(msg, 'error');
    }
  },

  newConversation: (opts = {}) => {
    const s = get().settings;
    const id = uid();
    const conv: Conversation = {
      id,
      title: 'Nouvelle conversation',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pinned: false,
      folder: '',
      tags: [],
      model: s.defaultModel,
      params: structuredClone(s.defaultParams),
      messages: [],
      ...opts,
    };
    dirty.add(id);
    set((st) => ({ conversations: { ...st.conversations, [id]: conv }, activeId: id, view: 'chat', sidebarOpen: window.innerWidth <= 900 ? false : st.sidebarOpen }));
    scheduleSave();
    return id;
  },

  updateConversation: (id, fn) => {
    set((st) => {
      const c = st.conversations[id];
      if (!c) return {};
      const next = { ...c, messages: [...c.messages], params: { ...c.params }, tags: [...c.tags] };
      fn(next);
      return { conversations: { ...st.conversations, [id]: next } };
    });
    dirty.add(id);
    scheduleSave();
  },

  deleteConversation: async (id) => {
    get().streaming[id]?.abort();
    set((st) => {
      const { [id]: _, ...rest } = st.conversations;
      return { conversations: rest, activeId: st.activeId === id ? null : st.activeId };
    });
    await idb.del('conversations', id);
    // Ses images disparaissent aussi du stockage (sauf celles encore dans la galerie ou ailleurs)
    scheduleImageCleanup(500);
  },

  selectConversation: (id, scrollToMessageId, scrollToQuery) => set((st) => ({ activeId: id, view: 'chat', sidebarOpen: window.innerWidth <= 900 ? false : st.sidebarOpen, scrollToMessageId: scrollToMessageId ?? null, scrollToQuery: scrollToMessageId ? scrollToQuery ?? null : null })),

  addImages: (imgs) => {
    // Champs de la galerie de projet : à la racine en tête (comme avant), ou à la fin du dossier
    // précisé (ordre storyboard) ; sans tags ni vidéos
    const cur = get().gallery;
    const active = get().settings.activeProjectId;
    const ready = imgs.map((g, i) => {
      const folderId = g.folderId ?? null;
      const order = typeof g.order === 'number' ? g.order : folderId ? endOrder(cur, folderId) + i : startOrder(cur, null) - (imgs.length - 1 - i);
      return { ...g, folderId, order, tags: g.tags || [], videoIds: g.videoIds || [], projectId: g.projectId || active };
    });
    set((s) => ({ gallery: [...ready, ...s.gallery] }));
    ready.forEach((i) => saveGalleryImage(i));
  },
  removeImage: (id) => {
    set((s) => ({ gallery: s.gallery.filter((g) => g.id !== id) }));
    idb.del('gallery', id).catch(() => {});
    scheduleImageCleanup(500);
    refreshStorage();
  },
  /** Ajoute une image à la bibliothèque de références (IndexedDB) et renvoie son id. */
  addRefImage: (dataUrl, name, category) => {
    const r: RefImage = { id: 'ref-' + uid(), name: name || 'référence', dataUrl, createdAt: Date.now(), projectId: get().settings.activeProjectId, ...(category ? { category } : {}) };
    set((s) => ({ refImages: { ...s.refImages, [r.id]: r } }));
    idb.set('refimages', r.id, r).catch((e) => log('error', 'Images de référence : sauvegarde impossible', String(e)));
    return r.id;
  },
  /** Supprime une image de la bibliothèque si plus aucun réglage ne l'utilise. */
  deleteRefImage: (id) => {
    const st = get().settings;
    const used =
      st.imageDefaults.refImageIds?.includes(id) ||
      st.imageDefaults.maskId === id ||
      st.promptStudio.refImageIds?.includes(id) ||
      st.promptStudio.inspireImageIds?.includes(id) ||
      st.comfyWorkflows.some((w) => w.refImageIds?.includes(id)) ||
      st.storyboard.personnageIds.includes(id) ||
      st.storyboard.lieuIds.includes(id) ||
      st.storyboard.objetIds.includes(id);
    if (used) return;
    set((s) => {
      const { [id]: _, ...rest } = s.refImages;
      return { refImages: rest };
    });
    idb.del('refimages', id).catch(() => {});
  },
  /** Renomme / recatégorise une image de référence (sans toucher aux endroits qui l'utilisent). */
  updateRefImage: (id, patch) => {
    set((s) => {
      const r = s.refImages[id];
      if (!r) return {};
      const next = { ...r, ...patch };
      idb.set('refimages', id, next).catch(() => {});
      return { refImages: { ...s.refImages, [id]: next } };
    });
  },
  /** Retire l'id de tous les réglages qui pourraient le référencer, puis supprime l'image de la bibliothèque. */
  removeRefImageEverywhere: (id) => {
    get().updateSettings((st) => {
      st.imageDefaults.refImageIds = (st.imageDefaults.refImageIds || []).filter((x) => x !== id);
      if (st.imageDefaults.maskId === id) st.imageDefaults.maskId = '';
      st.videoDefaults.refImageIds = (st.videoDefaults.refImageIds || []).filter((x) => x !== id);
      st.promptStudio.refImageIds = (st.promptStudio.refImageIds || []).filter((x) => x !== id);
      st.promptStudio.inspireImageIds = (st.promptStudio.inspireImageIds || []).filter((x) => x !== id);
      st.comfyWorkflows.forEach((w) => {
        if (w.refImageIds) w.refImageIds = w.refImageIds.filter((x) => x !== id);
      });
      st.storyboard.personnageIds = st.storyboard.personnageIds.filter((x) => x !== id);
      st.storyboard.lieuIds = st.storyboard.lieuIds.filter((x) => x !== id);
      st.storyboard.objetIds = st.storyboard.objetIds.filter((x) => x !== id);
    });
    set((s) => {
      const { [id]: _, ...rest } = s.refImages;
      return { refImages: rest };
    });
    idb.del('refimages', id).catch(() => {});
  },
  /** Modifie une image de la galerie (ex. marquer une paire prompt + image comme sauvegardée). */
  updateImage: (id, patch) => {
    let updated: GalleryImage | undefined;
    set((s) => ({ gallery: s.gallery.map((g) => (g.id === id ? (updated = { ...g, ...patch }) : g)) }));
    if (updated) saveGalleryImage(updated);
  },

  // ---- Projets ----
  setActiveProject: (id) => {
    if (!get().settings.projects.some((p) => p.id === id)) return;
    get().updateSettings((st) => void (st.activeProjectId = id));
  },
  addProject: (name) => {
    const id = 'proj-' + uid();
    const project: Project = { id, name: name.trim() || 'Projet', createdAt: Date.now() };
    get().updateSettings((st) => {
      st.projects.push(project);
      st.activeProjectId = id;
    });
    return id;
  },
  renameProject: (id, name) => {
    const clean = name.trim();
    if (!clean) return;
    get().updateSettings((st) => {
      const p = st.projects.find((x) => x.id === id);
      if (p) p.name = clean;
    });
  },
  deleteProject: async (id) => {
    if (id === GENERAL_PROJECT_ID) return;
    // Réaffecte tout le contenu du projet au projet « Général » (galerie, dossiers, vidéos, références)
    const st = get();
    const galChanged = st.gallery.filter((g) => g.projectId === id);
    const folChanged = st.folders.filter((f) => f.projectId === id);
    const vidChanged = st.videos.filter((v) => v.projectId === id);
    const refChanged = Object.values(st.refImages).filter((r) => r.projectId === id);
    set((s) => ({
      gallery: s.gallery.map((g) => (g.projectId === id ? { ...g, projectId: GENERAL_PROJECT_ID } : g)),
      folders: s.folders.map((f) => (f.projectId === id ? { ...f, projectId: GENERAL_PROJECT_ID } : f)),
      videos: s.videos.map((v) => (v.projectId === id ? { ...v, projectId: GENERAL_PROJECT_ID } : v)),
      refImages: Object.fromEntries(Object.entries(s.refImages).map(([k, r]) => [k, r.projectId === id ? { ...r, projectId: GENERAL_PROJECT_ID } : r])),
    }));
    // Persistance IndexedDB : galerie et dossiers et références réécrits ; les vidéos relisent leur blob avant d'être réécrites
    for (const g of galChanged) await saveGalleryImage({ ...g, projectId: GENERAL_PROJECT_ID }).catch(() => {});
    if (folChanged.length) await idb.batch(folChanged.map((f) => ({ store: 'folders' as const, key: f.id, value: { ...f, projectId: GENERAL_PROJECT_ID } }))).catch(() => {});
    for (const r of refChanged) await idb.set('refimages', r.id, { ...r, projectId: GENERAL_PROJECT_ID }).catch(() => {});
    for (const v of vidChanged) {
      const rec = await idb.get<GalleryVideo>('videos', v.id).catch(() => undefined);
      if (rec) await idb.set('videos', v.id, { ...rec, projectId: GENERAL_PROJECT_ID }).catch(() => {});
    }
    get().updateSettings((s2) => {
      s2.projects = s2.projects.filter((p) => p.id !== id);
      if (s2.activeProjectId === id) s2.activeProjectId = GENERAL_PROJECT_ID;
    });
  },
  setRefProject: (id, projectId) => {
    set((s) => {
      const r = s.refImages[id];
      if (!r) return {};
      const next = { ...r, projectId };
      idb.set('refimages', id, next).catch(() => {});
      return { refImages: { ...s.refImages, [id]: next } };
    });
  },
}));

// Indicateur de stockage : images de la galerie et vidéos (tailles)
setStorageSource(() => {
  const st = useStore.getState();
  return { imageRefs: st.gallery.map((g) => g.dataUrl), videoBytes: st.videos.reduce((n, v) => n + (v.size || 0), 0) };
});

/** Chargement initial depuis IndexedDB. */
export async function hydrate() {
  try {
    const convs = await idb.all<Conversation>('conversations');
    const galleryRaw = (await idb.all<GalleryImage>('gallery')).filter((g) => g && g.id && typeof g.dataUrl === 'string');
    const folders = (await idb.all<GalleryFolder>('folders').catch(() => [] as GalleryFolder[])).filter((f) => f && f.id);
    // Vidéos : seules les informations restent en mémoire, le fichier est relu à la lecture
    const videosRaw = (await idb.all<GalleryVideo>('videos').catch(() => [] as GalleryVideo[])).filter((v) => v && v.id).map(({ blob, ...v }) => ({ ...v, size: v.size ?? blob?.size ?? 0 }));
    const refs = await idb.all<RefImage>('refimages').catch(() => [] as RefImage[]);
    const refImages: Record<string, RefImage> = {};
    for (const r of refs) if (r?.id) refImages[r.id] = r;
    const map: Record<string, Conversation> = {};
    const toMigrate: string[] = [];
    for (const raw of convs) {
      // Ancien format (images en ligne dans la conversation) : migré vers le stockage des fichiers
      if (hasInlineImages(raw)) toMigrate.push(raw.id);
      const c = await hydrateConversation(raw);
      // Conversation qui utilisait un fournisseur en double fusionné : on la rattache à celui conservé
      const pid = c.model ? c.model.split('::')[0] : '';
      if (pid && providerAliases[pid]) {
        c.model = providerAliases[pid] + c.model.slice(pid.length);
        dirty.add(c.id);
      }
      map[c.id] = c;
    }
    // Galerie de projet : champs ajoutés (dossier, ordre, tags, vidéos) sans toucher aux autres ; idempotent
    const { records: gallery, changed } = migrateGalleryRecords(galleryRaw);
    // Image rangée dans un dossier qui n'existe plus : elle revient dans « Non classées » (jamais invisible)
    const folderIds = new Set(folders.map((f) => f.id));
    gallery.forEach((g, i) => {
      if (g.folderId && !folderIds.has(g.folderId)) {
        gallery[i] = { ...g, folderId: null };
        changed.add(g.id);
      }
    });
    // Vidéos autonomes (v0.10) : les anciennes vidéos rattachées prennent le dossier de leur image
    // (sinon la racine) et un ordre ; aucune n'est supprimée. Dossier disparu : retour à la racine.
    const { records: videos, changed: videosChanged } = migrateVideoRecords(videosRaw, gallery);
    videos.forEach((v, i) => {
      if (v.folderId && !folderIds.has(v.folderId)) {
        videos[i] = { ...v, folderId: null };
        videosChanged.add(v.id);
      }
    });
    const galleryOld = gallery.filter((g) => g.dataUrl.startsWith('data:'));
    gallery.sort((a, b) => b.createdAt - a.createdAt);
    useStore.setState({ conversations: map, gallery, folders, videos, refImages, loaded: true });
    hydrated = true;
    if (changed.size) {
      log('info', `Galerie : ${changed.size} fiche(s) complétée(s) (dossier, ordre, tags)`);
      // Écrit par lots ; une fiche encore en ancien format est réécrite par saveGalleryImage ci-dessous
      const toWrite = gallery.filter((g) => changed.has(g.id) && !g.dataUrl.startsWith('data:'));
      for (let i = 0; i < toWrite.length; i += 200) await idb.batch(toWrite.slice(i, i + 200).map((g) => ({ store: 'gallery' as const, key: g.id, value: g }))).catch((e) => log('error', 'Galerie : migration non enregistrée', String(e)));
    }
    if (videosChanged.size) {
      log('info', `Galerie : ${videosChanged.size} vidéo(s) rangée(s) comme éléments autonomes`);
      // Le fichier vidéo est relu et réécrit avec sa fiche complétée (rien d'autre ne change)
      for (const v of videos) {
        if (!videosChanged.has(v.id)) continue;
        const rec = await idb.get<GalleryVideo>('videos', v.id).catch(() => undefined);
        if (rec) await idb.set('videos', v.id, { ...rec, folderId: v.folderId, order: v.order, tags: v.tags }).catch((e) => log('error', 'Vidéos : migration non enregistrée', String(e)));
      }
    }
    // Migration (premier lancement de la nouvelle version) : chaque image est réenregistrée comme
    // fichier, puis la fiche ne garde que sa référence ; en cas d'échec, l'ancienne fiche reste intacte
    if (toMigrate.length || galleryOld.length) {
      log('info', `Migration des images : ${toMigrate.length} conversation(s), ${galleryOld.length} image(s) de galerie`);
      toMigrate.forEach((id) => dirty.add(id));
      for (const g of galleryOld) await saveGalleryImage(g);
    }
    if (dirty.size) scheduleSave();
    scheduleImageCleanup(8000);
    refreshStorage(1500);
    // Demande au navigateur de ne pas effacer ces données en cas de manque de place (si possible)
    navigator.storage?.persist?.().catch(() => {});
  } catch (e) {
    log('error', 'IndexedDB indisponible', String(e));
    useStore.setState({ loaded: true });
  }
}

// Sauvegarde des réglages + configuration HTTP à chaque changement
let lastSettings: Settings | null = null;
/** Sauvegarde : d'abord la fiche des fournisseurs, puis les réglages complets (repli sans les listes de modèles si le stockage est plein). */
export function persistSettings(settings: Settings) {
  try {
    localStorage.setItem(PROVIDERS_KEY, JSON.stringify(settings.providers.map(userConfigOf)));
  } catch (e) {
    log('error', 'Réglages des fournisseurs non sauvegardés', String(e));
  }
  try {
    localStorage.setItem(SKILLS_KEY, JSON.stringify({ skills: settings.skills || [], domains: settings.skillDomains || [] }));
  } catch (e) {
    log('error', 'Skills non sauvegardés (stockage plein ?)', String(e));
  }
  try {
    localStorage.setItem(WORKFLOWS_KEY, JSON.stringify(settings.comfyWorkflows || []));
  } catch (e) {
    log('error', 'Workflows ComfyUI non sauvegardés (stockage plein ?)', String(e));
  }
  // Copie dédiée des prompts et personas : les protège même si le bloc de réglages sature
  try {
    localStorage.setItem(PROMPTS_KEY, JSON.stringify({ prompts: settings.prompts || [], seededPromptIds: settings.seededPromptIds || [] }));
  } catch (e) {
    log('error', 'Prompts non sauvegardés (stockage plein ?)', String(e));
  }
  // Bloc de réglages SANS les workflows ComfyUI : ils sont volumineux et ont leur propre copie
  // (`dacs:comfy-workflows`), relue au démarrage. Cela allège fortement `dacs:settings`.
  const lean = { ...settings, comfyWorkflows: [] as Settings['comfyWorkflows'] };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(lean));
  } catch {
    // Stockage plein : on retente sans les listes de modèles détectés (elles se rechargent toutes seules)
    const lighter = { ...lean, providers: settings.providers.map((p) => ({ ...p, models: [] })) };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(lighter));
      log('info', 'Réglages sauvegardés sans les listes de modèles (stockage presque plein)');
    } catch (e3) {
      log('error', 'localStorage plein : réglages non sauvegardés', String(e3));
    }
  }
}

useStore.subscribe((s) => {
  if (s.settings === lastSettings) return;
  lastSettings = s.settings;
  persistSettings(s.settings);
  setHttpConfig({ proxy: s.settings.advanced.proxy, timeoutMs: s.settings.advanced.timeoutSec * 1000, debug: s.settings.advanced.debug });
});
setHttpConfig({ proxy: useStore.getState().settings.advanced.proxy, timeoutMs: useStore.getState().settings.advanced.timeoutSec * 1000, debug: useStore.getState().settings.advanced.debug });
// Écrit tout de suite la version chargée (doublons fusionnés) et refait une sauvegarde en quittant la page
persistSettings(useStore.getState().settings);
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => persistSettings(useStore.getState().settings));

export function markAllDirty() {
  Object.keys(useStore.getState().conversations).forEach((id) => dirty.add(id));
  scheduleSave();
}

/** Conseil propre au fournisseur réellement testé quand le navigateur ne peut pas le joindre (serveur arrêté / CORS). */
export function corsHint(p?: ProviderConfig): string {
  if (!p) return "Vérifiez l'URL, que le serveur est lancé et qu'il autorise les requêtes venant de cette page (CORS).";
  const url = p.baseUrl;
  switch (p.preset) {
    case 'ollama':
      return `Vérifiez qu'Ollama est lancé sur ${url} et qu'il autorise cette page : variable d'environnement OLLAMA_ORIGINS=* puis redémarrez Ollama.`;
    case 'comfyui':
      return `Vérifiez que ComfyUI est lancé sur ${url} (port 8188 par défaut, 8000 pour ComfyUI Desktop) et démarrez-le avec l'option --enable-cors-header (ex. python main.py --enable-cors-header "*"). Avec ComfyUI Desktop, activez l'en-tête CORS dans ses réglages serveur.`;
    case 'a1111':
      return `Vérifiez que la WebUI Stable Diffusion est lancée sur ${url} avec les options --api --cors-allow-origins=* (Automatic1111 / Forge).`;
    case 'lmstudio':
      return `Vérifiez que le serveur LM Studio est démarré sur ${url} (onglet Developer → Start Server) et que l'option « Enable CORS » est cochée.`;
    case 'llamacpp':
      return `Vérifiez que llama-server tourne sur ${url} (options --host et --port) ; l'URL doit se terminer par /v1.`;
    case 'openai-compat':
      return `Vérifiez que le serveur répond sur ${url} et qu'il autorise les requêtes du navigateur (CORS, ex. vLLM : --allowed-origins '["*"]').`;
    case 'mock':
    case 'mock-image':
      return 'Le mode démo ne nécessite aucun serveur.';
    default:
      return `Le navigateur n'a pas pu joindre ${p.name} (${url}). Vérifiez votre connexion et l'URL ; si ce fournisseur refuse les appels directs depuis un navigateur, utilisez un proxy de confiance (Réglages → Avancé → Préfixe de proxy CORS).`;
  }
}

/** Conseil ajouté quand l'API refuse le nombre de tokens demandé (modèle plus limité que le plafond de son fournisseur). */
function tokenLimitHint(raw: string): string {
  return /max[_ ]?(completion_|output_)?tokens|maxOutputTokens|num_predict|too many tokens|maximum (number of )?(output )?tokens|tokens? (limit|exceed)/i.test(raw)
    ? ' → Ce modèle accepte moins de tokens de réponse que le plafond de son fournisseur : baissez « Tokens max (réponse) » dans les paramètres de génération de la conversation (bouton en haut à droite du chat), puis renvoyez le message.'
    : '';
}

/** Message d'erreur clair selon le type d'erreur et le fournisseur concerné (s'il est connu). */
export function describeError(e: any, provider?: ProviderConfig): string {
  const kind = e?.kind;
  const raw = e?.message || String(e);
  const local = !!provider && (provider.category === 'local' || ['a1111', 'comfyui'].includes(provider.preset));
  const who = provider ? `${provider.name} : ` : '';
  switch (kind) {
    case 'auth':
      return `${who}clé API invalide ou refusée (${e.status ?? ''}). Vérifiez la clé dans Réglages → Fournisseurs. Détail : ${raw}`;
    case 'notfound':
      return local
        ? `${who}adresse introuvable (404) sur ${provider!.baseUrl}. Vérifiez l'URL de base (et le nom du modèle ou du checkpoint). Détail : ${raw}`
        : `${who}modèle ou adresse introuvable (404). Le modèle est peut-être indisponible ou mal orthographié. Détail : ${raw}`;
    case 'quota':
      return `Quota dépassé ou limite de débit atteinte (${e.status ?? ''}). Patientez ou vérifiez votre crédit. Détail : ${raw}`;
    case 'cors':
      return `${provider ? provider.name + ' injoignable' : 'Serveur injoignable'} ou requête bloquée par le navigateur (CORS). ${corsHint(provider)} Détail : ${e.detail || raw}`;
    case 'network':
      return `Problème réseau : ${raw} ${e.detail || ''}`;
    case 'badrequest':
      // Message du fournisseur en premier : c'est lui qui dit quelle valeur (taille, qualité…) est refusée
      // Le conseil taille/qualité ne vaut que pour les API d'images en ligne (OpenAI, Imagen, Flux)
      return `${provider ? provider.name : "L'API"} a refusé la requête : ${raw}${provider && ['openai-images', 'imagen', 'gemini-image', 'flux-bfl'].includes(provider.adapter) ? ' (vérifiez la taille, la qualité ou les autres paramètres choisis).' : ''}${tokenLimitHint(raw)}`;
    case 'server':
      // Sans code HTTP, c'est une erreur rapportée par le fournisseur lui-même (ex. rendu ComfyUI) : on l'affiche telle quelle
      return e.status ? `Erreur du serveur du fournisseur (${e.status}). Réessayez plus tard. Détail : ${raw}` : `${who}${raw}`;
    case 'aborted':
      return 'Génération arrêtée.';
    default:
      return raw + tokenLimitHint(raw);
  }
}

// ——— Sélecteurs de modèles ———

/** Tous les modèles de chat des fournisseurs activés (avec modèles manuels et surcharges). */
export function allChatModels(s: Settings): ModelInfo[] {
  const out: ModelInfo[] = [];
  for (const p of s.providers) {
    if (!p.enabled || p.kind !== 'chat') continue;
    const ids = new Set(p.models.map((m) => m.id));
    // Modèles cochés dans l'assistant de configuration (les modèles ajoutés à la main restent visibles)
    const keep = p.selectedModels?.length ? new Set(p.selectedModels) : null;
    const list = keep ? p.models.filter((m) => keep.has(m.id)) : [...p.models];
    for (const id of p.customModels) if (!ids.has(id)) list.push(enrichModel({ id, providerId: p.id }, { local: p.category === 'local' }));
    for (const m of list) out.push(applyOverride(s, m));
  }
  return out;
}

export function applyOverride(s: Settings, m: ModelInfo): ModelInfo {
  const o = s.modelOverrides[makeRef(m.providerId, m.id)];
  if (!o) return m;
  return {
    ...m,
    name: o.alias || m.name,
    contextLength: o.contextLength ?? m.contextLength,
    pricing: o.pricing ?? m.pricing,
    capabilities: { ...m.capabilities, ...(o.capabilities || {}) } as ModelInfo['capabilities'],
  };
}

/** Résout une référence "fournisseur::modèle" (même si la liste n'a pas encore été chargée). */
export function resolveModel(s: Settings, ref: string): { provider?: ProviderConfig; model?: ModelInfo } {
  if (!ref) return {};
  const { providerId, modelId } = parseRef(ref);
  const provider = s.providers.find((p) => p.id === providerId);
  if (!provider) return {};
  const found = provider.models.find((m) => m.id === modelId);
  const model = applyOverride(s, found || enrichModel({ id: modelId, providerId }, { local: provider.category === 'local' }));
  return { provider, model };
}

export const effectiveModelRef = (s: Settings, c?: Conversation | null) => c?.model || s.defaultModel;

export function effectiveParams(s: Settings, c?: Conversation | null): GenParams {
  return c?.params || s.defaultParams;
}
