/**
 * Export Word (.docx) avec la librairie « docx » (chargée à la demande) :
 * titres, listes numérotées ou à puces, vrais tableaux, code en police monospace sur fond gris.
 */
import type { Block, DocModel, Inline } from './model';

export async function exportDocx(doc: DocModel, filename: string) {
  const d = await import('docx');
  const { AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, LevelFormat, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } = d;
  const MONO = 'Consolas';
  let listInstance = 0;

  /** Fragments en ligne → TextRun / liens. */
  const runs = (list: Inline[], base: Record<string, unknown> = {}): any[] =>
    (list.length ? list : [{ text: '' }]).flatMap((i) => {
      const parts = i.text.split('\n');
      return parts.map((p, k) => {
        const opts: any = { text: p, bold: i.bold, italics: i.italic, strike: i.strike, break: k > 0 ? 1 : undefined, ...base };
        if (i.code) Object.assign(opts, { font: MONO, size: 19, shading: { type: ShadingType.CLEAR, fill: 'F4F3EE', color: 'auto' } });
        if (i.link) return new ExternalHyperlink({ link: i.link, children: [new TextRun({ ...opts, style: 'Hyperlink', color: '2F6DB5', underline: {} })] });
        return new TextRun(opts);
      });
    });

  const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'D4D0C4' };
  const borders = { top: border, bottom: border, left: border, right: border };

  /** Bloc de code : un paragraphe par ligne, police monospace, fond gris. */
  const code = (text: string): any[] =>
    text.split('\n').map(
      (line, i, all) =>
        new Paragraph({
          children: [new TextRun({ text: line || ' ', font: MONO, size: 18 })],
          shading: { type: ShadingType.CLEAR, fill: 'F4F3EE', color: 'auto' },
          spacing: { before: i === 0 ? 80 : 0, after: i === all.length - 1 ? 160 : 0, line: 260 },
          border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'D4D0C4', space: 6 } },
        }),
    );

  const blocks = (list: Block[], level = 0): any[] => {
    const out: any[] = [];
    for (const b of list) {
      switch (b.type) {
        case 'heading':
          out.push(new Paragraph({ heading: HEADINGS[b.level] || HeadingLevel.HEADING_4, children: runs(b.inlines) }));
          break;
        case 'paragraph':
          out.push(new Paragraph({ children: runs(b.inlines), spacing: { after: 120 } }));
          break;
        case 'list': {
          const instance = ++listInstance;
          for (const it of b.items) {
            const [first, ...rest] = it.blocks;
            const prefix = it.checked === true ? '☑ ' : it.checked === false ? '☐ ' : '';
            const firstRuns = first && (first.type === 'paragraph' || first.type === 'heading') ? runs(first.inlines) : [];
            out.push(
              new Paragraph({
                children: [...(prefix ? [new TextRun(prefix)] : []), ...firstRuns],
                ...(b.ordered ? { numbering: { reference: 'dacs-ordered', level: Math.min(level, 2), instance } } : { bullet: { level: Math.min(level, 2) } }),
                spacing: { after: 40 },
              }),
            );
            const remaining = first && (first.type === 'paragraph' || first.type === 'heading') ? rest : it.blocks;
            out.push(...blocks(remaining, level + 1));
          }
          out.push(new Paragraph({ children: [], spacing: { after: 60 } }));
          break;
        }
        case 'code':
          out.push(...code(b.text));
          break;
        case 'math':
          out.push(...code(b.text));
          break;
        case 'table': {
          const cols = Math.max(b.header.length, ...b.rows.map((r) => r.length));
          const align = (i: number) => (b.align[i] === 'right' ? AlignmentType.RIGHT : b.align[i] === 'center' ? AlignmentType.CENTER : AlignmentType.LEFT);
          const cell = (content: Inline[], i: number, header: boolean) =>
            new TableCell({
              borders,
              shading: header ? { type: ShadingType.CLEAR, fill: 'EFECE3', color: 'auto' } : undefined,
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [new Paragraph({ alignment: align(i), children: runs(content, header ? { bold: true } : {}) })],
            });
          out.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({ tableHeader: true, children: Array.from({ length: cols }, (_, i) => cell(b.header[i] || [], i, true)) }),
                ...b.rows.map((r) => new TableRow({ children: Array.from({ length: cols }, (_, i) => cell(r[i] || [], i, false)) })),
              ],
            }),
          );
          out.push(new Paragraph({ children: [], spacing: { after: 120 } }));
          break;
        }
        case 'quote':
          for (const p of blocks(b.blocks, level)) out.push(p);
          break;
        case 'hr':
          out.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D4D0C4', space: 1 } }, spacing: { after: 160 } }));
          break;
      }
    }
    return out;
  };

  const children: any[] = [
    new Paragraph({ children: [new TextRun({ text: 'DACS', bold: true, color: 'C96442', size: 18 })] }),
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: doc.title })] }),
    new Paragraph({ children: [new TextRun({ text: doc.subtitle, color: '8F8C84', size: 17 })], spacing: { after: 240 } }),
  ];
  for (const s of doc.sections) {
    if (s.title) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: s.title, bold: true, color: s.title.startsWith('Utilisateur') ? '2F6DB5' : 'C96442', size: 24 }), ...(s.subtitle ? [new TextRun({ text: `   ${s.subtitle}`, color: '8F8C84', size: 16 })] : [])],
          border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E6E3DA', space: 2 } },
          spacing: { before: 240, after: 120 },
        }),
      );
    }
    children.push(...blocks(s.blocks));
  }

  const document = new Document({
    creator: 'DACS — Digital AI Chat Studio',
    title: doc.title,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    numbering: {
      config: [
        {
          reference: 'dacs-ordered',
          levels: [0, 1, 2].map((level) => ({
            level,
            format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level],
            text: `%${level + 1}.`,
            alignment: AlignmentType.START,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [{ children }],
  });
  const blob = await Packer.toBlob(document);
  const { download } = await import('../util');
  download(filename, blob);
}
