import { create } from 'zustand';

/** Entrée du journal (requêtes brutes, réponses, erreurs). */
export interface LogEntry {
  id: number;
  at: number;
  level: 'info' | 'request' | 'response' | 'error';
  title: string;
  /** Détail brut (URL, en-têtes masqués, corps JSON). */
  detail?: string;
}

interface LogState {
  entries: LogEntry[];
  add: (e: Omit<LogEntry, 'id' | 'at'>) => void;
  clear: () => void;
}

let counter = 0;
const MAX = 500;

/** Journal en mémoire (les 500 dernières entrées), consultable dans Réglages > Avancé. */
export const useLogs = create<LogState>((set) => ({
  entries: [],
  add: (e) => set((s) => ({ entries: [...s.entries.slice(-(MAX - 1)), { ...e, id: ++counter, at: Date.now() }] })),
  clear: () => set({ entries: [] }),
}));

export const log = (level: LogEntry['level'], title: string, detail?: unknown) =>
  useLogs.getState().add({
    level,
    title,
    detail: detail === undefined ? undefined : typeof detail === 'string' ? detail : safeJson(detail),
  });

/** JSON lisible en tronquant les données binaires (images base64). */
export function safeJson(v: unknown): string {
  try {
    return JSON.stringify(
      v,
      (_k, val) => {
        if (typeof val === 'string' && val.length > 600 && /^(data:|[A-Za-z0-9+/=]{600})/.test(val)) {
          return val.slice(0, 60) + `… [${val.length} caractères]`;
        }
        return val;
      },
      2,
    );
  } catch {
    return String(v);
  }
}
