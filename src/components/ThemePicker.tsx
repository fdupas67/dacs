/**
 * Sélecteur de thème décoratif (Réglages → Apparence) : une carte par thème avec un aperçu
 * miniature de sa variante claire (à gauche) et sombre (à droite), et l'interrupteur « Décorations ».
 */
import { useT } from '../i18n';
import { paint, svgUrl, THEMES, uniqueIds, type DecorTheme, type ThemePalette } from '../lib/themes';
import { useStore } from '../store/store';
import { Icon } from './Icon';

function PreviewHalf({ th, p, side }: { th: DecorTheme; p: ThemePalette; side: string }) {
  const d = th.decor;
  const r = th.shape === 'square' ? 2 : Math.min(8, th.radius.bubble / 2.5);
  return (
    <div className="theme-preview-half" style={{ background: p.bg }}>
      <div className="tp-side" style={{ background: p.bgSidebar, borderRight: `1px solid ${p.border}` }} />
      <div className="tp-main">
        {d && <div className="tp-pattern" style={{ backgroundImage: svgUrl(paint(d.pattern, p)), backgroundSize: d.patternMode === 'bottom' ? '100% 60%' : undefined, backgroundPosition: d.patternMode === 'bottom' ? 'bottom' : undefined, backgroundRepeat: d.patternMode === 'bottom' ? 'no-repeat' : undefined }} />}
        {d && <div className="tp-head" style={{ background: `${svgUrl(paint(d.header, p))} repeat-x left bottom / auto 6px` }} />}
        {d && <div className="tp-corner" dangerouslySetInnerHTML={{ __html: uniqueIds(paint(d.cornerTop, p), `pv-${th.id}-${side}`) }} />}
        <div className="tp-text" style={{ color: p.text, fontFamily: th.fonts?.accent }}>Aa</div>
        <div className="tp-bubble user" style={{ background: p.userBubble, borderRadius: r }} />
        <div className="tp-bubble bot" style={{ background: p.assistantBubble, border: `1px solid ${p.border}`, borderRadius: r }} />
        <div className="tp-btn" style={{ background: p.accent, borderRadius: Math.min(4, r) }} />
      </div>
    </div>
  );
}

export function ThemePicker() {
  const t = useT();
  const s = useStore();
  const a = s.settings.appearance;
  const favorites = a.favoriteThemes || [];
  // Favoris en tête (ordre stable sinon) : on trie une copie, jamais THEMES lui-même.
  const ordered = [...THEMES].sort((x, y) => Number(favorites.includes(y.id)) - Number(favorites.includes(x.id)));
  const toggleFavorite = (id: string) =>
    s.updateSettings((st) => {
      const list = st.appearance.favoriteThemes || (st.appearance.favoriteThemes = []);
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1);
      else list.push(id);
    });
  return (
    <div className="theme-grid" role="radiogroup" aria-label={t('Thème décoratif')}>
      {ordered.map((th) => {
        const on = (a.decorTheme || 'classic') === th.id;
        const fav = favorites.includes(th.id);
        return (
          <button
            key={th.id}
            type="button"
            role="radio"
            aria-checked={on}
            className={`theme-card ${on ? 'on' : ''}`}
            title={t(th.description)}
            data-theme-id={th.id}
            onClick={() => s.updateSettings((st) => void (st.appearance.decorTheme = th.id))}
          >
            <span
              role="button"
              tabIndex={0}
              className={`theme-fav-btn ${fav ? 'on' : ''}`}
              aria-pressed={fav}
              aria-label={t(fav ? 'Retirer des favoris' : 'Ajouter aux favoris')}
              title={t(fav ? 'Retirer des favoris' : 'Ajouter aux favoris')}
              onClick={(e) => {
                e.stopPropagation();
                toggleFavorite(th.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  toggleFavorite(th.id);
                }
              }}
            >
              <Icon name="star" size={14} />
            </span>
            {th.grand ? (
              // Grande collection : mini-scène représentative (avec les teintes claire et sombre en pastilles)
              <div className="theme-preview grand" aria-hidden="true">
                <div
                  className="tp-scene"
                  dangerouslySetInnerHTML={{
                    // Si le thème a une illustration de fond, on l'utilise comme vignette (telle quelle, sans uniqueIds
                    // qui casserait ses <use href>) ; sinon la mini-scène dessinée.
                    __html: th.grand.sceneArt?.dark
                      ? th.grand.sceneArt.dark.replace(/<svg\b[^>]*>/, (tag) =>
                          tag.replace(/\s(?:width|height|preserveAspectRatio)="[^"]*"/g, '').replace(/<svg\b/, '<svg preserveAspectRatio="xMidYMid slice"'),
                        )
                      : uniqueIds(th.grand.thumb, `th-${th.id}`),
                  }}
                />
                <span className="tp-swatches">
                  <i style={{ background: th.light.bg, borderColor: th.light.accent }} />
                  <i style={{ background: th.dark.bg, borderColor: th.dark.accent }} />
                </span>
              </div>
            ) : (
              <div className="theme-preview" aria-hidden="true">
                <PreviewHalf th={th} p={th.light} side="l" />
                <PreviewHalf th={th} p={th.dark} side="d" />
              </div>
            )}
            <span className="theme-card-name">
              <span aria-hidden="true">{th.icon}</span> {t(th.name)}
              {on && <Icon name="check" size={15} className="check" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
