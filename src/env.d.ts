/** Version de l'application (package.json), injectée par Vite au moment du build. */
declare const __APP_VERSION__: string;
/** Bibliothèques utilisées (nom, version, licence), lues au build dans package.json et node_modules. */
declare const __THIRD_PARTY__: { name: string; version: string; license: string }[];
