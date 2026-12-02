/** Composants d'interface réutilisables : modale, interrupteur, curseur, menu, onglets segmentés… */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';
import { useStore } from '../store/store';
import { Icon } from './Icon';

export function Modal({ title, onClose, children, footer, wide, icon }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; icon?: string }) {
  const t = useT();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          {icon && <Icon name={icon} />}
          <div className="grow ellipsis">{title}</div>
          <button className="icon-btn" onClick={onClose} aria-label={t('Fermer')} title={t('Fermer')}>
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className="switch" style={disabled ? { opacity: 0.5 } : undefined}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
      {label && <span>{label}</span>}
    </label>
  );
}

/**
 * Curseur + champ numérique synchronisés.
 * clampInput : le champ accepte toute valeur saisie dans [min, max] (sans arrondi au pas du curseur) ;
 * une valeur hors bornes est ramenée à la borne la plus proche en quittant le champ (ou avec Entrée).
 */
export function Slider({ value, onChange, min, max, step = 1, disabled, clampInput, inputWidth }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; disabled?: boolean; clampInput?: boolean; inputWidth?: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text);
    if (clampInput && text !== '' && !isNaN(n)) {
      const c = Math.min(max, Math.max(min, Math.round(n)));
      if (c !== value) onChange(c);
      setText(String(c));
      return;
    }
    setText(String(value));
  };
  return (
    <div className="slider-row">
      <input type="range" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      <input
        className="input"
        type="number"
        min={min}
        max={clampInput ? max : undefined}
        step={clampInput ? 1 : step}
        value={text}
        disabled={disabled}
        style={inputWidth ? { width: inputWidth } : undefined}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value === '' || isNaN(n)) return;
          // Avec bornes : seules les valeurs déjà dans la plage s'appliquent pendant la frappe
          if (!clampInput || (n >= min && n <= max)) onChange(clampInput ? Math.round(n) : n);
        }}
        onKeyDown={(e) => clampInput && e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
        onBlur={commit}
      />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export interface MenuItem {
  label?: ReactNode;
  icon?: string;
  onClick?: () => void;
  danger?: boolean;
  separator?: boolean;
  header?: string;
  hint?: ReactNode;
  disabled?: boolean;
}

/** Menu contextuel positionné près de son ancre. */
export function Menu({ anchor, items, onClose, align = 'left' }: { anchor: HTMLElement | null; items: MenuItem[]; onClose: () => void; align?: 'left' | 'right' }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: -9999, left: -9999 });
  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const r = anchor.getBoundingClientRect();
    const m = ref.current.getBoundingClientRect();
    let left = align === 'right' ? r.right - m.width : r.left;
    let top = r.bottom + 4;
    if (top + m.height > window.innerHeight - 8) top = Math.max(8, r.top - m.height - 4);
    left = Math.max(8, Math.min(left, window.innerWidth - m.width - 8));
    setPos({ top, left });
  }, [anchor, align]);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    setTimeout(() => document.addEventListener('mousedown', close), 0);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', key);
    };
  }, [anchor, onClose]);
  return createPortal(
    <div className="menu" ref={ref} style={pos} role="menu">
      {items.map((it, i) =>
        it.separator ? (
          <div key={i} className="menu-sep" />
        ) : it.header ? (
          <div key={i} className="menu-label">
            {it.header}
          </div>
        ) : (
          <button
            key={i}
            role="menuitem"
            className={`menu-item ${it.danger ? 'danger' : ''}`}
            disabled={it.disabled}
            style={it.disabled ? { opacity: 0.5 } : undefined}
            onClick={() => {
              onClose();
              it.onClick?.();
            }}
          >
            {it.icon && <Icon name={it.icon} size={16} />}
            <span className="grow">{it.label}</span>
            {it.hint && <span className="muted small">{it.hint}</span>}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}

/** Bouton qui ouvre un menu. */
export function MenuButton({ items, children, className = 'icon-btn', title, align }: { items: MenuItem[] | (() => MenuItem[]); children: ReactNode; className?: string; title?: string; align?: 'left' | 'right' }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        className={`${className} ${anchor ? 'open' : ''}`}
        title={title}
        aria-label={title}
        onClick={(e) => {
          e.stopPropagation();
          setAnchor(anchor ? null : e.currentTarget);
        }}
      >
        {children}
      </button>
      {anchor && <Menu anchor={anchor} items={typeof items === 'function' ? items() : items} onClose={() => setAnchor(null)} align={align} />}
    </>
  );
}

/** Boîtes de confirmation et de saisie globales + notifications. */
export function GlobalDialogs() {
  const t = useT();
  const confirmState = useStore((s) => s.confirmState);
  const promptState = useStore((s) => s.promptState);
  const toasts = useStore((s) => s.toasts);
  const [val, setVal] = useState('');
  useEffect(() => setVal(promptState?.value || ''), [promptState]);
  return (
    <>
      {confirmState && (
        <Modal
          title={t('Confirmation')}
          icon="alert"
          onClose={() => confirmState.resolve(false)}
          footer={
            <>
              <button className="btn" onClick={() => confirmState.resolve(false)}>
                {t('Annuler')}
              </button>
              <button className={`btn ${confirmState.danger ? 'primary' : 'primary'}`} style={confirmState.danger ? { background: 'var(--danger)', borderColor: 'var(--danger)' } : undefined} autoFocus onClick={() => confirmState.resolve(true)}>
                {t('Confirmer')}
              </button>
            </>
          }
        >
          <p style={{ margin: 0 }}>{confirmState.text}</p>
        </Modal>
      )}
      {promptState && (
        <Modal
          title={promptState.title}
          onClose={() => promptState.resolve(null)}
          footer={
            <>
              <button className="btn" onClick={() => promptState.resolve(null)}>
                {t('Annuler')}
              </button>
              <button className="btn primary" onClick={() => promptState.resolve(val)}>
                {t('Valider')}
              </button>
            </>
          }
        >
          <input className="input" autoFocus value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && promptState.resolve(val)} />
        </Modal>
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((x) => (
          <div key={x.id} className={`toast ${x.kind}`}>
            <Icon name={x.kind === 'error' ? 'alert' : x.kind === 'success' ? 'check' : 'info'} size={16} />
            <span>{x.text}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** Visionneuse d'image plein écran. */
/** Image en grand. `onInfo` (optionnel) ajoute un bouton « Infos » (métadonnées de l'image). */
export function Lightbox({ src, onClose, onInfo }: { src: string; onClose: () => void; onInfo?: () => void }) {
  const t = useT();
  useEffect(() => {
    // Échap ferme la vue en grand, sauf si un panneau est ouvert par-dessus (il se ferme d'abord)
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop') && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="lightbox" onClick={onClose}>
      <img src={src} alt="" />
      {onInfo && (
        <button
          type="button"
          className="btn small lightbox-info"
          onClick={(e) => {
            e.stopPropagation();
            onInfo();
          }}
          data-action="lightbox-info"
        >
          <Icon name="info" size={14} /> {t('Infos')}
        </button>
      )}
    </div>,
    document.body,
  );
}

/** Ligne de réglage (libellé + description à gauche, contrôle à droite). */
export function SettingRow({ label, desc, children }: { label: ReactNode; desc?: ReactNode; children: ReactNode }) {
  return (
    <div className="setting-row">
      <div style={{ minWidth: 0, flex: '1 1 260px' }}>
        <div className="label">{label}</div>
        {desc && <div className="desc">{desc}</div>}
      </div>
      <div className="control">{children}</div>
    </div>
  );
}
