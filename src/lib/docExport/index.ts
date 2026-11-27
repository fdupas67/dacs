/**
 * Point d'entrée des exports de documents : PDF, DOCX, XLSX, Markdown, TXT (et JSON pour une
 * conversation). Tout est généré dans le navigateur puis téléchargé directement.
 */
import type { Conversation, Message } from '../../providers/types';
import { conversationToMarkdown } from '../exporter';
import { download, slug } from '../util';
import { type Block, type DocModel, collectTables, conversationDoc, hasTable, messageDoc, plainText } from './model';

export type ExportFormat = 'pdf' | 'docx' | 'xlsx' | 'md' | 'txt' | 'json';

export const FORMAT_LABELS: Record<ExportFormat, string> = {
  pdf: 'PDF',
  docx: 'Word (DOCX)',
  xlsx: 'Excel (XLSX)',
  md: 'Markdown (.md)',
  txt: 'Texte (.txt)',
  json: 'JSON',
};

export { hasTable };

/** Texte brut lisible (titres soulignés, puces, tableaux en colonnes alignées). */
function blocksToText(blocks: Block[], indent = ''): string {
  const out: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case 'heading': {
        const t = plainText(b.inlines);
        out.push(t, (b.level <= 2 ? '=' : '-').repeat(Math.min(t.length, 80)), '');
        break;
      }
      case 'paragraph':
        out.push(indent + plainText(b.inlines), '');
        break;
      case 'list':
        b.items.forEach((it, i) => {
          const mark = b.ordered ? `${b.start + i}.` : it.checked === true ? '[x]' : it.checked === false ? '[ ]' : '-';
          const inner = blocksToText(it.blocks, indent + '   ').trim().split('\n');
          out.push(`${indent}${mark} ${inner[0].trim()}`, ...inner.slice(1));
        });
        out.push('');
        break;
      case 'code':
      case 'math':
        out.push(...b.text.split('\n').map((l) => indent + '    ' + l), '');
        break;
      case 'table': {
        const rows = [b.header.map(plainText), ...b.rows.map((r) => r.map(plainText))];
        const cols = Math.max(...rows.map((r) => r.length));
        const w = Array.from({ length: cols }, (_, i) => Math.min(40, Math.max(...rows.map((r) => (r[i] || '').length))));
        rows.forEach((r, ri) => {
          out.push(indent + w.map((wi, i) => (r[i] || '').padEnd(wi)).join(' | '));
          if (ri === 0) out.push(indent + w.map((wi) => '-'.repeat(wi)).join('-+-'));
        });
        out.push('');
        break;
      }
      case 'quote':
        out.push(...blocksToText(b.blocks).trimEnd().split('\n').map((l) => `${indent}> ${l}`), '');
        break;
      case 'hr':
        out.push('—'.repeat(30), '');
        break;
    }
  }
  return out.join('\n');
}

function docToText(doc: DocModel): string {
  const parts = [doc.title, '#'.repeat(Math.min(doc.title.length, 80)), doc.subtitle, ''];
  for (const s of doc.sections) {
    if (s.title) parts.push(`── ${s.title}${s.subtitle ? ` · ${s.subtitle}` : ''} ──`, '');
    parts.push(blocksToText(s.blocks));
  }
  return parts.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** Convertit une cellule texte en nombre si elle en a l'air (gère « 1 234,56 », « 12 % », « 3,5 $ »). */
function cellValue(s: string): string | number {
  const t = s.trim();
  const m = /^([-+]?)[\s$€£]*([\d\s  ]+(?:[.,]\d+)?)\s*(%|[$€£])?$/.exec(t);
  if (!m) return t;
  let num = m[2].replace(/[\s  ]/g, '');
  // Virgule décimale (style français) ; un point seul entre groupes de 3 chiffres reste un séparateur décimal
  num = num.replace(',', '.');
  const v = Number((m[1] || '') + num);
  if (isNaN(v)) return t;
  return m[3] === '%' ? v / 100 : v;
}

/** Excel : chaque tableau Markdown devient une feuille (nombres reconnus comme tels). */
async function exportXlsx(blocks: Block[], title: string, filename: string) {
  const tables = collectTables(blocks);
  if (!tables.length) throw new Error('Aucun tableau à exporter');
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  tables.forEach((tb, i) => {
    const rows = [tb.header.map(plainText), ...tb.rows.map((r) => r.map((c) => cellValue(plainText(c))))];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    // Largeur des colonnes adaptée au contenu
    const cols = Math.max(...rows.map((r) => r.length));
    ws['!cols'] = Array.from({ length: cols }, (_, c) => ({ wch: Math.min(60, Math.max(8, ...rows.map((r) => String(r[c] ?? '').length + 2))) }));
    // Les pourcentages convertis gardent un affichage en %
    tb.rows.forEach((r, ri) =>
      r.forEach((c, ci) => {
        if (/%\s*$/.test(plainText(c))) {
          const ref = XLSX.utils.encode_cell({ r: ri + 1, c: ci });
          if (ws[ref] && typeof ws[ref].v === 'number') ws[ref].z = '0.##%';
        }
      }),
    );
    XLSX.utils.book_append_sheet(wb, ws, `Tableau ${i + 1}`);
  });
  wb.Props = { Title: title, Author: 'DACS' };
  XLSX.writeFile(wb, filename);
}

async function exportDoc(doc: DocModel, rawMarkdown: string, fmt: ExportFormat, base: string, json?: unknown) {
  const name = `${slug(base)}.${fmt}`;
  switch (fmt) {
    case 'pdf':
      return (await import('./pdf')).exportPdf(doc, name);
    case 'docx':
      return (await import('./docx')).exportDocx(doc, name);
    case 'xlsx':
      return exportXlsx(
        doc.sections.flatMap((s) => s.blocks),
        doc.title,
        name,
      );
    case 'md':
      return download(name, rawMarkdown, 'text/markdown');
    case 'txt':
      return download(name, docToText(doc), 'text/plain');
    case 'json':
      return download(name, JSON.stringify(json, null, 2), 'application/json');
  }
}

/** Exporte un seul message. */
export function exportMessageAs(conv: Conversation | null, m: Message, fmt: ExportFormat) {
  const base = `${conv?.title || 'reponse'}-${m.role === 'user' ? 'message' : 'reponse'}`;
  return exportDoc(messageDoc(conv, m), m.content, fmt, base, m);
}

/** Exporte une conversation entière. */
export function exportConversationAs(c: Conversation, fmt: ExportFormat) {
  return exportDoc(conversationDoc(c), conversationToMarkdown(c), fmt, c.title, { app: 'dacs', version: 1, conversations: [c] });
}

/** La conversation contient-elle au moins un tableau (pour activer l'export Excel) ? */
export const conversationHasTable = (c: Conversation) => c.messages.some((m) => hasTable(m.content));
