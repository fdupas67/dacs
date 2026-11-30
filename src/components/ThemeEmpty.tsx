/**
 * Écran vide illustré des thèmes de la grande collection (conversation sans message) : dessin SVG du
 * thème, titre et sous-titre. Rien n'est affiché pour les autres thèmes ou si les décorations sont coupées.
 */
import { useMemo } from 'react';
import { paint, themeById, uniqueIds } from '../lib/themes';
import { useStore } from '../store/store';
import { useResolvedMode } from './ThemeDecor';

export function ThemeEmpty() {
  const a = useStore((s) => s.settings.appearance);
  const mode = useResolvedMode();
  const th = themeById(a.decorTheme);
  const empty = th.grand?.empty;
  const html = useMemo(() => (empty ? uniqueIds(paint(empty.art, th[mode]), `empty-${th.id}`) : ''), [empty, th, mode]);
  if (!empty || !a.decorations) return null;
  return (
    <div className="grand-empty" data-grand-empty={th.id} aria-hidden={!empty.title && !empty.subtitle}>
      <div className="grand-empty-art" dangerouslySetInnerHTML={{ __html: html }} />
      {empty.title && <div className="grand-empty-title">{empty.title}</div>}
      {empty.subtitle && <div className="grand-empty-sub">{empty.subtitle}</div>}
    </div>
  );
}
