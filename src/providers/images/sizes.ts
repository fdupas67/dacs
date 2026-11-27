/**
 * Tailles d'image proposées selon le fournisseur et le modèle sélectionnés.
 * Chaque fournisseur a sa propre liste de tailles valides :
 *  - GPT-Image (OpenAI) : auto, 1024×1024, 1024×1536, 1536×1024 (+ Custom, transmis tel quel à l'API)
 *  - DALL·E 3 / DALL·E 2 : leurs tailles fixes
 *  - ComfyUI, Automatic1111, Flux, Imagen, démo : liste complète + Custom
 */
import type { ImageParams, ProviderConfig, RefImage } from '../types';
import type { ComfyWorkflow } from './comfyWorkflow';

/** Liste complète des préréglages (valeur « auto », « LxH » ou « custom »). */
export const ALL_SIZES = ['auto', '1024x1024', '1024x1536', '1536x1024', '1152x896', '896x1152', '1216x832', '832x1216', '2048x2048', '2048x1152', '1152x2048', '3840x2160', '2160x3840'];

/** GPT-Image : liste élargie (les grandes tailles dépendent du modèle ; si l'API refuse, son message s'affiche). */
const GPT_IMAGE_SIZES = ['auto', '1024x1024', '1536x1024', '1024x1536', '2048x2048', '2048x1152', '1152x2048', '3840x2160', '2160x3840'];
const DALLE3_SIZES = ['1024x1024', '1792x1024', '1024x1792'];
const DALLE2_SIZES = ['256x256', '512x512', '1024x1024'];

/** Le modèle sélectionné est-il un modèle GPT-Image (gpt-image-1, gpt-image-1-mini…) ? */
export const isGptImage = (p: ProviderConfig | undefined, model: string) => p?.adapter === 'openai-images' && !model.startsWith('dall-e');

export interface SizeChoices {
  options: string[];
  allowCustom: boolean;
  /** Taille utilisée pour « auto » quand le fournisseur ne connaît pas cette valeur. */
  autoFallback: string;
}

export function sizeChoicesFor(p: ProviderConfig | undefined, model: string): SizeChoices {
  if (p?.adapter === 'openai-images') {
    if (model === 'dall-e-3') return { options: DALLE3_SIZES, allowCustom: false, autoFallback: '1024x1024' };
    if (model === 'dall-e-2') return { options: DALLE2_SIZES, allowCustom: false, autoFallback: '1024x1024' };
    return { options: GPT_IMAGE_SIZES, allowCustom: true, autoFallback: 'auto' };
  }
  return { options: ALL_SIZES, allowCustom: true, autoFallback: '1024x1024' };
}

/** Libellé lisible : « 1024 × 1536 (portrait 2:3) ». */
export function sizeLabel(v: string): string {
  if (v === 'auto') return 'auto';
  if (v === 'custom') return 'Custom (largeur × hauteur libres)';
  const [w, h] = v.split('x').map(Number);
  if (!w || !h) return v;
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
  const d = g(w, h);
  const shape = w === h ? 'carré' : w > h ? 'paysage' : 'portrait';
  const k4 = Math.max(w, h) >= 3840 ? '4K ' : '';
  return `${w} × ${h} (${k4}${shape} ${w / d}:${h / d})`;
}

/** Retrouve la valeur de préréglage correspondant à une largeur/hauteur (sinon « custom »). */
export function sizeFromDims(w: number, h: number): string {
  const v = `${w}x${h}`;
  return ALL_SIZES.includes(v) || DALLE3_SIZES.includes(v) || DALLE2_SIZES.includes(v) ? v : 'custom';
}

/**
 * Prépare les paramètres réellement envoyés : la taille choisie (préréglage, auto ou Custom)
 * est convertie en largeur/hauteur pour les fournisseurs qui en ont besoin.
 * `size` garde la valeur à transmettre telle quelle aux API qui acceptent « auto » (GPT-Image).
 */
export function resolveImageParams(ip: ImageParams, p: ProviderConfig | undefined): ImageParams {
  const choices = sizeChoicesFor(p, ip.model);
  let size = ip.size || sizeFromDims(ip.width, ip.height);
  if (size === 'custom' && !choices.allowCustom) size = choices.options[0];
  let width = ip.width;
  let height = ip.height;
  if (size === 'auto') {
    if (choices.autoFallback !== 'auto') [width, height] = choices.autoFallback.split('x').map(Number);
  } else if (size !== 'custom') {
    [width, height] = size.split('x').map(Number);
  }
  return { ...ip, size, width: Math.max(64, Math.round(width)), height: Math.max(64, Math.round(height)), ratio: 'custom' };
}

/**
 * Paramètres complets pour une génération : taille résolue, workflow ComfyUI choisi (si ComfyUI),
 * images de référence et masque (lus dans la bibliothèque de références).
 * Les références d'un workflow ComfyUI sont mémorisées avec lui ; sinon on prend celles du panneau.
 */
export function prepareImageParams(ip: ImageParams, p: ProviderConfig | undefined, workflows: ComfyWorkflow[], refs: Record<string, RefImage> = {}): ImageParams {
  const params = resolveImageParams(ip, p);
  let workflow: ComfyWorkflow | undefined;
  if (p?.adapter === 'comfyui' && ip.workflowId) {
    workflow = workflows.find((w) => w.id === ip.workflowId);
    if (!workflow) throw new Error('Le workflow ComfyUI choisi a été supprimé : choisissez-en un autre dans le panneau Image.');
  }
  const ids = workflow ? workflow.refImageIds || [] : ip.refImageIds || [];
  const refImages = ids.map((id) => refs[id]).filter(Boolean);
  const mask = ip.maskId ? refs[ip.maskId] : undefined;
  return { ...params, workflow, refImages, mask };
}
