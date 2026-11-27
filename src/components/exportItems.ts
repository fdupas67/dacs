/**
 * Entrées de menu « Exporter en… » (message ou conversation), partagées par le fil, l'en-tête,
 * la barre latérale. Les erreurs (ex. pas de tableau pour Excel) sont affichées en notification.
 */
import { tr } from '../i18n';
import { conversationHasTable, type ExportFormat, exportConversationAs, exportMessageAs, FORMAT_LABELS, hasTable } from '../lib/docExport';
import type { Conversation, Message } from '../providers/types';
import { useStore } from '../store/store';
import type { MenuItem } from './ui';

const ICONS: Record<ExportFormat, string> = { pdf: 'file', docx: 'file', xlsx: 'columns', md: 'download', txt: 'download', json: 'download' };

async function run(fn: () => Promise<unknown> | unknown, label: string) {
  const s = useStore.getState();
  try {
    s.toast(tr('Préparation de l\'export {f}…', { f: label }));
    await fn();
  } catch (e) {
    s.toast(tr('Export impossible : ') + ((e as Error).message || String(e)), 'error');
  }
}

/** Menu d'export d'un message. */
export function messageExportItems(conv: Conversation | null, m: Message): MenuItem[] {
  const table = hasTable(m.content);
  const formats: ExportFormat[] = ['pdf', 'docx', 'xlsx', 'md', 'txt'];
  return [
    { header: tr('Exporter en…') },
    ...formats.map((f) => ({
      label: tr(FORMAT_LABELS[f]),
      icon: ICONS[f],
      disabled: f === 'xlsx' && !table,
      hint: f === 'xlsx' && !table ? tr('aucun tableau') : undefined,
      onClick: () => run(() => exportMessageAs(conv, m, f), FORMAT_LABELS[f]),
    })),
  ];
}

/** Menu d'export d'une conversation entière. */
export function conversationExportItems(c: Conversation): MenuItem[] {
  const table = conversationHasTable(c);
  const formats: ExportFormat[] = ['pdf', 'docx', 'xlsx', 'md', 'txt', 'json'];
  return [
    { header: tr('Exporter la conversation en…') },
    ...formats.map((f) => ({
      label: tr(FORMAT_LABELS[f]),
      icon: ICONS[f],
      disabled: f === 'xlsx' && !table,
      hint: f === 'xlsx' && !table ? tr('aucun tableau') : undefined,
      onClick: () => run(() => exportConversationAs(c, f), FORMAT_LABELS[f]),
    })),
  ];
}
