/**
 * Modèle de document commun aux exports (PDF, DOCX, XLSX, TXT) :
 * le Markdown des messages est analysé (remark + GFM + maths) puis converti en blocs simples
 * (titres, paragraphes, listes, tableaux, code…) que chaque format sait restituer.
 */
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import type { Conversation, Message } from '../../providers/types';
import { parseRef } from '../../providers/types';

/** Fragment de texte avec sa mise en forme. */
export interface Inline {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: string;
}

export type Block =
  | { type: 'heading'; level: number; inlines: Inline[] }
  | { type: 'paragraph'; inlines: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: { checked?: boolean | null; blocks: Block[] }[] }
  | { type: 'code'; lang: string; text: string }
  | { type: 'math'; text: string }
  | { type: 'table'; align: ('left' | 'right' | 'center' | null)[]; header: Inline[][]; rows: Inline[][][] }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'hr' };

/** Une section = un message (titre « Utilisateur » / « Assistant », date, contenu). */
export interface DocSection {
  title: string;
  subtitle?: string;
  blocks: Block[];
}

export interface DocModel {
  title: string;
  subtitle: string;
  sections: DocSection[];
}

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

/** Convertit les nœuds en ligne (texte, gras, italique, lien, code…). */
function inlinesOf(nodes: any[], style: Omit<Inline, 'text'> = {}): Inline[] {
  const out: Inline[] = [];
  for (const n of nodes || []) {
    switch (n.type) {
      case 'text':
        out.push({ text: n.value, ...style });
        break;
      case 'strong':
        out.push(...inlinesOf(n.children, { ...style, bold: true }));
        break;
      case 'emphasis':
        out.push(...inlinesOf(n.children, { ...style, italic: true }));
        break;
      case 'delete':
        out.push(...inlinesOf(n.children, { ...style, strike: true }));
        break;
      case 'inlineCode':
        out.push({ text: n.value, ...style, code: true });
        break;
      case 'inlineMath':
        out.push({ text: n.value, ...style, code: true });
        break;
      case 'link':
        out.push(...inlinesOf(n.children, { ...style, link: n.url }));
        break;
      case 'image':
        out.push({ text: `[image : ${n.alt || n.url}]`, ...style, italic: true });
        break;
      case 'break':
        out.push({ text: '\n', ...style });
        break;
      case 'html':
        out.push({ text: n.value.replace(/<[^>]+>/g, ''), ...style });
        break;
      default:
        if (n.children) out.push(...inlinesOf(n.children, style));
        else if (n.value) out.push({ text: n.value, ...style });
    }
  }
  return out;
}

/** Convertit les nœuds de bloc. */
function blocksOf(nodes: any[]): Block[] {
  const out: Block[] = [];
  for (const n of nodes || []) {
    switch (n.type) {
      case 'heading':
        out.push({ type: 'heading', level: n.depth, inlines: inlinesOf(n.children) });
        break;
      case 'paragraph':
        out.push({ type: 'paragraph', inlines: inlinesOf(n.children) });
        break;
      case 'list':
        out.push({
          type: 'list',
          ordered: !!n.ordered,
          start: n.start ?? 1,
          items: n.children.map((li: any) => ({ checked: li.checked, blocks: blocksOf(li.children) })),
        });
        break;
      case 'code':
        out.push({ type: 'code', lang: n.lang || '', text: n.value });
        break;
      case 'math':
        out.push({ type: 'math', text: n.value });
        break;
      case 'table': {
        const [head, ...body] = n.children;
        out.push({
          type: 'table',
          align: n.align || [],
          header: (head?.children || []).map((c: any) => inlinesOf(c.children)),
          rows: body.map((r: any) => r.children.map((c: any) => inlinesOf(c.children))),
        });
        break;
      }
      case 'blockquote':
        out.push({ type: 'quote', blocks: blocksOf(n.children) });
        break;
      case 'thematicBreak':
        out.push({ type: 'hr' });
        break;
      case 'html': {
        const text = n.value.replace(/<[^>]+>/g, '').trim();
        if (text) out.push({ type: 'paragraph', inlines: [{ text }] });
        break;
      }
      default:
        if (n.children) out.push(...blocksOf(n.children));
    }
  }
  return out;
}

/** Analyse un texte Markdown en blocs. */
export function parseMarkdown(md: string): Block[] {
  // Les modèles écrivent souvent \( \) et \[ \] : on les ramène à $ et $$
  const text = md.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => `\n$$\n${m}\n$$\n`).replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => `$${m}$`);
  return blocksOf((processor.parse(text) as any).children);
}

export const plainText = (inl: Inline[]) => inl.map((i) => i.text).join('');

/** Tous les tableaux d'une liste de blocs (y compris dans les listes et citations). */
export function collectTables(blocks: Block[]): Extract<Block, { type: 'table' }>[] {
  const out: Extract<Block, { type: 'table' }>[] = [];
  for (const b of blocks) {
    if (b.type === 'table') out.push(b);
    else if (b.type === 'list') b.items.forEach((it) => out.push(...collectTables(it.blocks)));
    else if (b.type === 'quote') out.push(...collectTables(b.blocks));
  }
  return out;
}

/** Le texte contient-il au moins un tableau Markdown ? (rapide, pour activer l'export XLSX) */
export function hasTable(md: string): boolean {
  return /^\s*\|?.*\|.*\n\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/m.test(md);
}

/** Libellé d'un message (rôle + modèle). */
function sectionTitle(m: Message): string {
  if (m.role === 'user') return 'Utilisateur';
  if (m.role === 'tool') return `Outil : ${m.toolName || ''}`;
  if (m.role === 'system') return 'Système';
  const model = m.model ? parseRef(m.model).modelId : '';
  return model ? `Assistant (${model})` : 'Assistant';
}

/** Section de document pour un message. */
export function messageSection(m: Message): DocSection {
  const blocks: Block[] = [];
  if (m.role === 'tool') blocks.push({ type: 'code', lang: 'json', text: m.content });
  else blocks.push(...parseMarkdown(m.content || (m.error ? `*Erreur : ${m.error}*` : '')));
  for (const tc of m.toolCalls || []) blocks.push({ type: 'paragraph', inlines: [{ text: "Appel d'outil : ", bold: true }, { text: `${tc.name}(${tc.arguments})`, code: true }] });
  const files = (m.attachments || []).map((a) => a.name);
  if (files.length) blocks.push({ type: 'paragraph', inlines: [{ text: 'Pièces jointes : ', italic: true, bold: true }, { text: files.join(', '), italic: true }] });
  if (m.images?.length) blocks.push({ type: 'paragraph', inlines: [{ text: `[${m.images.length} image(s) générée(s)]`, italic: true }] });
  return { title: sectionTitle(m), subtitle: new Date(m.createdAt).toLocaleString(), blocks };
}

/** Document pour un seul message. */
export function messageDoc(conv: Conversation | null, m: Message): DocModel {
  const s = messageSection(m);
  return { title: conv?.title || 'Réponse', subtitle: `${s.title} · ${s.subtitle} · Exporté depuis DACS`, sections: [{ ...s, title: '' }] };
}

/** Document pour une conversation entière (instructions système puis messages). */
export function conversationDoc(c: Conversation): DocModel {
  const sections: DocSection[] = [];
  if (c.params.systemPrompt) sections.push({ title: 'Instructions système', blocks: parseMarkdown(c.params.systemPrompt) });
  for (const m of c.messages) if (!m.pending) sections.push(messageSection(m));
  const model = c.model ? parseRef(c.model).modelId : '';
  return {
    title: c.title,
    subtitle: `${new Date(c.createdAt).toLocaleString()}${model ? ` · ${model}` : ''} · ${c.messages.length} message(s) · Exporté depuis DACS`,
    sections,
  };
}
