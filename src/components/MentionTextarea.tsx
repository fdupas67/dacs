/**
 * Zone de saisie avec autocomplétion « @ » (comme l'interface Omni de wan.video) : en tapant « @ »,
 * un panneau liste les éléments citables (miniature + libellé « image1 »…). Flèches pour choisir,
 * Entrée / Tab ou clic pour insérer « @image1 », Échap pour fermer.
 *
 * Extensible : chaque entrée a un type (image, vidéo, audio). Seules les images sont fournies pour
 * l'instant ; les vidéos et pistes audio de référence s'ajouteront à la même liste.
 */
import { useEffect, useId, useRef, useState, type TextareaHTMLAttributes } from 'react';
import { useT } from '../i18n';
import { Icon } from './Icon';

export interface MentionItem {
  type: 'image' | 'video' | 'audio';
  /** Rang dans son type, à partir de 1 (image1, image2…). */
  index: number;
  /** Texte inséré après « @ » (ex. « image1 »). */
  label: string;
  /** Miniature (data URL) ; une icône la remplace si absente. */
  thumb?: string;
}

/** Mot en cours de frappe juste avant le curseur, s'il commence par « @ » : sa position et le texte après « @ ». */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s)@([\p{L}\p{N}_-]*)$/u.exec(text.slice(0, caret));
  return m ? { start: caret - m[2].length - 1, query: m[2] } : null;
}

/** Entrées correspondant au fragment tapé (début du libellé, sans tenir compte de la casse). */
export function filterMentions(items: MentionItem[], query: string): MentionItem[] {
  const q = query.toLowerCase();
  return items.filter((it) => it.label.toLowerCase().startsWith(q));
}

/** Remplace « @fragment » par « @libellé » ; renvoie le nouveau texte et la position du curseur. */
export function insertMention(text: string, start: number, caret: number, label: string): { text: string; caret: number } {
  const after = text.slice(caret);
  const space = after.startsWith(' ') || after.startsWith('\n') ? '' : ' ';
  const ins = `@${label}${space}`;
  return { text: text.slice(0, start) + ins + after, caret: start + ins.length + (space ? 0 : 1) };
}

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (v: string) => void;
  items: MentionItem[];
};

const TYPE_ICON: Record<MentionItem['type'], string> = { image: 'image', video: 'video', audio: 'mic' };

export function MentionTextarea({ value, onValueChange, items, onKeyDown, className, ...rest }: Props) {
  const t = useT();
  const listId = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  /** Position du « @ » refermé avec Échap : le panneau ne se rouvre pas tant qu'on reste sur ce mot. */
  const dismissed = useRef<number | null>(null);
  const pendingCaret = useRef<number | null>(null);

  const matches = q ? filterMentions(items, q.query) : [];
  const open = !!q && matches.length > 0;

  /** Relit le mot sous le curseur (après une frappe, un clic ou un déplacement). */
  const refresh = () => {
    const el = ref.current;
    if (!el) return;
    const found = el.selectionStart === el.selectionEnd ? mentionQuery(el.value, el.selectionStart) : null;
    if (!found || found.start !== dismissed.current) dismissed.current = null;
    const next = found && dismissed.current === null ? found : null;
    if (!next) return setQ(null);
    if (!q || q.start !== next.start || q.query !== next.query) setActive(0);
    setQ(next);
  };

  // Curseur replacé après une insertion (une fois la nouvelle valeur affichée)
  useEffect(() => {
    if (pendingCaret.current === null || !ref.current) return;
    const c = pendingCaret.current;
    pendingCaret.current = null;
    ref.current.focus();
    ref.current.setSelectionRange(c, c);
  }, [value]);

  // Clic en dehors : fermeture
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !wrapRef.current?.contains(e.target as Node) && setQ(null);
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const choose = (it: MentionItem) => {
    const el = ref.current;
    if (!el || !q) return;
    const r = insertMention(value, q.start, el.selectionStart, it.label);
    pendingCaret.current = r.caret;
    setQ(null);
    onValueChange(r.text);
  };

  return (
    <div className="mention-wrap" ref={wrapRef}>
      <textarea
        ref={ref}
        className={className}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          onValueChange(e.target.value);
          requestAnimationFrame(refresh);
        }}
        onSelect={refresh}
        onClick={refresh}
        onKeyDown={(e) => {
          if (open && !e.ctrlKey && !e.metaKey && !e.altKey) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const n = matches.length;
              setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % n : (a - 1 + n) % n));
              return;
            }
            if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
              e.preventDefault();
              choose(matches[Math.min(active, matches.length - 1)]);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              dismissed.current = q!.start;
              setQ(null);
              return;
            }
          }
          onKeyDown?.(e);
        }}
        {...rest}
      />
      {open && (
        <div className="mention-menu" role="listbox" id={listId} aria-label={t('Références à citer')}>
          {matches.map((it, i) => (
            <div
              key={`${it.type}-${it.index}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`mention-item ${i === active ? 'on' : ''}`}
              data-mention={it.label}
              // mousedown : garder le focus dans la zone de saisie
              onMouseDown={(e) => {
                e.preventDefault();
                choose(it);
              }}
              onMouseEnter={() => setActive(i)}
            >
              {it.thumb ? <img src={it.thumb} alt="" /> : <span className="mention-icon"><Icon name={TYPE_ICON[it.type]} size={16} /></span>}
              <span className="mention-label">{it.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
