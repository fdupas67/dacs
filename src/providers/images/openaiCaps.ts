/**
 * Prise en charge du paramètre input_fidelity par les modèles GPT-Image.
 * - Connu comme pris en charge : gpt-image-1, gpt-image-1.5 (et leurs versions datées).
 * - Connu comme non pris en charge : variantes mini / nano / flare / lite, DALL·E.
 * - Modèle inconnu : non envoyé par défaut (l'utilisateur peut « essayer quand même »).
 * Ce que l'API a réellement accepté ou refusé est mémorisé par modèle (localStorage) et prime.
 */
const KEY = 'dacs:input-fidelity-support';
type Learned = Record<string, boolean>;

function read(): Learned {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

const listeners = new Set<() => void>();
export const onFidelitySupportChange = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** Mémorise le support (true) ou le refus (false) pour un modèle. */
export function learnFidelitySupport(model: string, supported: boolean) {
  const l = read();
  if (l[model] === supported) return;
  l[model] = supported;
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* stockage plein : sans conséquence */
  }
  listeners.forEach((f) => f());
}

export type FidelitySupport = 'yes' | 'no' | 'unknown';

/** Le modèle accepte-t-il input_fidelity ? (mémoire de l'API d'abord, puis liste connue) */
export function fidelitySupport(model: string): FidelitySupport {
  const m = (model || 'gpt-image-1').toLowerCase();
  const learned = read()[m];
  if (learned !== undefined) return learned ? 'yes' : 'no';
  if (/dall-e|mini|nano|flare|lite/.test(m)) return 'no';
  if (/^gpt-image-1(\.5)?(-\d{4}-\d{2}-\d{2})?$/.test(m)) return 'yes';
  return 'unknown';
}

/** L'erreur de l'API indique-t-elle que input_fidelity n'est pas accepté ? */
export function isFidelityRejection(e: any): boolean {
  return (e?.kind === 'badrequest' || e?.status === 400) && /input_fidelity/i.test(`${e?.message || ''} ${e?.detail || ''}`);
}
