/**
 * Internationalisation minimale : le texte français sert de clé ; le dictionnaire anglais
 * fournit la traduction. Les variables s'écrivent {nom}.
 */
import { useStore } from '../store/store';
import { EN } from './en';

type Vars = Record<string, string | number>;

function fill(s: string, vars?: Vars) {
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`)) : s;
}

export function tr(fr: string, vars?: Vars): string {
  const lang = useStore.getState().settings.behavior.language;
  return fill(lang === 'en' ? EN[fr] ?? fr : fr, vars);
}

/** Hook : se met à jour quand la langue change. */
export function useT() {
  const lang = useStore((s) => s.settings.behavior.language);
  return (fr: string, vars?: Vars) => fill(lang === 'en' ? EN[fr] ?? fr : fr, vars);
}
