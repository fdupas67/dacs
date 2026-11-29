/**
 * Chargement des modèles Ollama en mémoire :
 *  - isModelLoaded : demande à Ollama (GET /api/ps) si le modèle est déjà chargé ;
 *  - schedulePreload : précharge en arrière-plan le modèle qu'on vient de choisir, pendant que
 *    l'utilisateur écrit son message (POST /api/generate sans prompt, la méthode documentée).
 * Le préchargement attend un court instant (l'utilisateur peut changer d'avis : seul le dernier choix
 * est chargé), ne fait rien si le modèle est déjà chargé et n'envoie jamais deux fois la même demande.
 */
import { joinUrl, request, requestJson } from '../providers/http';
import type { ProviderConfig } from '../providers/types';
import { log } from './logs';

const headersOf = (p: ProviderConfig) => ({ ...(p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {}), ...p.extraHeaders });
const keyOf = (p: ProviderConfig, model: string) => `${p.baseUrl.replace(/\/+$/, '')}|${model}`;

/** Modèles « :cloud » d'Ollama : exécutés à distance, rien à charger localement. */
export const isCloudModel = (model: string) => /[:-]cloud$/i.test(model);

/** Préchargements en cours (clé → contrôleur d'annulation). */
const inflight = new Map<string, AbortController>();
let timer: ReturnType<typeof setTimeout> | undefined;
let pendingKey = '';

/** Un préchargement de ce modèle est-il en cours ? */
export function isPreloading(p: ProviderConfig, model: string) {
  return inflight.has(keyOf(p, model));
}

/** Le modèle est-il chargé en mémoire ? null si Ollama ne répond pas à la question. */
export async function isModelLoaded(p: ProviderConfig, model: string, signal?: AbortSignal): Promise<boolean | null> {
  try {
    const j = await requestJson(joinUrl(p.baseUrl, '/api/ps'), { headers: headersOf(p), label: 'Ollama ps', signal, timeoutMs: 5000 });
    const list: any[] = j?.models || [];
    return list.some((m) => m?.name === model || m?.model === model);
  } catch {
    return null;
  }
}

/** Un message part tout de suite : le préchargement encore en attente devient inutile (l'envoi charge le modèle). */
export function cancelScheduledPreload() {
  clearTimeout(timer);
  pendingKey = '';
}

/** Précharge (après un court délai) le modèle choisi ; annule la demande précédente si on change d'avis. */
export function schedulePreload(p: ProviderConfig | undefined, model: string | undefined, delayMs = 800) {
  clearTimeout(timer);
  if (!p || !model || p.adapter !== 'ollama' || !p.enabled || isCloudModel(model)) {
    pendingKey = '';
    return;
  }
  const key = keyOf(p, model);
  pendingKey = key;
  // Un autre modèle était en train d'être préchargé : on abandonne cette demande devenue inutile
  for (const [k, ctrl] of inflight) if (k !== key) (ctrl.abort(), inflight.delete(k));
  if (inflight.has(key)) return;
  timer = setTimeout(async () => {
    if (pendingKey !== key || inflight.has(key)) return;
    const ctrl = new AbortController();
    inflight.set(key, ctrl);
    try {
      const loaded = await isModelLoaded(p, model, ctrl.signal);
      if (loaded !== false || ctrl.signal.aborted) return; // déjà chargé (ou Ollama injoignable) : rien à faire
      log('info', `Préchargement du modèle Ollama « ${model} »`);
      await request(joinUrl(p.baseUrl, '/api/generate'), { body: { model, prompt: '', stream: false }, headers: headersOf(p), label: 'Ollama préchargement', signal: ctrl.signal, timeoutMs: 600000 });
    } catch {
      /* annulé ou refusé : l'envoi du message chargera le modèle normalement */
    } finally {
      if (inflight.get(key) === ctrl) inflight.delete(key);
    }
  }, delayMs);
}
