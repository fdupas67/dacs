/**
 * Adaptateur vidéo de démonstration : fabrique une VRAIE vidéo courte dans le navigateur, sans clé
 * ni serveur. L'image source (ou un fond uni) est dessinée sur un <canvas> avec un léger zoom, un
 * filigrane « DÉMO » et un compteur de secondes, puis enregistrée avec MediaRecorder (WebM, ~3 s).
 */
import { tr } from '../../i18n';
import { ProviderError, type ModelInfo, type ProviderConfig, type VideoAdapter, type VideoParams } from '../types';

/** Durée enregistrée, quelle que soit la durée demandée (démonstration). */
const DEMO_SECONDS = 3;
const FPS = 30;
const caps = { text: false, vision: false, image: false, audio: false, tools: false, json: false };

const aborted = () => new ProviderError('aborted', tr('Génération arrêtée'));

/** Dimensions de la vidéo d'après la résolution (petit côté) et le ratio ; nombres pairs. */
export function videoSize(resolution: VideoParams['resolution'], ratio: VideoParams['ratio'], source?: { width: number; height: number }) {
  const short = resolution === '480P' ? 480 : resolution === '1080P' ? 1080 : 720;
  let [w, h] = ratio === 'adaptive' ? (source && source.width && source.height ? [source.width, source.height] : [16, 9]) : ratio.split(':').map(Number);
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  if (w >= h) return { width: even((short * w) / h), height: even(short) };
  return { width: even(short), height: even((short * h) / w) };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

function pickMime(): string {
  for (const m of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) if (MediaRecorder.isTypeSupported?.(m)) return m;
  return 'video/webm';
}

export const mockVideoAdapter: VideoAdapter = {
  type: 'mock-video',
  async listModels(p: ProviderConfig): Promise<ModelInfo[]> {
    return [{ id: 'demo-video', name: tr('Vidéo démo'), providerId: p.id, capabilities: caps, pricing: { input: 0, output: 0 }, free: true }];
  },
  async test() {
    return tr('Générateur vidéo démo prêt (aucun serveur nécessaire)');
  },
  async generate(_p, params, signal) {
    if (signal.aborted) throw aborted();
    const canvasProto = typeof HTMLCanvasElement !== 'undefined' ? (HTMLCanvasElement.prototype as HTMLCanvasElement & { captureStream?: unknown }) : null;
    if (typeof MediaRecorder === 'undefined' || !canvasProto?.captureStream) {
      throw new ProviderError('badrequest', tr('Ce navigateur ne sait pas enregistrer de vidéo (MediaRecorder indisponible).'));
    }
    // Fond : image source si fournie, sinon la 1re image de référence, sinon un dégradé
    const bg = params.sourceImage?.dataUrl || params.refImages?.[0]?.dataUrl;
    const img = bg ? await loadImage(bg) : null;
    if (signal.aborted) throw aborted();
    const { width, height } = videoSize(params.resolution, params.ratio, img ? { width: img.naturalWidth, height: img.naturalHeight } : undefined);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const label = tr('DÉMO');

    const draw = (elapsed: number) => {
      const k = elapsed / DEMO_SECONDS; // 0 → 1
      if (img) {
        // Image agrandie pour remplir le cadre (cover), avec un lent zoom avant
        const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight) * (1 + 0.08 * k);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
      } else {
        const g = ctx.createLinearGradient(0, 0, width, height);
        g.addColorStop(0, '#2b2b29');
        g.addColorStop(1, `hsl(${Math.round(20 + 200 * k)}, 45%, 35%)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }
      const u = Math.min(width, height) / 100; // unité relative à la taille
      // Filigrane « DÉMO »
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(-0.25);
      ctx.font = `800 ${Math.round(u * 22)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = Math.max(1, u * 0.6);
      ctx.strokeText(label, 0, 0);
      ctx.fillText(label, 0, 0);
      ctx.restore();
      // Compteur de secondes animé
      const txt = `${elapsed.toFixed(1)} s`;
      ctx.font = `700 ${Math.round(u * 6)}px system-ui, sans-serif`;
      const tw = ctx.measureText(txt).width;
      const pad = u * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(width - tw - pad * 3, height - u * 6 - pad * 3, tw + pad * 2, u * 6 + pad * 2);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(txt, width - tw - pad * 2, height - u * 6 - pad * 2);
      // Barre de progression
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(0, height - u * 0.8, width * k, u * 0.8);
    };

    draw(0);
    const stream = (canvas as HTMLCanvasElement & { captureStream(fps: number): MediaStream }).captureStream(FPS);
    const mimeType = pickMime();
    const rec = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

    return new Promise((resolve, reject) => {
      const start = performance.now();
      let cancelled = false;
      // setInterval plutôt que requestAnimationFrame : l'enregistrement continue si l'onglet passe en arrière-plan
      const timer = window.setInterval(() => {
        const elapsed = Math.min(DEMO_SECONDS, (performance.now() - start) / 1000);
        draw(elapsed);
        if (elapsed >= DEMO_SECONDS && rec.state === 'recording') rec.stop();
      }, 1000 / FPS);
      const cleanup = () => {
        window.clearInterval(timer);
        stream.getTracks().forEach((tr) => tr.stop());
        signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        cancelled = true;
        if (rec.state !== 'inactive') rec.stop();
        else {
          cleanup();
          reject(aborted());
        }
      };
      signal.addEventListener('abort', onAbort);
      rec.onstop = () => {
        cleanup();
        if (cancelled) return reject(aborted());
        const blob = new Blob(chunks, { type: 'video/webm' });
        if (!blob.size) return reject(new ProviderError('unknown', tr("L'enregistrement vidéo est vide.")));
        resolve({ blob, durationSec: DEMO_SECONDS, width, height });
      };
      rec.onerror = () => {
        cleanup();
        reject(new ProviderError('unknown', tr("L'enregistrement vidéo a échoué.")));
      };
      rec.start(250);
    });
  },
};
