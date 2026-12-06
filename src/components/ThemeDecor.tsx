/**
 * Couche de décorations du thème actif : motif de fond (≤ 5 % d'opacité), ornements des quatre
 * coins et animation subtile. Elle est placée SOUS le contenu (jamais par-dessus le texte) et
 * n'existe que si le thème a des décorations et que l'interrupteur « Décorations » est activé.
 * Une image public/themes/<id>/background.png (ou banner.png) remplace le motif SVG si elle existe.
 */
import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { paint, resolveThemeMode, themeById, uniqueIds } from '../lib/themes';
import { useStore } from '../store/store';

/** Mode clair / sombre réellement affiché (suit l'appareil en « Système », l'heure en « Auto »). */
export function useResolvedMode(): 'light' | 'dark' {
  const theme = useStore((s) => s.settings.appearance.theme);
  const [dark, setDark] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setDark(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // En mode « auto », force un nouveau rendu chaque minute pour basculer jour/nuit à l'heure dite.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (theme !== 'auto') return;
    const id = window.setInterval(() => setTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, [theme]);
  return resolveThemeMode(theme, dark);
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

  // Illustration de fond plein cadre (SVG complet fourni, ex. GPT-Image) : inlinée telle quelle,
  // SANS paint ni uniqueIds (elle garde ses couleurs, ses <use href="#…"> et ses animations internes).
  // On force seulement le remplissage du cadre (slice) et on retire ses dimensions fixes.
  const artHtml = useMemo(() => {
    const art = th.grand?.sceneArt?.[mode];
    if (!art) return null;
    return art.replace(/<svg\b[^>]*>/, (tag) =>
      tag
        .replace(/\s(?:width|height|preserveAspectRatio)="[^"]*"/g, '')
        .replace(/<svg\b/, '<svg preserveAspectRatio="xMidYMid slice"'),
    );
  }, [th, mode]);

  // Particules de premier plan (feuilles, pollen…) générées dynamiquement : positionnées en %,
  // leur NOMBRE suit « Densité » et leur TAILLE suit « Taille » — donc constantes quel que soit l'écran.
  const particles = useMemo(() => {
    if (!th.grand?.particles) return null;
    const p = th[mode];
    const density = Math.max(0, a.decorDensity ?? 0.6);
    const scaleF = a.decorScale ?? 1;
    const rand = (n: number) => {
      const h = Math.sin(n * 127.1) * 43758.5453;
      return h - Math.floor(h);
    };
    const out: { html: string; left: number; top: number; size: number; cls: string; delay: number; dur: number; opacity: number; dx: number; rot: number }[] = [];
    th.grand.particles.forEach((pt, ti) => {
      const n = Math.round(pt.count * density);
      const dur = pt.dur ?? 15;
      const fall = pt.anim === 'g-fall';
      for (let i = 0; i < n; i++) {
        const k = ti * 97 + i + 1;
        out.push({
          html: uniqueIds(paint(pt.svg, p), `pt-${th.id}-${mode}-${ti}-${i}`),
          left: Math.round(rand(k * 1.7) * 1000) / 10,
          // Les feuilles qui tombent démarrent au-dessus du cadre et le traversent ; les autres sont réparties.
          top: fall ? Math.round((rand(k * 3.3 + 11) * 22 - 14) * 10) / 10 : Math.round(rand(k * 3.3 + 11) * 1000) / 10,
          size: Math.round(pt.size * scaleF),
          cls: pt.anim || '',
          delay: Math.round(((k * 7.31) % dur) * 10) / 10,
          dur: dur + (k % 5),
          opacity: pt.opacity ?? 1,
          // Dérive horizontale (±) et rotation totale pendant la chute.
          dx: fall ? Math.round((rand(k * 5.1 + 3) - 0.5) * 220) : 0,
          rot: fall ? 220 + Math.round(rand(k * 2.9 + 7) * 320) : 0,
        });
      }
    });
    return out;
  }, [th, mode, a.decorDensity, a.decorScale]);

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
        {/* Fond : illustration plein cadre fournie si présente, sinon scène en couches (lib/themes*.ts) */}
        <div className="decor-scene">
          {artHtml ? (
            <div className="gs-layer gs-full decor-art" dangerouslySetInnerHTML={{ __html: artHtml }} />
          ) : (
            <>
              {scene.map((l, i) => (
                <div key={i} className={`gs-layer gs-${l.slot} ${l.dense ? 'dense' : ''}`} style={{ opacity: Math.min(l.opacity ?? 0.1, 0.35) }} dangerouslySetInnerHTML={{ __html: l.html }} />
              ))}
              {scene.map((l, i) => (l.mirror ? <div key={`m${i}`} className={`gs-layer gs-${l.slot} mirror ${l.dense ? 'dense' : ''}`} style={{ opacity: Math.min(l.opacity ?? 0.1, 0.35) }} dangerouslySetInnerHTML={{ __html: uniqueIds(l.html, 'm') }} /> : null))}
            </>
          )}
          {particles && (
            <div className="decor-particles">
              {particles.map((pc, i) => (
                <div
                  key={`p${i}`}
                  className={`decor-particle ${pc.cls}`}
                  style={{ left: `${pc.left}%`, top: `${pc.top}%`, width: pc.size, height: pc.size, opacity: pc.opacity, animationDelay: `-${pc.delay}s`, animationDuration: `${pc.dur}s`, ['--p-dx' as string]: `${pc.dx}px`, ['--p-rot' as string]: `${pc.rot}deg` } as CSSProperties}
                  dangerouslySetInnerHTML={{ __html: pc.html }}
                />
              ))}
            </div>
          )}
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
