/**
 * Générateur d'images de démonstration (100 % local, canvas) : formes abstraites déterministes
 * à partir du prompt et de la graine. Permet de tester le panneau Image sans aucune clé.
 */
import type { ImageAdapter } from '../types';

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Petit générateur pseudo-aléatoire reproductible. */
function rng(seed: number) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function drawMockImage(prompt: string, width: number, height: number, seed: number, steps = 20): string {
  const scale = Math.min(1, 768 / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const r = rng(hash(prompt) ^ seed);
  const hue = Math.floor(r() * 360);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, `hsl(${hue},70%,${30 + r() * 30}%)`);
  g.addColorStop(1, `hsl(${(hue + 60 + r() * 120) % 360},70%,${40 + r() * 30}%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Plus il y a d'étapes, plus il y a de formes
  const shapes = 6 + Math.min(40, steps);
  for (let i = 0; i < shapes; i++) {
    ctx.globalAlpha = 0.15 + r() * 0.4;
    ctx.fillStyle = `hsl(${(hue + r() * 180) % 360},${50 + r() * 40}%,${40 + r() * 40}%)`;
    ctx.beginPath();
    if (r() > 0.5) ctx.arc(r() * w, r() * h, 10 + r() * Math.min(w, h) * 0.3, 0, Math.PI * 2);
    else {
      ctx.moveTo(r() * w, r() * h);
      for (let k = 0; k < 3; k++) ctx.lineTo(r() * w, r() * h);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, h - 44, w, 44);
  ctx.fillStyle = '#fff';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText((prompt || 'Image démo').slice(0, Math.floor(w / 8)), 14, h - 17);
  return c.toDataURL('image/png');
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      rej(new DOMException('Annulé', 'AbortError'));
    });
  });

export const mockImageAdapter: ImageAdapter = {
  type: 'mock-image',
  async listModels(p) {
    return ['demo-abstrait-v1', 'demo-abstrait-xl'].map((id) => ({
      id,
      name: id,
      providerId: p.id,
      capabilities: { text: false, vision: false, image: true, audio: false, tools: false, json: false },
      pricing: { input: 0, output: 0 },
      free: true,
    }));
  },
  async listSamplers() {
    return ['Euler a', 'DPM++ 2M Karras', 'DDIM'];
  },
  async test() {
    return 'Générateur démo prêt (local, sans clé)';
  },
  async generate(_p, params, signal) {
    await sleep(600 + params.steps * 15, signal);
    const base = params.seed ?? Math.floor(Math.random() * 1e9);
    const ref = params.refImages?.[0];
    if (ref) {
      // Avec une référence : l'image de référence sert de fond (démonstration de la « cohérence »)
      const img = await loadImage(ref.dataUrl);
      return Array.from({ length: params.count }, (_, i) => drawOverReference(img, params.prompt, params.width, params.height, base + i));
    }
    return Array.from({ length: params.count }, (_, i) => drawMockImage(params.prompt, params.width, params.height, base + i, params.steps));
  },
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Image de référence illisible'));
    img.src = src;
  });
}

/** Image démo construite sur la référence : même « personnage », teinte et cadre variant avec la graine. */
function drawOverReference(img: HTMLImageElement, prompt: string, width: number, height: number, seed: number): string {
  const scale = Math.min(1, 768 / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const r = rng(hash(prompt) ^ seed);
  const hue = Math.floor(r() * 360);
  ctx.fillStyle = `hsl(${hue},45%,35%)`;
  ctx.fillRect(0, 0, w, h);
  // Référence centrée (« contain »), légèrement zoomée selon la graine
  const z = 0.75 + r() * 0.25;
  const k = Math.min(w / img.width, h / img.height) * z;
  ctx.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k);
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = `hsl(${hue},70%,55%)`;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(0, h - 44, w, 44);
  ctx.fillStyle = '#fff';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(('Réf. · ' + (prompt || '')).slice(0, Math.floor(w / 8)), 14, h - 17);
  return c.toDataURL('image/png');
}
