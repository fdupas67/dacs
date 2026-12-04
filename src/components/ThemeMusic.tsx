/**
 * Musique d'ambiance du thème décoratif (optionnelle) : public/themes/<id>/ambient.mp3, jouée en
 * boucle à faible volume quand le thème en a une ET que « Musique d'ambiance » est activée.
 * - fondu doux à l'activation, à la coupure et au changement de thème (baisser → changer → remonter) ;
 * - le fichier n'est chargé qu'au moment de jouer (preload="none") ;
 * - le navigateur bloque la lecture automatique : on réessaie à la première interaction ;
 * - pause quand l'onglet est masqué, reprise au retour.
 */
import { useEffect, useRef } from 'react';
import { themeById } from '../lib/themes';
import { useStore } from '../store/store';

const FADE_MS = 900;
const clamp01 = (n: number) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

/** Adresse de la musique d'un thème (même convention que ses images). */
export const ambientUrl = (themeId: string) => `${import.meta.env.BASE_URL}themes/${themeId}/ambient.mp3`;

/** Volume réel : réglage de l'utilisateur × volume propre au thème (1 s'il n'en a pas). */
export function musicVolume(userVolume: number | undefined, themeVolume: number | undefined) {
  return clamp01((userVolume ?? 0.2) * (themeVolume ?? 1));
}

export function ThemeMusic() {
  const themeId = useStore((s) => s.settings.appearance.decorTheme);
  const enabled = useStore((s) => s.settings.appearance.themeMusic);
  const userVolume = useStore((s) => s.settings.appearance.themeMusicVolume);
  const theme = themeById(themeId);
  const ambient = theme.ambient;
  const src = ambient ? ambientUrl(theme.id) : '';
  const target = enabled && ambient ? musicVolume(userVolume, ambient.volume) : 0;

  const audioRef = useRef<HTMLAudioElement>(null);
  const timer = useRef<number | null>(null);
  /** La musique doit jouer (activée, thème musical, volume > 0). */
  const wanted = useRef(false);
  const targetRef = useRef(0);
  targetRef.current = target;

  /** Fondu du volume vers `to`, puis `done`. */
  const fade = (to: number, ms: number, done?: () => void) => {
    const el = audioRef.current;
    if (!el) return;
    if (timer.current) window.clearInterval(timer.current);
    const from = el.volume;
    const steps = Math.max(1, Math.round(ms / 30));
    let i = 0;
    timer.current = window.setInterval(() => {
      i++;
      el.volume = clamp01(from + ((to - from) * i) / steps);
      if (i >= steps) {
        if (timer.current) window.clearInterval(timer.current);
        timer.current = null;
        done?.();
      }
    }, 30);
  };

  /** Lance la lecture (silencieusement refusée tant que l'utilisateur n'a pas interagi) puis remonte le volume. */
  const start = () => {
    const el = audioRef.current;
    if (!el || document.hidden) return;
    if (el.paused) el.volume = 0;
    el.play()
      .then(() => fade(targetRef.current, FADE_MS))
      .catch(() => {
        /* lecture automatique bloquée : nouvel essai à la prochaine interaction */
      });
  };

  // Activation, coupure, volume et changement de thème
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const active = !!src && target > 0;
    wanted.current = active;
    if (!active) {
      if (!el.paused) fade(0, FADE_MS, () => el.pause());
      return;
    }
    if (el.dataset.src !== src) {
      // Fondu enchaîné : baisser l'ancienne musique, changer de fichier, remonter la nouvelle
      const swap = () => {
        el.pause();
        el.src = src;
        el.dataset.src = src;
        el.volume = 0;
        start();
      };
      if (!el.paused && el.volume > 0) fade(0, FADE_MS / 2, swap);
      else swap();
    } else if (el.paused) start();
    else fade(target, FADE_MS / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, target]);

  // Lecture automatique bloquée : on réessaie à la première interaction de l'utilisateur
  useEffect(() => {
    const retry = () => {
      const el = audioRef.current;
      if (wanted.current && el && el.paused && el.src) start();
    };
    window.addEventListener('pointerdown', retry);
    window.addEventListener('keydown', retry);
    return () => {
      window.removeEventListener('pointerdown', retry);
      window.removeEventListener('keydown', retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Onglet masqué : pause ; retour : reprise si la musique était active
  useEffect(() => {
    const onVis = () => {
      const el = audioRef.current;
      if (!el) return;
      if (document.hidden) {
        if (timer.current) window.clearInterval(timer.current);
        el.pause();
      } else if (wanted.current && el.src) start();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => void (timer.current && window.clearInterval(timer.current)), []);

  return <audio ref={audioRef} loop preload="none" hidden aria-hidden="true" data-field="theme-music" />;
}
