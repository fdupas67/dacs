/** Ce qui est en cours de glisser-déposer dans la galerie (les données d'un glisser ne sont pas lisibles pendant le survol). */
export const drag: { kind: 'images' | 'folder' | null; ids: string[] } = { kind: null, ids: [] };

/**
 * Type dédié pour glisser une image de la galerie vers une zone de références (panneau Vidéo).
 * Distinct du glisser-déposer de tri ci-dessus, qui reste inchangé.
 */
export const GALLERY_IMAGE_MIME = 'application/x-dacs-gallery-image';

/** Type dédié pour glisser une VIDÉO de la galerie vers la zone « vidéo source » (panneau Vidéo). */
export const GALLERY_VIDEO_MIME = 'application/x-dacs-gallery-video';
