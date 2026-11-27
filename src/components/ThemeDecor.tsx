/**
 * Couche de décorations du thème actif : motif de fond (≤ 5 % d'opacité), ornements des quatre
 * coins et animation subtile. Elle est placée SOUS le contenu (jamais par-dessus le texte) et
 * n'existe que si le thème a des décorations et que l'interrupteur « Décorations » est activé.
 * Une image public/themes/<id>/background.png (ou banner.png) remplace le motif SVG si elle existe.
 */
import { memo, useEffect, useMemo, useState } from 'react';
import { paint, themeById, uniqueIds } from '../lib/themes';
import { useStore } from '../store/store';

/** Mode clair / sombre réellement affiché (suit l'appareil en mode « Système »). */
export function useResolvedMode(): 'light' | 'dark' {
  const theme = useStore((s) => s.settings.appearance.theme);
  const [dark, setDark] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setDark(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return theme === 'system' ? (dark ? 'dark' : 'light') : theme;
}

/** Résultat (mis en cache) du test d'existence d'une image de thème. */
const probed = new Map<string, Promise<boolean>>();
function imageExists(url: string): Promise<boolean> {
  if (!probed.has(url))
    probed.set(
      url,
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = url;
      }),
    );
  return probed.get(url)!;
}

export const ThemeDecor = memo(function ThemeDecor() {
  const a = useStore((s) => s.settings.appearance);
  const mode = useResolvedMode();
  const th = themeById(a.decorTheme);
  const d = th.decor;
  const active = th.id !== 'classic' && a.decorations && !!d;
  const [bgImage, setBgImage] = useState<string | null>(null);

  // Images optionnelles du thème (repli automatique sur les motifs SVG si elles sont absentes)
  useEffect(() => {
    setBgImage(null);
    const root = document.documentElement;
    if (!active) return;
    let alive = true;
    const base = `./themes/${th.id}/`;
    const bg = base + (th.images?.background || 'background.png');
    const banner = base + (th.images?.banner || 'banner.png');
    imageExists(bg).then((ok) => alive && ok && setBgImage(bg));
    imageExists(banner).then((ok) => {
      if (alive && ok) root.style.setProperty('--decor-header', `url("${banner}")`);
    });
    return () => {
      alive = false;
    };
  }, [active, th.id, mode, th.images?.background, th.images?.banner]);

  const corners = useMemo(() => {
    if (!d) return null;
    const p = th[mode];
    return { top: paint(d.cornerTop, p), bottom: paint(d.cornerBottom, p) };
  }, [d, th, mode]);

  if (!active || !d || !corners) return null;
  const patternStyle = bgImage ? { backgroundImage: `url("${bgImage}")`, backgroundSize: 'auto' } : undefined;
  return (
    <div className="decor-layer" aria-hidden="true" data-anim={d.animation?.name} data-anim-on={d.animation?.on} data-theme-decor={th.id}>
      <div className={`decor-pattern ${d.patternMode === 'bottom' && !bgImage ? 'bottom' : ''}`} style={patternStyle} />
      {/* Dessins SVG originaux définis dans lib/themes.ts (aucun contenu externe) */}
      <div className="decor-corner tl top" dangerouslySetInnerHTML={{ __html: uniqueIds(corners.top, 'tl') }} />
      <div className="decor-corner tr top" dangerouslySetInnerHTML={{ __html: uniqueIds(corners.top, 'tr') }} />
      <div className="decor-corner bl bottom" dangerouslySetInnerHTML={{ __html: uniqueIds(corners.bottom, 'bl') }} />
      <div className="decor-corner br bottom" dangerouslySetInnerHTML={{ __html: uniqueIds(corners.bottom, 'br') }} />
    </div>
  );
});
