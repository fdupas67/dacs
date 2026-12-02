/**
 * Infobulle contextuelle : petite icône ⓘ discrète qui affiche un texte court au survol (souris),
 * au clic ou au tap (mobile) et au clavier (Entrée / Espace ; Échap ferme). Le texte français
 * fourni est la clé de traduction (useT) ; l'anglais est dans src/i18n/en.ts.
 * `article` ajoute un lien « En savoir plus » vers l'article du panneau d'aide (#/aide/<article>).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';
import { Icon } from './Icon';

export function HelpTip({ fr, article }: { fr: string; article?: string }) {
  const t = useT();
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  /** Ouvert par un clic / tap (reste ouvert) ou seulement par le survol. */
  const pinned = useRef(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>();
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);

  // Position : sous l'icône (au-dessus s'il manque de place), toujours dans l'écran
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      const w = Math.min(300, window.innerWidth - 16);
      const h = tip.current?.offsetHeight || 80;
      const above = r.bottom + 8 + h > window.innerHeight && r.top - 8 - h > 0;
      const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
      setPos({ left, top: above ? r.top - 8 - h : r.bottom + 8, above });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  // Échap, ou un clic / tap ailleurs, ferme l'infobulle
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
      btn.current?.focus();
    };
    const away = (e: PointerEvent) => {
      const n = e.target as Node;
      if (!btn.current?.contains(n) && !tip.current?.contains(n)) close();
    };
    window.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', away, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', away, true);
    };
  }, [open]);

  const close = () => {
    pinned.current = false;
    setOpen(false);
  };
  const hover = (on: boolean) => {
    clearTimeout(hoverTimer.current);
    if (pinned.current) return;
    hoverTimer.current = setTimeout(() => setOpen(on), on ? 120 : 160);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`help-tip ${open ? 'open' : ''}`}
        aria-label={t('Aide contextuelle')}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        data-help-tip=""
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (open && pinned.current) close();
          else {
            pinned.current = true;
            setOpen(true);
          }
        }}
        onPointerEnter={(e) => e.pointerType === 'mouse' && hover(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && hover(false)}
      >
        <Icon name="info" size={14} />
      </button>
      {open &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="tooltip"
            className={`help-tip-bubble ${pos?.above ? 'above' : ''}`}
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
            onPointerEnter={(e) => e.pointerType === 'mouse' && hover(true)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && hover(false)}
          >
            <span>{t(fr)}</span>
            {article && (
              <a href={`#/aide/${article}`} className="help-tip-more" onClick={close}>
                {t('En savoir plus')} →
              </a>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
