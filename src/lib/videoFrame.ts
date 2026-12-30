/**
 * Première image (t = 0) d'une vidéo, en PNG : sert de vignette « poster » dans la galerie quand une
 * vidéo n'a pas d'image de rattachement.
 */
export function firstFrame(blob: Blob, timeoutMs = 8000): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      fn();
    };
    const timer = window.setTimeout(() => finish(() => reject(new Error('Impossible de lire la première image de la vidéo.'))), timeoutMs);
    const grab = () => {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return;
      try {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d')!.drawImage(video, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/png');
        finish(() => resolve({ dataUrl, width: w, height: h }));
      } catch (e) {
        finish(() => reject(e));
      }
    };
    // La première image est disponible dès « loadeddata » (t = 0) ; « seeked » sert de repli
    video.addEventListener('loadeddata', grab, { once: true });
    video.addEventListener('seeked', grab, { once: true });
    video.addEventListener('error', () => finish(() => reject(new Error('Impossible de lire la première image de la vidéo.'))), { once: true });
    video.src = url;
    video.currentTime = 0;
  });
}

/**
 * Dernière image d'une vidéo, en PNG : sert à enchaîner les plans (la fin d'un plan devient l'image
 * de départ du suivant). On se positionne juste avant la fin puis on capture à « seeked ».
 */
export function lastFrame(blob: Blob, timeoutMs = 10000): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      fn();
    };
    const timer = window.setTimeout(() => finish(() => reject(new Error('Impossible de lire la dernière image de la vidéo.'))), timeoutMs);
    const grab = () => {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return;
      try {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d')!.drawImage(video, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/png');
        finish(() => resolve({ dataUrl, width: w, height: h }));
      } catch (e) {
        finish(() => reject(e));
      }
    };
    const seekEnd = () => {
      const d = video.duration;
      // Durée connue : on vise juste avant la fin. Durée inconnue (certains conteneurs renvoient
      // Infinity) : on demande une position très au-delà, le navigateur la ramène à la fin réelle.
      video.currentTime = isFinite(d) && d > 0 ? Math.max(0, d - 0.05) : 1e6;
    };
    video.addEventListener('loadedmetadata', seekEnd, { once: true });
    video.addEventListener('seeked', grab, { once: true });
    video.addEventListener('error', () => finish(() => reject(new Error('Impossible de lire la dernière image de la vidéo.'))), { once: true });
    video.src = url;
  });
}
