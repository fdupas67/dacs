/** Version affichée de DACS (celle de package.json ; « dev » hors build, par exemple dans les tests). */
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
