/**
 * Indicateur « chargement du modèle » (Ollama local pas encore en mémoire), distinct de l'indicateur
 * habituel de génération : une icône animée en SVG + CSS (rotation et grains en CSS, pas de calcul
 * image par image), le temps écoulé et un message d'explication.
 *
 * Variantes par thème : ajoutez une entrée dans LOADING_ICONS (id du thème → composant d'icône).
 */
import { useEffect, useState, type ComponentType } from 'react';
import { useT } from '../i18n';
import { useStore } from '../store/store';

/** Chronomètre à l'ancienne : boîtier laiton, cadran gravé, aiguille des secondes animée en CSS. */
export function StopwatchIcon() {
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const a = (i * Math.PI) / 30;
    const long = i % 5 === 0;
    const r1 = long ? 30 : 32.5;
    const x1 = 50 + r1 * Math.sin(a);
    const y1 = 56 - r1 * Math.cos(a);
    const x2 = 50 + 35 * Math.sin(a);
    const y2 = 56 - 35 * Math.cos(a);
    return <line key={i} x1={x1.toFixed(2)} y1={y1.toFixed(2)} x2={x2.toFixed(2)} y2={y2.toFixed(2)} strokeWidth={long ? 1.6 : 0.7} />;
  });
  return (
    <svg className="loader-icon stopwatch" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="sw-brass" cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#f3d98a" />
          <stop offset="0.55" stopColor="#c99a3a" />
          <stop offset="1" stopColor="#7a5a1c" />
        </radialGradient>
        <radialGradient id="sw-dial" cx="45%" cy="40%" r="70%">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="1" stopColor="#ece0c4" />
        </radialGradient>
      </defs>
      {/* Couronne et poussoirs */}
      <rect x="45" y="6" width="10" height="7" rx="1.5" fill="url(#sw-brass)" stroke="#5c4413" strokeWidth="0.8" />
      <circle cx="50" cy="5" r="3.6" fill="none" stroke="#7a5a1c" strokeWidth="1.6" />
      <rect x="21" y="16" width="7" height="5" rx="1.2" transform="rotate(-40 24.5 18.5)" fill="url(#sw-brass)" stroke="#5c4413" strokeWidth="0.8" />
      <rect x="72" y="16" width="7" height="5" rx="1.2" transform="rotate(40 75.5 18.5)" fill="url(#sw-brass)" stroke="#5c4413" strokeWidth="0.8" />
      {/* Boîtier et cadran */}
      <circle cx="50" cy="56" r="43" fill="url(#sw-brass)" stroke="#5c4413" strokeWidth="1.2" />
      <circle cx="50" cy="56" r="38.5" fill="url(#sw-dial)" stroke="#8a6a24" strokeWidth="1" />
      <circle cx="50" cy="56" r="36.5" fill="none" stroke="#b89a5a" strokeWidth="0.5" strokeDasharray="0.6 1.4" />
      <g stroke="#3b2d14">{ticks}</g>
      <g fill="#3b2d14" fontSize="6.5" fontFamily="Georgia, 'Times New Roman', serif" textAnchor="middle">
        <text x="50" y="31">60</text>
        <text x="74" y="58.5">15</text>
        <text x="50" y="86">30</text>
        <text x="26" y="58.5">45</text>
      </g>
      {/* Petit cadran des minutes */}
      <circle cx="50" cy="68" r="7" fill="none" stroke="#8a6a24" strokeWidth="0.7" />
      <g className="sw-minute">
        <line x1="50" y1="68" x2="50" y2="62.5" stroke="#3b2d14" strokeWidth="1" strokeLinecap="round" />
      </g>
      {/* Aiguille des secondes (rotation CSS, un pas par seconde) */}
      <g className="sw-hand">
        <line x1="50" y1="62" x2="50" y2="24" stroke="#8b1e12" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="50" cy="24" r="1.2" fill="#8b1e12" />
      </g>
      <circle cx="50" cy="56" r="2.6" fill="#5c4413" />
      <circle cx="50" cy="56" r="1" fill="#f3d98a" />
    </svg>
  );
}

/** Sablier (thème Léonard de Vinci) : le sable s'écoule puis le sablier se retourne, en CSS. */
export function HourglassIcon() {
  return (
    <svg className="loader-icon hourglass" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="hg-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9a6b3c" />
          <stop offset="1" stopColor="#5b3a1e" />
        </linearGradient>
        <clipPath id="hg-top">
          <path d="M33 17H67C67 32 56 40 51.2 49H48.8C44 40 33 32 33 17Z" />
        </clipPath>
        <clipPath id="hg-bottom">
          <path d="M48.8 51H51.2C56 60 67 68 67 83H33C33 68 44 60 48.8 51Z" />
        </clipPath>
      </defs>
      <g className="hg-glass">
        {/* Verre */}
        <path d="M33 17H67C67 32 56 40 51.2 50C56 60 67 68 67 83H33C33 68 44 60 48.8 50C44 40 33 32 33 17Z" fill="rgba(240,228,200,0.35)" stroke="#6b4a2b" strokeWidth="1.3" />
        {/* Sable du haut (diminue) */}
        <g clipPath="url(#hg-top)">
          <rect className="hg-sand-top" x="30" y="24" width="40" height="26" fill="#c9a26a" />
        </g>
        {/* Sable du bas (s'accumule) */}
        <g clipPath="url(#hg-bottom)">
          <path className="hg-sand-bottom" d="M30 83V74Q50 58 70 74V83Z" fill="#c9a26a" />
        </g>
        {/* Filet de grains qui tombent */}
        <line className="hg-stream" x1="50" y1="49" x2="50" y2="80" stroke="#a9823f" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1.2 3" />
        {/* Cadre en bois */}
        <rect x="24" y="9" width="52" height="8" rx="2" fill="url(#hg-wood)" />
        <rect x="24" y="83" width="52" height="8" rx="2" fill="url(#hg-wood)" />
        <line x1="28" y1="17" x2="28" y2="83" stroke="#5b3a1e" strokeWidth="2.6" />
        <line x1="72" y1="17" x2="72" y2="83" stroke="#5b3a1e" strokeWidth="2.6" />
      </g>
    </svg>
  );
}

/** Bougie (thème Gothique) : la flamme vacille doucement et son halo respire, en CSS. */
export function CandleIcon() {
  return (
    <svg className="loader-icon candle" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="cd-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ffcf6e" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffcf6e" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cd-wax" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d9ccb2" />
          <stop offset="0.45" stopColor="#f4ecdb" />
          <stop offset="1" stopColor="#cbbd9f" />
        </linearGradient>
      </defs>
      <circle className="cd-halo" cx="50" cy="26" r="24" fill="url(#cd-glow)" />
      {/* Bougeoir en étain */}
      <path d="M26 90H74L68 84H32Z" fill="#7d7468" />
      <ellipse cx="50" cy="84" rx="20" ry="4" fill="#9a9184" />
      {/* Cire */}
      <g className="cd-wax">
        <rect x="40" y="40" width="20" height="44" rx="3" fill="url(#cd-wax)" />
        <path d="M44 40q1 8 -1 12" stroke="#e9dfca" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
      <line x1="50" y1="40" x2="50" y2="33" stroke="#2b2427" strokeWidth="1.6" />
      {/* Flamme */}
      <g className="cd-flame">
        <path d="M50 10C58 20 58 30 50 33C42 30 42 20 50 10Z" fill="#f2a43a" />
        <path d="M50 19C54 25 54 30 50 32C46 30 46 25 50 19Z" fill="#fff3c4" />
      </g>
    </svg>
  );
}

/** Manomètre (thème Steampunk) : l'aiguille oscille, en CSS. */
export function GaugeIcon() {
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const a = Math.PI * (0.75 + i * 0.15);
    const r0 = i % 5 === 0 ? 24 : 27;
    return <line key={i} x1={(50 + r0 * Math.cos(a)).toFixed(1)} y1={(54 + r0 * Math.sin(a)).toFixed(1)} x2={(50 + 31 * Math.cos(a)).toFixed(1)} y2={(54 + 31 * Math.sin(a)).toFixed(1)} strokeWidth={i % 5 === 0 ? 1.8 : 1} />;
  });
  return (
    <svg className="loader-icon gauge" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="gg-brass" cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#f0cf86" />
          <stop offset="0.6" stopColor="#b5793a" />
          <stop offset="1" stopColor="#6b4220" />
        </radialGradient>
      </defs>
      <rect x="44" y="4" width="12" height="10" fill="#8a5a2b" />
      <rect x="40" y="2" width="20" height="5" rx="1.5" fill="#b5793a" />
      <circle cx="50" cy="54" r="42" fill="url(#gg-brass)" stroke="#4a2e16" strokeWidth="1.2" />
      <circle cx="50" cy="54" r="35" fill="#f6ecd6" stroke="#6b4220" strokeWidth="1" />
      <g stroke="#2b1e12">{ticks}</g>
      <path d="M71.3 33.4A30 30 0 0 1 78.6 63.3" stroke="#b03a2e" strokeWidth="3" fill="none" />
      <text x="50" y="78" fontSize="7" textAnchor="middle" fill="#4a3522" fontFamily="Georgia, serif">
        BAR
      </text>
      <g className="gg-needle">
        <line x1="50" y1="54" x2="50" y2="26" stroke="#8b1e12" strokeWidth="2" strokeLinecap="round" />
      </g>
      <circle cx="50" cy="54" r="4" fill="#6b4220" />
      {[
        [20, 30],
        [80, 30],
        [20, 78],
        [80, 78],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.2" fill="#6b4220" />
      ))}
    </svg>
  );
}

/** Icône de chargement propre à certains thèmes (id du thème → composant) ; chronomètre sinon. */
export const LOADING_ICONS: Record<string, ComponentType> = {
  vinci: HourglassIcon,
  gothique: CandleIcon,
  steampunk: GaugeIcon,
};

/** Temps écoulé lisible : « 14s », puis « 1 min 05 s ». */
function elapsedLabel(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

export function ModelLoading({ since }: { since: number }) {
  const t = useT();
  const themeId = useStore((s) => s.settings.appearance.decorTheme);
  const LoaderIcon = LOADING_ICONS[themeId] || StopwatchIcon;
  const [now, setNow] = useState(Date.now());
  // Le texte du temps se met à jour une fois par seconde ; l'animation, elle, est en CSS
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="model-loading" role="status" aria-live="polite" data-loader={LOADING_ICONS[themeId] ? themeId : 'stopwatch'}>
      <div className="model-loading-icon">
        <LoaderIcon />
        <span className="model-loading-time">{elapsedLabel(now - since)}</span>
      </div>
      <div className="model-loading-text">
        <strong>{t('Chargement du modèle en cours')}</strong>
        <span>{t('Les modèles volumineux peuvent prendre jusqu’à une minute au premier chargement.')}</span>
      </div>
    </div>
  );
}
