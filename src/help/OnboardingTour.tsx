/**
 * Parcours guidé (bloc 3 de l'aide) : une surcouche assombrie met en valeur un élément réel de
 * l'interface (halo) et une bulle explique son rôle, en 7 étapes.
 *
 * - Démarre seul au premier chargement, quand `dacs:onboardingDone` est absent (après l'assistant
 *   de configuration s'il est ouvert) ; « Passer » ou « Terminer » écrit `dacs:onboardingDone`.
 * - `startOnboardingTour()` le relance à la demande (bouton « Revoir la visite guidée » de l'Aide).
 * - Textes : le français est la clé de traduction (useT), l'anglais est dans src/i18n/en.ts.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';
import { FIRST_LAUNCH, useStore } from '../store/store';

export const ONBOARDING_KEY = 'dacs:onboardingDone';
const START_EVENT = 'dacs:tour-start';

/** Relance le parcours guidé, même s'il a déjà été vu. */
export function startOnboardingTour() {
  window.dispatchEvent(new Event(START_EVENT));
}

interface Step {
  /** Élément visé (sélecteur CSS) ; aucun : bulle centrée. */
  target?: string;
  /** L'élément est dans la barre latérale (à ouvrir sur petit écran). */
  sidebar?: boolean;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    title: 'Bienvenue dans DACS',
    body: 'Ce petit tour vous montre l’essentiel en 7 étapes. Vous pouvez le passer à tout moment et le relancer depuis l’Aide.',
  },
  {
    target: '[data-tour="new-chat"]',
    sidebar: true,
    title: 'Nouvelle conversation',
    body: 'Démarrez une discussion avec le modèle de votre choix. Vos conversations restent enregistrées dans ce navigateur.',
  },
  {
    target: '[data-nav="settings"]',
    sidebar: true,
    title: 'Réglages → Fournisseurs',
    body: 'Branchez vos modèles dans Réglages → Fournisseurs : Ollama en local, ComfyUI pour les images ou une clé API.',
  },
  {
    target: '[data-nav="image"]',
    sidebar: true,
    title: 'Images',
    body: 'Générez des images puis rangez-les dans la galerie : dossiers, tags, export et import en .zip.',
  },
  {
    target: '[data-nav="skills"]',
    sidebar: true,
    title: 'Skills',
    body: 'Des rôles d’experts réutilisables. Activez-en un dans une conversation, ou tapez « / » dans la saisie.',
  },
  {
    target: '[data-tour="theme"]',
    sidebar: true,
    title: 'Thème',
    body: 'Passez du clair au sombre d’un clic. Les thèmes décoratifs se choisissent dans Réglages → Apparence.',
  },
  {
    target: '[data-nav="help"]',
    sidebar: true,
    title: 'Aide',
    body: 'Guides, astuces et raccourcis clavier. Vous pourrez y revoir cette visite quand vous voulez.',
  },
];

const MARGIN = 12; // distance minimale aux bords de l'écran
const GAP = 14; // espace entre l'élément et la bulle
const PAD = 6; // marge du halo autour de l'élément

type Rect = { top: number; left: number; width: number; height: number };

/** Place la bulle à droite, sinon dessous, sinon dessus de l'élément, toujours dans l'écran. */
function placeBubble(r: Rect | null, w: number, h: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampX = (x: number) => Math.max(MARGIN, Math.min(x, vw - w - MARGIN));
  const clampY = (y: number) => Math.max(MARGIN, Math.min(y, vh - h - MARGIN));
  if (!r) return { left: clampX((vw - w) / 2), top: clampY((vh - h) / 2) };
  if (r.left + r.width + GAP + w + MARGIN <= vw) return { left: r.left + r.width + GAP, top: clampY(r.top + r.height / 2 - h / 2) };
  if (r.top + r.height + GAP + h + MARGIN <= vh) return { left: clampX(r.left + r.width / 2 - w / 2), top: r.top + r.height + GAP };
  if (r.top - GAP - h >= MARGIN) return { left: clampX(r.left + r.width / 2 - w / 2), top: r.top - GAP - h };
  // Pas de place autour : en bas de l'écran (l'élément reste visible au-dessus si possible)
  return { left: clampX((vw - w) / 2), top: vh - h - MARGIN };
}

export function OnboardingTour() {
  const t = useT();
  const loaded = useStore((s) => s.loaded);
  const wizardOpen = useStore((s) => s.wizardOpen);
  const wizardDone = useStore((s) => s.settings.setupWizardDone);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const sidebarBefore = useRef<boolean | null>(null);
  const autoTried = useRef(false);

  const begin = useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    sidebarBefore.current = null;
    setStep(0);
    setOpen(true);
  }, []);

  // Relance à la demande
  useEffect(() => {
    window.addEventListener(START_EVENT, begin);
    return () => window.removeEventListener(START_EVENT, begin);
  }, [begin]);

  // Premier chargement : une seule fois, après l'assistant de configuration s'il doit s'ouvrir
  useEffect(() => {
    if (autoTried.current || !loaded || wizardOpen || (FIRST_LAUNCH && !wizardDone)) return;
    autoTried.current = true;
    let seen = true;
    try {
      seen = !!localStorage.getItem(ONBOARDING_KEY);
    } catch {
      /* stockage indisponible : on ne force pas le parcours */
    }
    if (!seen) {
      const id = window.setTimeout(begin, 400);
      return () => window.clearTimeout(id);
    }
  }, [loaded, wizardOpen, wizardDone, begin]);

  const finish = useCallback(() => {
    try {
      localStorage.setItem(ONBOARDING_KEY, 'true');
    } catch {
      /* rien à faire */
    }
    setOpen(false);
    if (sidebarBefore.current !== null) useStore.setState({ sidebarOpen: sidebarBefore.current });
    sidebarBefore.current = null;
    const back = returnFocus.current;
    if (back && document.contains(back)) back.focus();
  }, []);

  const cur = STEPS[step];

  // Petit écran : ouvre la barre latérale pour les étapes qui y pointent
  useEffect(() => {
    if (!open || !cur.sidebar) return;
    const st = useStore.getState();
    if (!st.sidebarOpen) {
      if (sidebarBefore.current === null) sidebarBefore.current = false;
      useStore.setState({ sidebarOpen: true });
    }
  }, [open, cur]);

  // Mesure l'élément visé (et suit redimensionnements, défilement, ouverture de la barre)
  useEffect(() => {
    if (!open) return;
    let raf = 0;
    let first = true;
    const measure = () => {
      const el = cur.target ? (document.querySelector(cur.target) as HTMLElement | null) : null;
      const b = el?.getBoundingClientRect();
      if (!el || !b || b.width === 0 || b.height === 0) return setRect(null);
      if (first) {
        first = false;
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      const nb = el.getBoundingClientRect();
      setRect((r) => (r && r.top === nb.top && r.left === nb.left && r.width === nb.width && r.height === nb.height ? r : { top: nb.top, left: nb.left, width: nb.width, height: nb.height }));
    };
    const loop = () => {
      measure();
      raf = requestAnimationFrame(loop);
    };
    // Suivi continu pendant l'ouverture de la barre latérale (animation), puis à la demande
    loop();
    const stop = window.setTimeout(() => cancelAnimationFrame(raf), 700);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(stop);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, cur]);

  // Place la bulle selon sa taille réelle (et la langue, qui change sa hauteur)
  const lang = useStore((s) => s.settings.behavior.language);
  const place = useCallback(() => {
    if (!bubbleRef.current) return;
    const b = bubbleRef.current.getBoundingClientRect();
    const halo = rect && { top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 };
    const next = placeBubble(halo, b.width, b.height);
    setPos((p) => (p && p.left === next.left && p.top === next.top ? p : next));
  }, [rect]);
  useLayoutEffect(() => {
    if (open) place();
  }, [open, step, lang, place]);
  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, place]);

  // Focus sur le bouton principal à chaque étape
  useEffect(() => {
    if (open) primaryRef.current?.focus();
  }, [open, step]);

  // Clavier : Échap passe, Tab reste dans la bulle, flèches pour naviguer
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish();
        return;
      }
      if (e.key === 'Tab' && bubbleRef.current) {
        const items = [...bubbleRef.current.querySelectorAll<HTMLElement>('button:not([disabled])')];
        if (!items.length) return;
        const i = items.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        const n = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === -1 || i === items.length - 1 ? 0 : i + 1;
        items[n].focus();
        return;
      }
      const inField = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName);
      if (inField) return;
      if (e.key === 'ArrowRight') setStep((x) => Math.min(STEPS.length - 1, x + 1));
      if (e.key === 'ArrowLeft') setStep((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, finish]);

  if (!open) return null;
  const last = step === STEPS.length - 1;
  const halo = rect && { top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 };

  return createPortal(
    <div className={`tour-root ${halo ? '' : 'no-target'}`} data-tour-step={step + 1}>
      {/* Bloque les clics sur l'interface pendant la visite */}
      <div className="tour-shield" aria-hidden="true" />
      {halo && <div className="tour-halo" aria-hidden="true" style={halo} />}
      <div
        ref={bubbleRef}
        className="tour-bubble"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        style={pos ? { left: pos.left, top: pos.top } : { left: MARGIN, top: MARGIN, visibility: 'hidden' }}
      >
        <div className="tour-head">
          <span className="tour-count">{t('Étape {n} sur {total}', { n: step + 1, total: STEPS.length })}</span>
          <button type="button" className="btn small ghost tour-skip" onClick={finish} data-action="tour-skip">
            {t('Passer')}
          </button>
        </div>
        <h2 className="tour-title" id="tour-title">
          {t(cur.title)}
        </h2>
        <p className="tour-body" id="tour-body">
          {t(cur.body)}
        </p>
        <div className="tour-dots" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span key={i} className={i === step ? 'on' : i < step ? 'done' : ''} />
          ))}
        </div>
        <div className="tour-foot">
          <button type="button" className="btn small" onClick={() => setStep(step - 1)} disabled={step === 0} data-action="tour-prev">
            {t('Précédent')}
          </button>
          <button ref={primaryRef} type="button" className="btn small primary" onClick={() => (last ? finish() : setStep(step + 1))} data-action="tour-next">
            {last ? t('Terminer') : t('Suivant')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
