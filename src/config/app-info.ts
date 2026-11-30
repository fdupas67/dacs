/**
 * Identité de DACS : source UNIQUE de ces informations (à importer partout, ne jamais les recopier).
 * La version vient de package.json (injectée au build par vite.config.ts).
 */
export const APP_NAME = 'DACS';
export const APP_FULL_NAME = 'Digital AI Chat Studio';
/** Version de l'application (package.json ; « dev » hors build, par exemple dans les tests). */
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
export const AUTHOR = 'F. Dupas';
export const COPYRIGHT_YEAR = 2026;
export const COPYRIGHT_TEXT = `© ${COPYRIGHT_YEAR} ${AUTHOR}. Tous droits réservés.`;
export const CHANNEL_NAME = 'Franck D Digital AI';
/** À REMPLACER par l'adresse réelle de la chaîne YouTube. */
export const CHANNEL_URL = '[URL_DE_MA_CHAINE]';
export const LICENSE_NAME = 'Tous droits réservés';

/** L'adresse de la chaîne a-t-elle été renseignée ? */
export const CHANNEL_URL_SET = /^https?:\/\//.test(CHANNEL_URL);

/** Bibliothèque utilisée par DACS (lue au build dans package.json et node_modules). */
export interface ThirdPartyComponent {
  name: string;
  version: string;
  license: string;
}
export const THIRD_PARTY: ThirdPartyComponent[] = typeof __THIRD_PARTY__ !== 'undefined' ? __THIRD_PARTY__ : [];

/** Champs d'identité ajoutés aux manifestes d'export (skills, galerie). */
export const exportIdentity = () => ({ app: APP_NAME, appVersion: APP_VERSION, author: AUTHOR, copyright: COPYRIGHT_TEXT });
