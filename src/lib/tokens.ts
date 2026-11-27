/**
 * Estimation des tokens et des coûts (avant envoi). Les vrais chiffres viennent de l'API après la réponse
 * quand le fournisseur les renvoie ; sinon l'estimation est conservée (marquée "≈").
 */
import type { Attachment, Message, ModelInfo } from '../providers/types';

/** Heuristique : ~4 caractères par token en anglais, ~3,5 en français/code, + coût des images. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const words = text.trim().split(/\s+/).length;
  const chars = text.length;
  return Math.max(1, Math.round(chars / 3.6 * 0.7 + words * 1.3 * 0.3));
}

export function attachmentTokens(a: Attachment): number {
  if (a.kind === 'image') return 765; // ordre de grandeur d'une image en vision
  return estimateTokens(a.text || '');
}

export function messageTokens(m: Message): number {
  return estimateTokens(m.content) + (m.attachments || []).reduce((s, a) => s + attachmentTokens(a), 0) + 4;
}

/** Coût en dollars pour des tokens d'entrée/sortie. */
export function costOf(model: ModelInfo | undefined, input: number, output: number): number | undefined {
  if (!model?.pricing) return undefined;
  return (input * model.pricing.input + output * model.pricing.output) / 1e6;
}

export function formatCost(c: number | undefined): string {
  if (c === undefined || isNaN(c)) return '—';
  if (c === 0) return '0 $';
  if (c < 0.0001) return '< 0,0001 $';
  if (c < 0.01) return c.toFixed(4).replace('.', ',') + ' $';
  return c.toFixed(3).replace('.', ',') + ' $';
}

export function formatTokens(n: number): string {
  if (n >= 1e6) return (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(n % 1000 ? 1 : 0) + 'k';
  return String(n);
}

export function formatPrice(p?: { input: number; output: number }) {
  if (!p) return '—';
  if (p.input === 0 && p.output === 0) return 'Gratuit';
  const f = (x: number) => (x < 1 ? x.toFixed(3) : x.toFixed(2)).replace(/\.?0+$/, '');
  return `${f(p.input)} $ / ${f(p.output)} $`;
}
