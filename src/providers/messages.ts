/**
 * Aides de conversion des messages internes vers les formats des API.
 */
import type { Attachment, GenParams, Message, ParamKey } from './types';

/** Texte des pièces jointes non-image (PDF extraits, fichiers texte) à joindre au message. */
export function filesAsText(atts: Attachment[] | undefined, skipKinds: Attachment['kind'][] = []): string {
  if (!atts?.length) return '';
  return atts
    .filter((a) => a.kind !== 'image' && !skipKinds.includes(a.kind))
    .map((a) => (a.text ? `\n\n--- Fichier joint : ${a.name} ---\n${a.text}\n--- Fin du fichier ---` : `\n\n[Fichier joint non lisible : ${a.name} (${a.mime})]`))
    .join('');
}

export const imagesOf = (m: Message) => (m.attachments || []).filter((a) => a.kind === 'image' && a.dataUrl);

/** Indique si un paramètre doit être envoyé (case "envoyer" cochée, vrai par défaut). */
export function shouldSend(p: GenParams, key: ParamKey): boolean {
  return p.sendFlags?.[key] !== false;
}

/** Construit le prompt système complet (instructions + résumé du contexte long). */
export function systemText(p: GenParams, summary?: string): string {
  let s = p.systemPrompt || '';
  if (summary) s += (s ? '\n\n' : '') + `Résumé de la conversation précédente :\n${summary}`;
  if (p.responseFormat === 'json') s += (s ? '\n\n' : '') + 'Réponds uniquement avec un objet JSON valide.';
  return s;
}
