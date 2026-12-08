/**
 * Export « Album BD » : assemble une suite d'images (planches déjà composées) en un PDF, une
 * planche par page. La taille de page est calculée une fois sur le format de la première planche
 * lisible (aire proche d'une page A4, mais dans ses proportions exactes) puis réutilisée pour
 * toutes les pages ; une planche d'un format différent est simplement centrée dedans sans
 * déformation (pas de recadrage). Généré avec pdfmake (chargé à la demande), comme les autres
 * exports PDF de DACS.
 */
import { DEFAULT_PAGE_NUMBERS, type PageNumberSettings } from '../../store/defaults';

export type { PageNumberSettings };

/** Dimensions naturelles d'une image à partir de sa data URL. */
function loadDims(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
    img.onerror = () => reject(new Error('Image illisible'));
    img.src = dataUrl;
  });
}

export interface BdAlbumExportResult {
  /** Nombre de planches effectivement incluses dans le PDF. */
  exported: number;
  /** Planches écartées (données illisibles). */
  skipped: number;
}

/** Génère le PDF de l'album et le télécharge directement. */
export async function exportBdAlbumPdf(dataUrls: string[], title: string, filename: string, pageNumbers: PageNumberSettings = DEFAULT_PAGE_NUMBERS): Promise<BdAlbumExportResult> {
  const loaded = await Promise.all(
    dataUrls.map(async (d) => {
      try {
        const dims = await loadDims(d);
        return { d, ...dims };
      } catch {
        return null;
      }
    }),
  );
  const ok = loaded.filter((x): x is { d: string; w: number; h: number } => !!x);
  if (!ok.length) throw new Error('Aucune planche lisible à exporter.');

  // Taille de page = proportions de la première planche, ramenées à une aire proche d'une page A4.
  const ratio = ok[0].w / ok[0].h;
  const A4_AREA = 595.28 * 841.89;
  const pageHeight = Math.round(Math.sqrt(A4_AREA / ratio));
  const pageWidth = Math.round(pageHeight * ratio);

  // Pastille « n / total » (facultative, position/couleurs/taille réglables) sur chaque page.
  const CHIP_MARGIN = 10;
  const chipH = Math.round(pageNumbers.size * 1.9);
  const digits = String(ok.length).length * 2 + 3; // « n / total » : assez large pour les deux nombres
  const chipW = Math.round(digits * pageNumbers.size * 0.62 + 10);
  const left = CHIP_MARGIN;
  const right = pageWidth - chipW - CHIP_MARGIN;
  const center = Math.round(pageWidth / 2 - chipW / 2);
  const top = CHIP_MARGIN;
  const bottom = pageHeight - chipH - CHIP_MARGIN;
  const [chipX, chipY] = {
    'bottom-center': [center, bottom],
    'bottom-left': [left, bottom],
    'bottom-right': [right, bottom],
    'top-center': [center, top],
    'top-left': [left, top],
    'top-right': [right, top],
  }[pageNumbers.position];

  const content: any[] = [];
  ok.forEach((item, i) => {
    content.push({
      image: item.d,
      fit: [pageWidth, pageHeight] as [number, number],
      alignment: 'center' as const,
      pageBreak: i > 0 ? ('before' as const) : undefined,
    });
    if (!pageNumbers.enabled) return;
    if (pageNumbers.background) {
      content.push({
        canvas: [{ type: 'rect', x: 0, y: 0, w: chipW, h: chipH, r: chipH / 2, color: pageNumbers.bgColor }],
        absolutePosition: { x: chipX, y: chipY },
      });
    }
    // pdfmake ne centre pas fiablement un texte en `absolutePosition` via `alignment` (le calcul
    // se base sur la largeur de colonne du flux normal, pas sur une `width` explicite, et le
    // décalage varie d'une page à l'autre) : on centre donc le texte nous-mêmes, à la main.
    const numText = `${i + 1} / ${ok.length}`;
    const avgCharW = pageNumbers.bold ? 0.62 : 0.56;
    const textW = numText.length * pageNumbers.size * avgCharW;
    const textX = Math.round(chipX + (chipW - textW) / 2);
    content.push({
      text: numText,
      color: pageNumbers.color,
      bold: pageNumbers.bold,
      fontSize: pageNumbers.size,
      absolutePosition: { x: textX, y: chipY + Math.round((chipH - pageNumbers.size) / 2) },
    });
  });

  const mod: any = await import('pdfmake/build/pdfmake');
  const pdfMake: any = mod.default ?? mod;
  const fonts: any = await import('pdfmake/build/vfs_fonts');
  pdfMake.vfs = fonts.pdfMake?.vfs ?? fonts.default?.pdfMake?.vfs ?? fonts.default ?? fonts.vfs ?? fonts;
  const def = {
    info: { title: title || 'Album BD', creator: 'DACS — Digital AI Chat Studio' },
    pageSize: { width: pageWidth, height: pageHeight },
    pageMargins: [0, 0, 0, 0] as [number, number, number, number],
    content,
  };
  pdfMake.createPdf(def).download(filename);

  return { exported: ok.length, skipped: dataUrls.length - ok.length };
}
