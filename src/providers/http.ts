/**
 * Utilitaires HTTP communs aux adaptateurs : proxy CORS optionnel, délai maximum,
 * journalisation des requêtes brutes (mode debug) et normalisation des erreurs.
 */
import { log } from '../lib/logs';
import { ProviderError, type ErrorKind } from './types';

interface HttpConfig {
  proxy: string; // préfixe ajouté devant l'URL (ex. https://mon-proxy/?url=)
  timeoutMs: number;
  debug: boolean;
}

const cfg: HttpConfig = { proxy: '', timeoutMs: 120000, debug: false };

/** Mis à jour par le store quand les réglages changent. */
export function setHttpConfig(c: Partial<HttpConfig>) {
  Object.assign(cfg, c);
}

/** Masque les clés API dans les en-têtes journalisés. */
function maskHeaders(h: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) {
    out[k] = /auth|key|token/i.test(k) && v ? v.slice(0, 8) + '…' + v.slice(-4) : v;
  }
  return out;
}

function maskUrl(u: string) {
  return u.replace(/([?&]key=)[^&]+/, '$1•••');
}

export function joinUrl(base: string, path: string) {
  return base.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
}

/** Associe un statut HTTP à un type d'erreur compréhensible. */
export function kindFromStatus(status: number): ErrorKind {
  if (status === 401 || status === 403) return 'auth';
  if (status === 404) return 'notfound';
  if (status === 402 || status === 429) return 'quota';
  if (status === 400 || status === 422) return 'badrequest';
  if (status >= 500) return 'server';
  return 'unknown';
}

/** Extrait un message d'erreur lisible d'une réponse JSON d'API. */
function extractMessage(body: string): string {
  try {
    const j = JSON.parse(body);
    const e = j.error ?? j;
    if (typeof e === 'string') return e;
    return e.message || e.detail || j.message || j.detail || body.slice(0, 300);
  } catch {
    return body.slice(0, 300);
  }
}

export interface RequestOpts {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  /** Libellé pour le journal. */
  label?: string;
  timeoutMs?: number;
}

/**
 * fetch() enrichi : renvoie la Response si le statut est OK, sinon lève une ProviderError.
 */
export async function request(url: string, opts: RequestOpts = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    if (typeof opts.body === 'string' || opts.body instanceof FormData || opts.body instanceof Blob) body = opts.body as BodyInit;
    else {
      body = JSON.stringify(opts.body);
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    }
  }
  const finalUrl = cfg.proxy ? cfg.proxy + (cfg.proxy.includes('=') ? encodeURIComponent(url) : url) : url;
  const method = opts.method || (body ? 'POST' : 'GET');
  log('request', `${opts.label ? opts.label + ' — ' : ''}${method} ${maskUrl(url)}`, {
    url: maskUrl(finalUrl),
    method,
    headers: maskHeaders(headers),
    body: opts.body instanceof FormData ? '[FormData]' : opts.body,
  });

  // Délai maximum + annulation par l'utilisateur
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort('timeout'), opts.timeoutMs ?? cfg.timeoutMs);
  const onAbort = () => ctrl.abort('user');
  opts.signal?.addEventListener('abort', onAbort);

  let res: Response;
  try {
    res = await fetch(finalUrl, { method, headers, body, signal: ctrl.signal });
  } catch (e: any) {
    clearTimeout(timeout);
    opts.signal?.removeEventListener('abort', onAbort);
    if (opts.signal?.aborted) throw new ProviderError('aborted', 'Requête annulée');
    if (ctrl.signal.aborted) throw new ProviderError('network', 'Délai dépassé', undefined, `> ${(opts.timeoutMs ?? cfg.timeoutMs) / 1000}s`);
    log('error', `Réseau — ${maskUrl(url)}`, String(e?.message || e));
    // fetch lève TypeError en cas de serveur injoignable OU de blocage CORS (indiscernables côté navigateur)
    throw new ProviderError('cors', 'Serveur injoignable ou bloqué (CORS)', undefined, String(e?.message || e));
  }
  // Le délai ne s'applique qu'à l'établissement de la réponse ; le streaming peut durer plus longtemps
  clearTimeout(timeout);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    log('error', `HTTP ${res.status} — ${maskUrl(url)}`, text);
    opts.signal?.removeEventListener('abort', onAbort);
    throw new ProviderError(kindFromStatus(res.status), extractMessage(text) || res.statusText, res.status, text);
  }
  return res;
}

/** Requête renvoyant du JSON. */
export async function requestJson<T = any>(url: string, opts: RequestOpts = {}): Promise<T> {
  const res = await request(url, opts);
  const text = await res.text();
  log('response', `Réponse ${res.status} — ${maskUrl(url)}`, text.length > 20000 ? text.slice(0, 20000) + '…' : text);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ProviderError('server', 'Réponse non JSON', res.status, text.slice(0, 300));
  }
}

/**
 * Lit un flux Server-Sent Events et appelle onEvent pour chaque bloc "data:".
 */
export async function readSSE(res: Response, onEvent: (data: string, event?: string) => void, signal?: AbortSignal) {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let raw = '';
  try {
    while (true) {
      if (signal?.aborted) throw new ProviderError('aborted', 'Génération arrêtée');
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = dec.decode(value, { stream: true });
      buf += chunk;
      if (cfg.debug && raw.length < 50000) raw += chunk;
      let idx: number;
      while ((idx = buf.search(/\r?\n\r?\n/)) >= 0) {
        const block = buf.slice(0, idx);
        buf = buf.slice(idx).replace(/^\r?\n\r?\n/, '');
        let event: string | undefined;
        const datas: string[] = [];
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) datas.push(line.slice(5).replace(/^ /, ''));
        }
        if (datas.length) onEvent(datas.join('\n'), event);
      }
    }
    if (buf.trim().startsWith('data:')) onEvent(buf.trim().slice(5).trim());
  } catch (e: any) {
    if (signal?.aborted || e?.name === 'AbortError') throw new ProviderError('aborted', 'Génération arrêtée');
    throw e;
  } finally {
    if (cfg.debug) log('response', 'Flux SSE brut', raw);
  }
}

/** Lit un flux NDJSON (une ligne JSON par événement, format Ollama). */
export async function readNDJSON(res: Response, onLine: (obj: any) => void, signal?: AbortSignal) {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let raw = '';
  try {
    while (true) {
      if (signal?.aborted) throw new ProviderError('aborted', 'Génération arrêtée');
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = dec.decode(value, { stream: true });
      buf += chunk;
      if (cfg.debug && raw.length < 50000) raw += chunk;
      let idx: number;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line) onLine(JSON.parse(line));
      }
    }
    if (buf.trim()) onLine(JSON.parse(buf.trim()));
  } catch (e: any) {
    if (signal?.aborted || e?.name === 'AbortError') throw new ProviderError('aborted', 'Génération arrêtée');
    throw e;
  } finally {
    if (cfg.debug) log('response', 'Flux NDJSON brut', raw);
  }
}

/** Convertit un data URL en Blob (pour les envois multipart : édition OpenAI, téléversement ComfyUI…). */
export function dataUrlToBlob(dataUrl: string): Blob {
  const { mime, data } = splitDataUrl(dataUrl);
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Extension de fichier correspondant au type d'un data URL (png, jpg, webp…). */
export function extOf(dataUrl: string) {
  const m = splitDataUrl(dataUrl).mime;
  return m.includes('jpeg') ? 'jpg' : m.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png';
}

/** Nom de fichier propre avec la bonne extension. */
export function fileName(name: string, ext: string) {
  const base = (name || 'image').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'image';
  return `${base}.${ext}`;
}

/** Sépare un data URL en type MIME + base64. */
export function splitDataUrl(dataUrl: string) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  return { mime: m?.[1] || 'application/octet-stream', data: m?.[3] || '' };
}
