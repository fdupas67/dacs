/** Export / import des conversations (Markdown et JSON). */
import type { Conversation } from '../providers/types';
import { download, slug } from './util';

export function conversationToMarkdown(c: Conversation): string {
  const lines = [`# ${c.title}`, '', `- Créée : ${new Date(c.createdAt).toLocaleString()}`, `- Modèle : ${c.model || '(global)'}`];
  if (c.tags.length) lines.push(`- Tags : ${c.tags.join(', ')}`);
  if (c.params.systemPrompt) lines.push('', '> **Instructions système**', ...c.params.systemPrompt.split('\n').map((l) => '> ' + l));
  for (const m of c.messages) {
    const who = m.role === 'user' ? '🧑 Utilisateur' : m.role === 'assistant' ? `🤖 Assistant${m.model ? ` (${m.model.split('::')[1]})` : ''}` : m.role === 'tool' ? `🔧 Outil ${m.toolName || ''}` : 'Système';
    lines.push('', `## ${who}`, '');
    if (m.reasoning) lines.push('<details><summary>Raisonnement</summary>', '', m.reasoning, '', '</details>', '');
    lines.push(m.content || (m.error ? `*Erreur : ${m.error}*` : ''));
    for (const t of m.toolCalls || []) lines.push('', `\`appel d'outil\` **${t.name}** \`${t.arguments}\``);
    for (const a of m.attachments || []) lines.push('', `📎 ${a.name}`);
    if (m.images?.length) lines.push('', ...m.images.map((_, i) => `![image ${i + 1}](image-${i + 1}.png)`));
  }
  return lines.join('\n');
}

export function exportConversation(c: Conversation, format: 'md' | 'json') {
  if (format === 'md') download(`${slug(c.title)}.md`, conversationToMarkdown(c), 'text/markdown');
  else download(`${slug(c.title)}.json`, JSON.stringify({ app: 'dacs', version: 1, conversations: [c] }, null, 2), 'application/json');
}

export function exportAll(convs: Conversation[], format: 'md' | 'json', extra?: Record<string, unknown>) {
  const date = new Date().toISOString().slice(0, 10);
  if (format === 'md') download(`dacs-${date}.md`, convs.map(conversationToMarkdown).join('\n\n---\n\n'), 'text/markdown');
  else download(`dacs-${date}.json`, JSON.stringify({ app: 'dacs', version: 1, exportedAt: Date.now(), conversations: convs, ...extra }, null, 2), 'application/json');
}

/** Lit un fichier d'export JSON (formats : le nôtre, ou un tableau de conversations). */
export async function parseImport(file: File): Promise<{ conversations: Conversation[]; settings?: any }> {
  const data = JSON.parse(await file.text());
  const list: any[] = Array.isArray(data) ? data : data.conversations || [];
  const conversations = list.filter((c) => c && Array.isArray(c.messages)) as Conversation[];
  if (!conversations.length && !data.settings) throw new Error('Aucune conversation reconnue dans ce fichier');
  return { conversations, settings: data.settings };
}
