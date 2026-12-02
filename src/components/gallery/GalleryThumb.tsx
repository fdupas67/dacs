/** Miniature chargée seulement quand elle devient visible (grille légère, même avec des centaines d'images). */
import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { thumbUrl } from '../../lib/thumbs';
import { GALLERY_IMAGE_MIME } from './dnd';

/**
 * `dragId` (optionnel) : la miniature devient glissable vers une zone de références ; elle écrit
 * l'id de l'image sous le type dédié GALLERY_IMAGE_MIME. L'événement remonte ensuite tel quel à la
 * carte de la galerie, dont le glisser-déposer de tri reste inchangé.
 */
export function GalleryThumb({ src, alt, dragId, onDragStart, ...rest }: { src: string; dragId?: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const ref = useRef<HTMLImageElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return setVisible(true);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (setVisible(true), io.disconnect()), { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    let live = true;
    thumbUrl(src).then((u) => live && (u ? setUrl(u) : setMissing(true)));
    return () => {
      live = false;
    };
  }, [visible, src]);
  // Image transparente tant que la miniature n'est pas prête (garde la place dans la grille)
  return (
    <img
      ref={ref}
      src={url || 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='} alt={alt} data-missing={missing || undefined} data-thumb-ready={url ? '1' : undefined}
      draggable={!!dragId}
      onDragStart={(e) => {
        if (dragId) e.dataTransfer.setData(GALLERY_IMAGE_MIME, dragId);
        onDragStart?.(e);
      }}
      {...rest}
    />
  );
}
