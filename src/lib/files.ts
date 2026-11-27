/**
 * Lecture des pièces jointes : images (redimensionnées), PDF (texte extrait avec pdf.js),
 * fichiers texte/code, audio.
 */
import type { Attachment } from '../providers/types';
import { uid } from './util';

const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|html?|css|scss|js|jsx|ts|tsx|py|rb|go|rs|java|kt|c|h|cpp|hpp|cs|php|sh|bash|ps1|sql|yaml|yml|toml|ini|cfg|log|tex|r|swift|lua|vue|svelte)$/i;
export const MAX_FILE = 25 * 1024 * 1024;

function readAs(file: File, kind: 'dataUrl' | 'text'): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    if (kind === 'dataUrl') r.readAsDataURL(file);
    else r.readAsText(file);
  });
}

/** Réduit une image trop grande (côté max 2048 px) pour limiter la taille envoyée. */
async function downscale(dataUrl: string, max = 2048): Promise<string> {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      if (s >= 1) return res(dataUrl);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => res(dataUrl);
    img.src = dataUrl;
  });
}

/** Extraction du texte d'un PDF (pdf.js chargé à la demande). */
async function pdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 300); i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    pages.push(`[Page ${i}]\n` + tc.items.map((it: any) => it.str + (it.hasEOL ? '\n' : ' ')).join(''));
  }
  return pages.join('\n\n');
}

export async function readAttachment(file: File): Promise<Attachment> {
  if (file.size > MAX_FILE) throw new Error(`${file.name} : fichier trop volumineux (max 25 Mo)`);
  const base = { id: uid(), name: file.name, mime: file.type || 'application/octet-stream', size: file.size };
  if (file.type.startsWith('image/')) {
    return { ...base, kind: 'image', dataUrl: await downscale(await readAs(file, 'dataUrl')) };
  }
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const dataUrl = await readAs(file, 'dataUrl');
    let text = '';
    try {
      text = await pdfText(file);
    } catch (e) {
      text = `[Extraction du texte impossible : ${(e as Error).message}]`;
    }
    return { ...base, kind: 'pdf', mime: 'application/pdf', dataUrl, text };
  }
  if (file.type.startsWith('audio/')) {
    return { ...base, kind: 'audio', dataUrl: await readAs(file, 'dataUrl') };
  }
  if (file.type.startsWith('text/') || TEXT_EXT.test(file.name) || file.type.includes('json') || file.type.includes('xml')) {
    return { ...base, kind: 'text', text: await readAs(file, 'text') };
  }
  return { ...base, kind: 'file' };
}
