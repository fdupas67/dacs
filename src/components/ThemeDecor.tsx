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

const patternStyleOf = (bg: string | null) => (bg ? { backgroundImage: `url("${bg}")`, backgroundSize: 'auto' } : undefined);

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
    // La grande collection est entièrement dessinée en SVG : aucune image à chercher
    if (!active || th.grand) return;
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

  // Grande collection : scène en couches (dessinée une fois par thème et par mode, jamais redessinée ensuite)
  const scene = useMemo(() => {
    if (!th.grand) return null;
    const p = th[mode];
    return th.grand.scene[mode].map((l, i) => ({ ...l, html: uniqueIds(paint(l.svg, p), `${th.id}-${mode}-${i}`) }));
  }, [th, mode]);

  // Signaux pour les micro-animations : génération en cours (manomètre) et message envoyé (trajet, encre)
  useEffect(() => {
    if (!active || !th.grand) return;
    const root = document.documentElement;
    let count = Object.keys(useStore.getState().streaming).length;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = (n: number) => {
      if (n > 0) root.dataset.generating = '';
      else delete root.dataset.generating;
    };
    sync(count);
    const unsub = useStore.subscribe((st) => {
      const n = Object.keys(st.streaming).length;
      if (n === count) return;
      if (n > count) {
        root.dataset.grandSent = '';
        clearTimeout(timer);
        timer = setTimeout(() => delete root.dataset.grandSent, 1600);
      }
      count = n;
      sync(n);
    });
    return () => {
      unsub();
      clearTimeout(timer);
      delete root.dataset.generating;
      delete root.dataset.grandSent;
    };
  }, [active, th.grand]);

  if (!active || !d || !corners) return null;
  if (scene)
    return (
      <div className="decor-layer grand" aria-hidden="true" data-theme-decor={th.id}>
        <div className="decor-pattern" style={patternStyleOf(bgImage)} />
        {/* Scène en SVG dessinée dans lib/themesGrand.ts (aucun fichier externe) */}
        <div className="decor-scene">
          {scene.map((l, i) => (
            <div key={i} className={`gs-layer gs-${l.slot} ${l.dense ? 'dense' : ''}`} style={{ opacity: Math.min(l.opacity ?? 0.1, 0.35) }} dangerouslySetInnerHTML={{ __html: l.html }} />
          ))}
          {scene.map((l, i) => (l.mirror ? <div key={`m${i}`} className={`gs-layer gs-${l.slot} mirror ${l.dense ? 'dense' : ''}`} style={{ opacity: Math.min(l.opacity ?? 0.1, 0.35) }} dangerouslySetInnerHTML={{ __html: uniqueIds(l.html, 'm') }} /> : null))}
        </div>
      </div>
    );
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
