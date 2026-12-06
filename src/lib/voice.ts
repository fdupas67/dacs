/**
 * Reconnaissance et synthèse vocales (Web Speech API, intégrée au navigateur — aucune clé, aucun
 * service tiers). Deux briques indépendantes :
 *  - Reconnaissance : micro → texte, pour dicter un message dans le Composer.
 *  - Synthèse : texte → voix, pour lire les réponses de l'IA.
 * Compatibilité : bonne sur Chrome/Edge (desktop et Android) pour les deux ; sur Safari/iOS la
 * synthèse fonctionne mais la reconnaissance est absente ou limitée — on le détecte et on prévient
 * plutôt que d'échouer silencieusement.
 */

// Les navigateurs qui la supportent exposent encore cette API sous son nom préfixé « webkit ».
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;
interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
}

function recognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function supportsRecognition(): boolean {
  return !!recognitionCtor();
}

export function supportsSynthesis(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export interface RecognitionHandle {
  stop(): void;
}

/**
 * Démarre l'écoute du micro. `onChunk` reçoit le texte reconnu au fur et à mesure (résultats
 * provisoires ET définitifs) : au composant d'appelant de décider quoi en faire (ici, remplacer
 * un aperçu en direct par le texte final). `onEnd` est appelé une seule fois, à l'arrêt (manuel,
 * silence détecté, ou erreur) — jamais pendant l'écoute.
 */
export function startRecognition(
  lang: string,
  onChunk: (text: string, isFinal: boolean) => void,
  onEnd: (error?: string) => void,
): RecognitionHandle | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  let ended = false;
  const finish = (error?: string) => {
    if (ended) return;
    ended = true;
    onEnd(error);
  };
  rec.onresult = (e: any) => {
    let finalText = '';
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    if (finalText) onChunk(finalText, true);
    if (interim) onChunk(interim, false);
  };
  rec.onerror = (e: any) => finish(e?.error || 'unknown');
  rec.onend = () => finish();
  try {
    rec.start();
  } catch {
    return null;
  }
  return {
    stop() {
      try {
        rec.stop();
      } catch {
        /* déjà arrêté */
      }
    },
  };
}

/** Liste des voix disponibles, en attendant leur chargement asynchrone si besoin (Chrome). */
export function getVoicesAsync(): Promise<SpeechSynthesisVoice[]> {
  if (!supportsSynthesis()) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const onChange = () => {
      window.speechSynthesis.removeEventListener('voiceschanged', onChange);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener('voiceschanged', onChange);
    // Filet de sécurité : certains navigateurs ne déclenchent jamais l'évènement.
    setTimeout(() => resolve(window.speechSynthesis.getVoices()), 1000);
  });
}

/**
 * Nettoie un texte Markdown pour la lecture à voix haute : retire les blocs de code (trop bruyants
 * à l'oral), les symboles de mise en forme, les liens (garde le texte visible) et les images.
 */
export function stripMarkdownForSpeech(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' Bloc de code non lu. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~#>]+/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SpeakOptions {
  voiceURI?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  lang?: string;
  onEnd?: () => void;
}

/** Lit un texte à voix haute. Annule toute lecture en cours avant de démarrer la nouvelle. */
export function speak(text: string, opts: SpeakOptions = {}): void {
  speakToken++; // invalide toute requête vocale cloud en attente (réponse qui arriverait après coup)
  if (!supportsSynthesis()) return;
  window.speechSynthesis.cancel();
  const clean = stripMarkdownForSpeech(text);
  if (!clean) return;
  const u = new SpeechSynthesisUtterance(clean);
  if (opts.lang) u.lang = opts.lang;
  u.rate = opts.rate ?? 1;
  u.pitch = opts.pitch ?? 1;
  u.volume = opts.volume ?? 1;
  if (opts.voiceURI) {
    const v = window.speechSynthesis.getVoices().find((x) => x.voiceURI === opts.voiceURI);
    if (v) u.voice = v;
  }
  if (opts.onEnd) u.onend = opts.onEnd;
  window.speechSynthesis.speak(u);
}

// --- Voix cloud (OpenAI, ElevenLabs) -----------------------------------------------------------
// Qualité nettement supérieure aux voix du navigateur, au prix d'un appel réseau (et d'une clé API).
// Un seul <audio> à la fois est gardé en mémoire pour pouvoir l'arrêter depuis stopSpeaking().

let cloudAudio: HTMLAudioElement | null = null;
// Prévient le composant qui a lancé la lecture en cours quand elle est coupée par autre chose
// qu'un `onended`/`onerror` normal (ex. une autre lecture démarrée par-dessus) — sans ça, le
// bouton « lecture » du message précédent restait bloqué en état « en cours » indéfiniment.
let cloudStopNotify: (() => void) | null = null;
// Incrémenté à chaque nouvelle demande de lecture (cloud ou navigateur) et à chaque arrêt
// manuel : permet d'ignorer la réponse d'un appel réseau devenu obsolète (l'utilisateur a changé
// d'avis pendant l'attente) plutôt que de jouer un audio qui ne correspond plus à rien à l'écran.
let speakToken = 0;

function stopCloudAudio(): void {
  if (!cloudAudio) return;
  try {
    cloudAudio.pause();
    cloudAudio.removeAttribute('src');
  } catch {
    /* déjà arrêté */
  }
  cloudAudio = null;
  const notify = cloudStopNotify;
  cloudStopNotify = null;
  notify?.();
}

export interface CloudSpeakOptions {
  rate?: number;
  volume?: number;
  /** Appelé dès que la lecture démarre réellement (utile pour sortir d'un état "chargement"). */
  onStart?: () => void;
  onEnd?: () => void;
  /** Message d'erreur lisible, déjà traduit en français (clé manquante, réseau, API, etc.). */
  onError?: (message: string) => void;
}

async function playAudioBlob(blob: Blob, opts: CloudSpeakOptions): Promise<void> {
  if (supportsSynthesis()) window.speechSynthesis.cancel();
  stopCloudAudio(); // coupe une éventuelle lecture en cours et prévient son appelant
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.playbackRate = opts.rate ?? 1;
  audio.volume = Math.min(1, Math.max(0, opts.volume ?? 1));
  cloudAudio = audio;
  cloudStopNotify = () => opts.onEnd?.();
  const cleanup = () => {
    URL.revokeObjectURL(url);
    if (cloudAudio === audio) cloudAudio = null;
    cloudStopNotify = null;
  };
  audio.onended = () => {
    cleanup();
    opts.onEnd?.();
  };
  audio.onerror = () => {
    cleanup();
    opts.onError?.('Lecture audio impossible.');
  };
  try {
    await audio.play();
    opts.onStart?.();
  } catch {
    cleanup();
    opts.onError?.('Lecture audio bloquée par le navigateur.');
  }
}

/** Voix intégrées au modèle gpt-4o-mini-tts d'OpenAI (API /v1/audio/speech). */
export const OPENAI_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'marin', 'cedar', 'nova', 'onyx', 'sage', 'shimmer', 'verse'];

/** Lit un texte via l'API OpenAI Text-to-Speech (réutilise la clé du fournisseur OpenAI déjà configuré). */
export async function speakOpenAI(text: string, apiKey: string, voiceName: string, opts: CloudSpeakOptions = {}): Promise<void> {
  const clean = stripMarkdownForSpeech(text);
  if (!clean) return;
  if (!apiKey) {
    opts.onError?.('Clé API OpenAI manquante : configurez le fournisseur OpenAI dans Réglages → Fournisseurs.');
    return;
  }
  const myToken = ++speakToken; // marque cette demande comme « la plus récente »
  try {
    const res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini-tts', voice: voiceName || 'alloy', input: clean, response_format: 'mp3' }),
    });
    // Une lecture plus récente (nouveau clic, autre message, arrêt manuel) a pris le relais
    // pendant l'attente réseau : on abandonne silencieusement cette réponse devenue obsolète.
    if (myToken !== speakToken) return;
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      opts.onError?.(`OpenAI (voix) : erreur ${res.status}. ${detail.slice(0, 200)}`);
      return;
    }
    const blob = await res.blob();
    if (myToken !== speakToken) return;
    await playAudioBlob(blob, opts);
  } catch (e: any) {
    if (myToken !== speakToken) return;
    opts.onError?.(`OpenAI (voix) injoignable : ${e?.message || e}`);
  }
}

export interface ElevenLabsVoice {
  voiceId: string;
  name: string;
}

/** Liste les voix disponibles sur le compte ElevenLabs de l'utilisateur (GET /v1/voices). */
export async function fetchElevenLabsVoices(apiKey: string): Promise<ElevenLabsVoice[]> {
  const res = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': apiKey } });
  if (!res.ok) throw new Error(`Erreur ${res.status}`);
  const data = await res.json();
  const voices = Array.isArray(data?.voices) ? data.voices : [];
  return voices.map((v: any) => ({ voiceId: v.voice_id, name: v.name }));
}

/** Lit un texte via l'API ElevenLabs Text-to-Speech (voix choisie, modèle multilingue par défaut). */
export async function speakElevenLabs(text: string, apiKey: string, voiceId: string, opts: CloudSpeakOptions = {}): Promise<void> {
  const clean = stripMarkdownForSpeech(text);
  if (!clean) return;
  if (!apiKey) {
    opts.onError?.('Clé API ElevenLabs manquante : renseignez-la dans Réglages → Voix.');
    return;
  }
  if (!voiceId) {
    opts.onError?.('Aucune voix ElevenLabs sélectionnée : choisissez-en une dans Réglages → Voix.');
    return;
  }
  const myToken = ++speakToken;
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, model_id: 'eleven_multilingual_v2' }),
    });
    if (myToken !== speakToken) return;
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      opts.onError?.(`ElevenLabs : erreur ${res.status}. ${detail.slice(0, 200)}`);
      return;
    }
    const blob = await res.blob();
    if (myToken !== speakToken) return;
    await playAudioBlob(blob, opts);
  } catch (e: any) {
    if (myToken !== speakToken) return;
    opts.onError?.(`ElevenLabs injoignable : ${e?.message || e}`);
  }
}

export function stopSpeaking(): void {
  speakToken++; // invalide toute requête cloud en attente
  if (supportsSynthesis()) window.speechSynthesis.cancel();
  stopCloudAudio();
}

export function isSpeaking(): boolean {
  return (supportsSynthesis() && window.speechSynthesis.speaking) || !!cloudAudio;
}
