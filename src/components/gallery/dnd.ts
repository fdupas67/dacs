/** Ce qui est en cours de glisser-déposer dans la galerie (les données d'un glisser ne sont pas lisibles pendant le survol). */
export const drag: { kind: 'images' | 'folder' | null; ids: string[] } = { kind: null, ids: [] };
