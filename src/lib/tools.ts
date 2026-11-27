/**
 * Outils (function calling) : outils intégrés exécutés localement dans le navigateur
 * et outils personnalisés dont la réponse est simulée (gabarit défini dans les réglages).
 */
import type { ToolCall, ToolDef } from '../providers/types';

export const BUILTIN_TOOLS: ToolDef[] = [
  {
    id: 'get_current_time',
    name: 'get_current_time',
    description: "Renvoie la date et l'heure actuelles, éventuellement dans un fuseau horaire.",
    parameters: { type: 'object', properties: { timezone: { type: 'string', description: 'Fuseau IANA, ex. Europe/Paris' } } },
    builtin: true,
  },
  {
    id: 'calculator',
    name: 'calculator',
    description: 'Évalue une expression mathématique (+ - * / ^ % parenthèses, sqrt, sin, cos, log, pi…).',
    parameters: { type: 'object', properties: { expression: { type: 'string', description: 'Expression, ex. (2+3)*4^2' } }, required: ['expression'] },
    builtin: true,
  },
  {
    id: 'random_number',
    name: 'random_number',
    description: 'Tire un nombre entier aléatoire entre min et max inclus.',
    parameters: { type: 'object', properties: { min: { type: 'number' }, max: { type: 'number' } }, required: ['min', 'max'] },
    builtin: true,
  },
];

/** Évaluateur mathématique sûr (sans eval) : analyse descendante récursive. */
export function evaluate(expr: string): number {
  const src = expr.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '.');
  let i = 0;
  const fns: Record<string, (x: number) => number> = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, abs: Math.abs, exp: Math.exp, round: Math.round, floor: Math.floor, ceil: Math.ceil };
  const consts: Record<string, number> = { pi: Math.PI, e: Math.E };
  const peek = () => src[i];
  function expr0(): number {
    let v = term();
    while (peek() === '+' || peek() === '-') v = src[i++] === '+' ? v + term() : v - term();
    return v;
  }
  function term(): number {
    let v = factor();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = src[i++];
      const r = factor();
      v = op === '*' ? v * r : op === '/' ? v / r : v % r;
    }
    return v;
  }
  function factor(): number {
    const b = unary();
    if (peek() === '^') {
      i++;
      return Math.pow(b, factor());
    }
    return b;
  }
  function unary(): number {
    if (peek() === '-') {
      i++;
      return -unary();
    }
    if (peek() === '+') {
      i++;
      return unary();
    }
    return primary();
  }
  function primary(): number {
    if (peek() === '(') {
      i++;
      const v = expr0();
      if (src[i++] !== ')') throw new Error('Parenthèse manquante');
      return v;
    }
    const num = /^\d+(\.\d+)?(e[-+]?\d+)?/i.exec(src.slice(i));
    if (num) {
      i += num[0].length;
      return parseFloat(num[0]);
    }
    const id = /^[a-z]+/i.exec(src.slice(i));
    if (id) {
      i += id[0].length;
      const name = id[0].toLowerCase();
      if (name in consts) return consts[name];
      if (name in fns) {
        if (src[i++] !== '(') throw new Error(`"(" attendu après ${name}`);
        const v = expr0();
        if (src[i++] !== ')') throw new Error('Parenthèse manquante');
        return fns[name](v);
      }
      throw new Error(`Fonction inconnue : ${name}`);
    }
    throw new Error(`Caractère inattendu à la position ${i + 1}`);
  }
  const v = expr0();
  if (i < src.length) throw new Error(`Caractère inattendu : ${src[i]}`);
  return v;
}

/** Exécute un appel d'outil et renvoie le résultat (texte JSON). */
export function runTool(call: ToolCall, defs: ToolDef[]): string {
  let args: any = {};
  try {
    args = JSON.parse(call.arguments || '{}');
  } catch {
    return JSON.stringify({ error: 'Arguments JSON invalides', raw: call.arguments });
  }
  try {
    switch (call.name) {
      case 'get_current_time': {
        const tz = args.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
        const now = new Date();
        return JSON.stringify({ iso: now.toISOString(), local: now.toLocaleString('fr-FR', { timeZone: tz, dateStyle: 'full', timeStyle: 'long' }), timezone: tz });
      }
      case 'calculator':
        return JSON.stringify({ expression: args.expression, result: evaluate(String(args.expression ?? '')) });
      case 'random_number': {
        const min = Math.ceil(Number(args.min ?? 0));
        const max = Math.floor(Number(args.max ?? 100));
        return JSON.stringify({ result: Math.floor(Math.random() * (max - min + 1)) + min });
      }
    }
    const def = defs.find((d) => d.name === call.name);
    if (!def) return JSON.stringify({ error: `Outil inconnu : ${call.name}` });
    const tpl = def.mockResponse || '{"result": "ok", "args": {{args}}}';
    return tpl.replace(/\{\{args\}\}/g, JSON.stringify(args)).replace(/\{\{(\w+)\}\}/g, (_, k) => (args[k] !== undefined ? String(args[k]) : ''));
  } catch (e) {
    return JSON.stringify({ error: (e as Error).message });
  }
}
