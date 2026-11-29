/** Miniature chargée seulement quand elle devient visible (grille légère, même avec des centaines d'images). */
import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { thumbUrl } from '../../lib/thumbs';

export function GalleryThumb({ src, alt, ...rest }: { src: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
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
  return <img ref={ref} src={url || 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='} alt={alt} data-missing={missing || undefined} data-thumb-ready={url ? '1' : undefined} draggable={false} {...rest} />;
}
