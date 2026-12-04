/**
 * Bouton de la barre du haut pour activer / couper la musique d'ambiance du thème décoratif.
 * N'apparaît que si le thème actif a une musique (champ `ambient`). Le clic compte comme
 * interaction de l'utilisateur : le navigateur autorise alors la lecture (voir ThemeMusic).
 */
import { useT } from '../i18n';
import { themeById } from '../lib/themes';
import { useStore } from '../store/store';

export function MusicButton() {
  const t = useT();
  const decorTheme = useStore((s) => s.settings.appearance.decorTheme);
  const on = useStore((s) => !!s.settings.appearance.themeMusic);
  const updateSettings = useStore((s) => s.updateSettings);
  if (!themeById(decorTheme).ambient) return null;
  return (
    <button
      type="button"
      className={`icon-btn ${on ? 'active' : ''}`}
      title={t('Musique d’ambiance')}
      aria-label={t('Musique d’ambiance')}
      aria-pressed={on}
      data-action="toggle-music"
      onClick={() => updateSettings((st) => void (st.appearance.themeMusic = !st.appearance.themeMusic))}
    >
      {on ? (
        // Haut-parleur avec ondes (musique activée)
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 5 6 9H3v6h3l5 4V5z" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 5.5a9 9 0 0 1 0 13" />
        </svg>
      ) : (
        // Haut-parleur barré (musique coupée)
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M11 5 6 9H3v6h3l5 4V5z" />
          <path d="m22 9-6 6" />
          <path d="m16 9 6 6" />
        </svg>
      )}
    </button>
  );
}
