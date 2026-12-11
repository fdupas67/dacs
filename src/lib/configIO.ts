/**
 * Export / import de la configuration DACS (fournisseurs, modèles, workflows ComfyUI avec leurs
 * correspondances, prompts, outils, skills et domaines, réglages du panneau Image, apparence, comportement…).
 * Les conversations et la galerie n'en font pas partie (voir « Sauvegarde complète »).
 */
import type { ProviderConfig, RefImage } from '../providers/types';
import type { Settings } from '../store/defaults';
import { dedupeProviders, mergeWithDefaults } from '../store/store';
import { download } from './util';

export const CONFIG_TYPE = 'dacs-config';

/** En-têtes qui portent un secret (Authorization, clés…) : retirés si l'on n'exporte pas les clés. */
const SECRET_HEADER = /auth|key|token|secret|cookie/i;

function stripSecrets(p: ProviderConfig): ProviderConfig {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(p.extraHeaders || {})) if (!SECRET_HEADER.test(k)) headers[k] = v;
  return { ...p, apiKey: '', extraHeaders: headers };
}

/** Ids des images de référence utilisées par la configuration (panneau Image, Studio, workflows). */
export function usedRefIds(s: Settings): string[] {
  const ids = [...(s.imageDefaults.refImageIds || []), s.imageDefaults.maskId, ...(s.promptStudio?.refImageIds || []), ...(s.promptStudio?.inspireImageIds || []), ...s.comfyWorkflows.flatMap((w) => w.refImageIds || [])];
  return [...new Set(ids.filter(Boolean))];
}

/** Construit le fichier de configuration (clés API incluses seulement si demandé, images de référence utilisées jointes). */
export function buildConfigExport(settings: Settings, includeKeys: boolean, refs: Record<string, RefImage> = {}) {
  const s = structuredClone(settings);
  if (!includeKeys) {
    s.providers = s.providers.map(stripSecrets);
    // La clé ElevenLabs n'est pas un fournisseur : retirée séparément, sinon « sans les clés » la laisse passer.
    s.voice = { ...s.voice, elevenlabsApiKey: '' };
  }
  // Dernier test : propre à la machine, inutile dans un fichier partagé
  s.providers = s.providers.map(({ lastTest: _t, ...p }) => p as ProviderConfig);
  const refImages = usedRefIds(settings).map((id) => refs[id]).filter(Boolean);
  return { app: 'dacs', type: CONFIG_TYPE, version: 3, exportedAt: new Date().toISOString(), includesKeys: includeKeys, settings: s, refImages };
}

export function exportConfig(settings: Settings, includeKeys: boolean, refs: Record<string, RefImage> = {}) {
  const date = new Date().toISOString().slice(0, 10);
  download(`dacs-configuration-${date}${includeKeys ? '-avec-cles' : ''}.json`, JSON.stringify(buildConfigExport(settings, includeKeys, refs), null, 2), 'application/json');
}

/** Lit un fichier de configuration (accepte aussi une « sauvegarde complète » qui contient des réglages). */
export function parseConfigFile(text: string): { settings: any; includesKeys: boolean; refImages: RefImage[] } {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`Fichier JSON invalide : ${(e as Error).message}`);
  }
  const settings = data?.type === CONFIG_TYPE ? data.settings : data?.settings;
  if (!settings || typeof settings !== 'object' || !Array.isArray(settings.providers)) {
    throw new Error("Ce fichier ne contient pas de configuration DACS (exportez-la avec « Exporter la configuration »).");
  }
  const includesKeys = data.includesKeys ?? settings.providers.some((p: any) => p?.apiKey);
  const refImages: RefImage[] = Array.isArray(data.refImages) ? data.refImages.filter((r: any) => r?.id && typeof r.dataUrl === 'string' && r.dataUrl.startsWith('data:image/')) : [];
  return { settings, includesKeys, refImages };
}

export interface ImportReport {
  providersAdded: number;
  providersUpdated: number;
  workflows: number;
  keysKept: number;
  skills: number;
}

/** Garde la clé (et les en-têtes secrets) actuels quand le fichier n'en contient pas. */
function keepSecrets(incoming: ProviderConfig, current: ProviderConfig | undefined): [ProviderConfig, boolean] {
  if (!current) return [incoming, false];
  let kept = false;
  const out = { ...incoming, extraHeaders: { ...(incoming.extraHeaders || {}) } };
  if (!out.apiKey && current.apiKey) {
    out.apiKey = current.apiKey;
    kept = true;
  }
  for (const [k, v] of Object.entries(current.extraHeaders || {})) if (SECRET_HEADER.test(k) && !(k in out.extraHeaders)) out.extraHeaders[k] = v;
  return [out, kept];
}

/** Même fournisseur : même id, ou même préréglage + même URL de base. */
const sameProvider = (a: ProviderConfig, b: ProviderConfig) => a.id === b.id || (a.preset === b.preset && a.kind === b.kind && a.baseUrl.replace(/\/+$/, '') === b.baseUrl.replace(/\/+$/, ''));

/**
 * Applique un fichier importé.
 *  - « replace » : la configuration du fichier remplace tout (clés API actuelles conservées si le fichier n'en a pas).
 *  - « merge » : fournisseurs, workflows, prompts, outils, skills et domaines du fichier sont ajoutés ou mis à jour ; le reste de vos réglages ne change pas.
 */
export function applyConfigImport(current: Settings, raw: any, mode: 'merge' | 'replace'): { settings: Settings; report: ImportReport } {
  const incoming = mergeWithDefaults(raw);
  const report: ImportReport = { providersAdded: 0, providersUpdated: 0, workflows: incoming.comfyWorkflows.length, keysKept: 0, skills: Array.isArray(raw?.skills) ? incoming.skills.length : 0 };

  if (mode === 'replace') {
    const providers = incoming.providers.map((p) => {
      const cur = current.providers.find((c) => sameProvider(c, p));
      const [out, kept] = keepSecrets(p, cur);
      if (kept) report.keysKept++;
      if (cur) report.providersUpdated++;
      else report.providersAdded++;
      return out;
    });
    // Fichier d'une version sans skills : on garde la bibliothèque actuelle plutôt que les exemples par défaut
    const skills = Array.isArray(raw?.skills) ? incoming.skills : current.skills;
    const skillDomains = Array.isArray(raw?.skillDomains) ? incoming.skillDomains : current.skillDomains;
    return { settings: dedupeProviders({ ...incoming, providers, skills, skillDomains, onboarded: true, setupWizardDone: true }), report };
  }

  // Fusion
  const next: Settings = structuredClone(current);
  for (const p of incoming.providers) {
    const i = next.providers.findIndex((c) => sameProvider(c, p));
    if (i >= 0) {
      const [out, kept] = keepSecrets({ ...p, id: next.providers[i].id }, next.providers[i]);
      if (kept) report.keysKept++;
      // Les modèles détectés localement sont gardés si le fichier n'en a pas
      next.providers[i] = { ...next.providers[i], ...out, models: out.models?.length ? out.models : next.providers[i].models };
      report.providersUpdated++;
    } else {
      next.providers.push(p);
      report.providersAdded++;
    }
  }
  const upsert = <T extends { id: string }>(list: T[], add: T[]) => {
    const out = [...list];
    for (const x of add) {
      const i = out.findIndex((y) => y.id === x.id);
      if (i >= 0) out[i] = x;
      else out.push(x);
    }
    return out;
  };
  next.comfyWorkflows = upsert(next.comfyWorkflows, incoming.comfyWorkflows);
  next.prompts = upsert(next.prompts, incoming.prompts);
  next.customTools = upsert(next.customTools, incoming.customTools);
  // Skills et domaines : seulement si le fichier en contient (anciens fichiers : rien ne change)
  if (Array.isArray(raw?.skills)) next.skills = upsert(next.skills, incoming.skills);
  if (Array.isArray(raw?.skillDomains)) next.skillDomains = [...new Set([...next.skillDomains, ...incoming.skillDomains])];
  next.folders = [...new Set([...next.folders, ...incoming.folders])];
  next.modelOverrides = { ...incoming.modelOverrides, ...next.modelOverrides };
  return { settings: dedupeProviders(next), report };
}
