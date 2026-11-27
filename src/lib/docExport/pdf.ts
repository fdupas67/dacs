/**
 * Export PDF avec pdfmake (chargé à la demande pour ne pas alourdir l'application) :
 * titres, paragraphes mis en forme, listes, vrais tableaux, blocs de code sur fond gris.
 */
import type { Block, DocModel, Inline } from './model';

const ACCENT = '#c96442';
const CODE_BG = '#f4f3ee';

/** Texte en ligne → fragments pdfmake. */
function inl(list: Inline[]): any[] {
  if (!list.length) return [{ text: ' ' }];
  return list.map((i) => {
    const t: any = { text: i.text };
    if (i.bold) t.bold = true;
    if (i.italic) t.italics = true;
    if (i.strike) t.decoration = 'lineThrough';
    if (i.code) Object.assign(t, { background: CODE_BG, color: '#7a2e14', fontSize: 9.5 });
    if (i.link) Object.assign(t, { link: i.link, color: '#2f6db5', decoration: 'underline' });
    return t;
  });
}

/** Bloc de code : tableau à une cellule sur fond gris, espaces conservés. */
function codeBlock(text: string, lang: string): any {
  return {
    table: {
      widths: ['*'],
      body: [
        ...(lang ? [[{ text: lang, fontSize: 7.5, color: '#8f8c84', fillColor: '#eceae3', margin: [6, 2, 6, 2] }]] : []),
        [{ text: text || ' ', fontSize: 8.5, preserveLeadingSpaces: true, fillColor: CODE_BG, margin: [6, 6, 6, 6], lineHeight: 1.15 }],
      ],
    },
    layout: { hLineColor: () => '#dedbd2', vLineColor: () => '#dedbd2', hLineWidth: () => 0.6, vLineWidth: () => 0.6 },
    margin: [0, 2, 0, 10],
  };
}

function blocks(list: Block[]): any[] {
  const out: any[] = [];
  for (const b of list) {
    switch (b.type) {
      case 'heading': {
        const size = [0, 17, 14.5, 12.5, 11.5, 11, 10.5][b.level] || 11;
        out.push({ text: inl(b.inlines), fontSize: size, bold: true, margin: [0, 10, 0, 5], color: '#1f1e1d' });
        break;
      }
      case 'paragraph':
        out.push({ text: inl(b.inlines), margin: [0, 0, 0, 7] });
        break;
      case 'list': {
        const items = b.items.map((it) => {
          const inner = blocks(it.blocks);
          // La police Roboto n'a pas les glyphes ☑/☐ : on écrit [x] / [ ]
          const prefix = it.checked === true ? '[x] ' : it.checked === false ? '[ ] ' : '';
          if (prefix && inner[0]?.text) inner[0] = { ...inner[0], text: [{ text: prefix }, ...(Array.isArray(inner[0].text) ? inner[0].text : [inner[0].text])] };
          // Dernier élément sans marge pour des listes compactes
          return inner.length === 1 ? { ...inner[0], margin: [0, 0, 0, 2] } : { stack: inner };
        });
        out.push(b.ordered ? { ol: items, start: b.start, margin: [0, 0, 0, 8] } : { ul: items, margin: [0, 0, 0, 8] });
        break;
      }
      case 'code':
        out.push(codeBlock(b.text, b.lang));
        break;
      case 'math':
        out.push(codeBlock(b.text, 'formule (LaTeX)'));
        break;
      case 'table': {
        const cols = Math.max(b.header.length, ...b.rows.map((r) => r.length));
        const align = (i: number) => (b.align[i] === 'right' ? 'right' : b.align[i] === 'center' ? 'center' : 'left');
        const header = Array.from({ length: cols }, (_, i) => ({ text: inl(b.header[i] || []), bold: true, fillColor: '#efece3', alignment: align(i) }));
        const rows = b.rows.map((r, ri) => Array.from({ length: cols }, (_, i) => ({ text: inl(r[i] || []), alignment: align(i), fillColor: ri % 2 ? '#faf9f5' : null })));
        out.push({
          table: { headerRows: 1, widths: Array(cols).fill('auto').map((_, i) => (cols > 3 && i === 0 ? 'auto' : '*')), body: [header, ...rows] },
          layout: { hLineColor: () => '#d4d0c4', vLineColor: () => '#d4d0c4', hLineWidth: () => 0.6, vLineWidth: () => 0.6, paddingLeft: () => 5, paddingRight: () => 5, paddingTop: () => 3, paddingBottom: () => 3 },
          fontSize: cols > 5 ? 8 : 9.5,
          margin: [0, 2, 0, 10],
        });
        break;
      }
      case 'quote':
        out.push({
          table: { widths: ['*'], body: [[{ stack: blocks(b.blocks), color: '#5c5a55', italics: true, margin: [8, 2, 2, 0] }]] },
          layout: { hLineWidth: () => 0, vLineWidth: (i: number) => (i === 0 ? 2.5 : 0), vLineColor: () => '#d4d0c4' },
          margin: [0, 0, 0, 8],
        });
        break;
      case 'hr':
        out.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.6, lineColor: '#d4d0c4' }], margin: [0, 6, 0, 10] });
        break;
    }
  }
  return out;
}

/** Définition pdfmake du document (fonction pure, réutilisable et testable). */
export function pdfDefinition(doc: DocModel): any {
  const content: any[] = [
    { text: 'DACS', fontSize: 9, bold: true, color: ACCENT, characterSpacing: 1.5 },
    { text: doc.title, fontSize: 20, bold: true, margin: [0, 2, 0, 2] },
    { text: doc.subtitle, fontSize: 8.5, color: '#8f8c84', margin: [0, 0, 0, 12] },
  ];
  doc.sections.forEach((s, i) => {
    if (s.title) {
      content.push({
        columns: [
          { text: s.title, bold: true, fontSize: 11.5, color: s.title.startsWith('Utilisateur') ? '#2f6db5' : ACCENT },
          { text: s.subtitle || '', fontSize: 8, color: '#8f8c84', alignment: 'right' },
        ],
        margin: [0, i ? 12 : 0, 0, 3],
      });
      content.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#e6e3da' }], margin: [0, 0, 0, 7] });
    }
    content.push(...blocks(s.blocks));
  });

  const def = {
    info: { title: doc.title, creator: 'DACS — Digital AI Chat Studio' },
    pageSize: 'A4',
    pageMargins: [40, 46, 40, 46],
    defaultStyle: { fontSize: 10.5, lineHeight: 1.3, color: '#1f1e1d' },
    footer: (page: number, pages: number) => ({ text: `${doc.title.slice(0, 60)} — ${page} / ${pages}`, alignment: 'center', fontSize: 7.5, color: '#8f8c84', margin: [0, 16, 0, 0] }),
    content,
  };
  return def;
}

/** Génère le PDF et le télécharge directement. */
export async function exportPdf(doc: DocModel, filename: string) {
  const mod: any = await import('pdfmake/build/pdfmake');
  const pdfMake: any = mod.default ?? mod;
  const fonts: any = await import('pdfmake/build/vfs_fonts');
  // Selon la version, les polices sont exportées directement ou sous pdfMake.vfs
  pdfMake.vfs = fonts.pdfMake?.vfs ?? fonts.default?.pdfMake?.vfs ?? fonts.default ?? fonts.vfs ?? fonts;
  pdfMake.createPdf(pdfDefinition(doc)).download(filename);
}
