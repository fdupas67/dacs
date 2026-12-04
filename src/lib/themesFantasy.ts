/**
 * Thèmes fantasy de la grande collection (univers originaux, aucun élément d'œuvre protégée).
 * Mêmes clés que lib/themesGrand.ts : palette claire/sombre, décor de repli, extension `grand`
 * (scène en couches, vignette, écran vide), plus `ambient` (musique du thème).
 * Jetons de couleur : {1} {2} {3} décor, {t} texte, {t2} texte secondaire, {bg} fond, {s} surface.
 * Classes d'animation (styles/grand.css) : g-breathe, g-tw, g-drift (existantes) + g-leaf, g-sway (ajoutées).
 *
 * 1. Sylve Elfique — forêt elfique : canopée qui respire, troncs élancés, lune et étoiles,
 *    feuilles et pollen lumineux qui dérivent. Musique : public/themes/sylve-elfique/ambient.mp3.
 */
import type { DecorTheme } from './themes';

// Illustrations plein cadre de la Sylve (SVG vectoriels, générés par GPT-Image-2.6), inlinées comme fond.
import sylveNight from '../themes-art/sylve-night.svg?raw';
import sylveDay from '../themes-art/sylve-day.svg?raw';
import valrondNight from '../themes-art/val-rond-night.svg?raw';
import valrondDay from '../themes-art/val-rond-day.svg?raw';

const r1 = (n: number) => Math.round(n * 10) / 10;
const svg = (w: number, h: number, body: string, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${extra}>${body}</svg>`;
const SLICE = 'preserveAspectRatio="xMidYMid slice"';
const SLICE_T = 'preserveAspectRatio="xMidYMin slice"';
const SLICE_B = 'preserveAspectRatio="xMidYMax slice"';
const NONE = 'preserveAspectRatio="none"';
/** Délai d'animation pseudo-aléatoire mais stable. */
const delay = (i: number, span: number) => `animation-delay:-${r1((((i * 7.31) % span) + span) % span)}s`;

// ——— Formes végétales originales ———

/** Feuille lancéolée centrée en (x,y), taille s, tournée de rot degrés, avec nervure. */
function leaf(x: number, y: number, s: number, rot: number, fill: string, vein: string) {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0 -11C-5.5 -6 -8 -1.5 -7.5 3.5A7.5 7.5 0 0 0 7.5 3.5C8 -1.5 5.5 -6 0 -11Z" fill="${fill}"/><path d="M0 -8.5V5.5" stroke="${vein}" stroke-width="0.8" fill="none" stroke-linecap="round"/><path d="M0 -4L-3.3 -6M0 -4L3.3 -6M0 -0.5L-3.3 -2.5M0 -0.5L3.3 -2.5" stroke="${vein}" stroke-width="0.55" fill="none"/></g>`;
}

/** Grappe de trois feuilles autour d'un point. */
function cluster(x: number, y: number, s: number, fill: string, vein: string) {
  return `${leaf(x, y - 2 * s, s, -20, fill, vein)}${leaf(x - 6 * s, y + 2 * s, s * 0.85, -58, fill, vein)}${leaf(x + 6 * s, y + 2 * s, s * 0.85, 10, fill, vein)}`;
}

/** Étoile à 4 branches (étincelle). */
const spark = (x: number, y: number, r: number, attrs = '') => `<path ${attrs} d="M${x} ${r1(y - r)}Q${x} ${y} ${r1(x + r)} ${y}Q${x} ${y} ${x} ${r1(y + r)}Q${x} ${y} ${r1(x - r)} ${y}Q${x} ${y} ${x} ${r1(y - r)}Z"/>`;

// ——— Couches de la scène ———

/** Canopée : branches arquées depuis le haut-centre, grappes de feuilles, halo qui respire. slot 'topwide'. */
const CANOPY = svg(
  1600,
  440,
  `<g class="g-breathe"><ellipse cx="800" cy="10" rx="440" ry="170" fill="{3}" opacity="0.14"/></g>` +
    `<g stroke="{1}" fill="none" stroke-linecap="round" opacity="0.55" stroke-width="5"><path d="M800 -30C620 60 460 50 300 150M800 -30C980 60 1140 50 1300 150"/></g>` +
    `<g stroke="{1}" fill="none" stroke-linecap="round" opacity="0.5" stroke-width="3"><path d="M300 150C220 200 150 185 70 250M1300 150C1380 200 1450 185 1530 250M800 -30C720 90 760 170 660 240M800 -30C880 90 840 170 940 240"/></g>` +
    cluster(300, 150, 2.2, '{1}', '{2}') +
    cluster(1300, 150, 2.2, '{1}', '{2}') +
    cluster(70, 250, 1.8, '{1}', '{2}') +
    cluster(1530, 250, 1.8, '{1}', '{2}') +
    cluster(660, 240, 1.7, '{1}', '{2}') +
    cluster(940, 240, 1.7, '{1}', '{2}') +
    cluster(800, 20, 2.6, '{1}', '{2}') +
    `<g fill="{2}" opacity="0.75"><circle cx="300" cy="150" r="4"/><circle cx="1300" cy="150" r="4"/><circle cx="800" cy="-30" r="5"/></g>`,
  SLICE_T,
);

/** Tronc élancé avec branches montantes et quelques feuilles. slot 'side' (dessiné à gauche, reflété à droite). */
const TRUNK = svg(
  150,
  1000,
  `<g class="g-sway">` +
    `<path d="M30 0C26 180 40 360 24 540S34 820 18 1000" stroke="{1}" stroke-width="9" fill="none" opacity="0.4" stroke-linecap="round"/>` +
    `<g stroke="{1}" fill="none" opacity="0.42" stroke-linecap="round" stroke-width="3"><path d="M28 130C64 110 92 122 118 92M32 300C72 300 100 280 132 250M24 470C56 442 92 450 116 414M34 650C70 632 96 640 120 612"/></g>` +
    cluster(118, 92, 2, '{1}', '{2}') +
    cluster(132, 250, 1.8, '{1}', '{2}') +
    cluster(116, 414, 1.9, '{1}', '{2}') +
    cluster(120, 612, 1.6, '{1}', '{2}') +
    `</g>`,
  SLICE_T,
);

/** Lune croissante, halo qui respire, étoiles qui scintillent. slot 'moon'. */
const MOON = svg(
  130,
  130,
  `<circle class="g-breathe" cx="66" cy="54" r="40" fill="{3}" opacity="0.2"/>` +
    `<path d="M80 30A28 28 0 1 0 80 78A21 28 0 0 1 80 30Z" fill="{3}" opacity="0.92"/>` +
    `<g fill="{3}">` +
    spark(24, 22, 5, 'class="g-tw"') +
    spark(108, 72, 3.6, 'class="g-tw" style="animation-delay:-1.4s"') +
    spark(30, 96, 3, 'class="g-tw" style="animation-delay:-2.3s"') +
    `<circle class="g-tw" cx="112" cy="36" r="1.7" style="animation-delay:-0.8s"/><circle class="g-tw" cx="54" cy="16" r="1.3" style="animation-delay:-1.9s"/>` +
    `</g>`,
);

/** Sous-bois : brume en nappes et silhouettes d'herbes hautes. slot 'bottom'. */
const UNDERSTORY = svg(
  1600,
  300,
  `<path d="M0 300V150C240 110 440 180 720 150S1240 110 1600 160V300Z" fill="{3}" opacity="0.1"/>` +
    `<path d="M0 300V200C280 170 520 220 840 200S1320 175 1600 210V300Z" fill="{1}" opacity="0.1"/>` +
    `<g stroke="{1}" stroke-width="2.2" fill="none" stroke-linecap="round" opacity="0.3">` +
    [120, 260, 430, 700, 980, 1180, 1420].map((x, i) => `<path d="M${x} 300C${x - 4} 250 ${x + 6} 230 ${x} 200M${x} 300C${x + 10} 258 ${x + 14} 236 ${x + 8} 212M${x} 300C${x - 14} 258 ${x - 16} 238 ${x - 8} 216" style="${delay(i, 9)}" class="g-sway"/>`).join('') +
    `</g>`,
  SLICE_B,
);

/** Sprites unitaires des particules de premier plan (carré 24×24, centrés), générées dynamiquement. */
const LEAF_SPRITE = svg(24, 24, leaf(12, 12, 1, 0, '{1}', '{2}'));
const POLLEN_SPRITE = svg(24, 24, `<circle cx="12" cy="12" r="5.5" fill="{2}" opacity="0.16"/><circle cx="12" cy="12" r="1.9" fill="{2}"/>`);

// ——— Ornements des coins (décor de repli) ———

const VINE_CORNER = `<path d="M6 116V34Q6 6 34 6H116" stroke="{3}" stroke-width="1.4" fill="none"/><path d="M20 90Q20 40 70 40" stroke="{1}" stroke-width="1.6" fill="none" stroke-linecap="round"/>${cluster(70, 40, 2.1, '{1}', '{2}')}${leaf(26, 100, 1.5, 40, '{1}', '{2}')}<circle cx="20" cy="90" r="2.2" fill="{2}"/>`;

// ——— Vignette et écran vide ———

const THUMB = svg(
  160,
  92,
  `<rect width="160" height="92" fill="#0e1712"/>` +
    `<path d="M80 -6C58 20 40 18 22 34M80 -6C102 20 120 18 138 34" stroke="#6fc78e" stroke-width="2.4" fill="none" opacity="0.6"/>` +
    `<circle cx="128" cy="24" r="12" fill="#9fd0bb" opacity="0.2"/><path d="M134 14A10 10 0 1 0 134 34A7 10 0 0 1 134 14Z" fill="#cfeadb"/>` +
    `${cluster(22, 34, 1.7, '#6fc78e', '#d8b55e')}${cluster(138, 34, 1.7, '#6fc78e', '#d8b55e')}${cluster(80, 2, 2, '#6fc78e', '#d8b55e')}` +
    `<path d="M0 92V74C40 64 70 78 92 72S150 60 160 70V92Z" fill="#6fc78e" opacity="0.14"/>` +
    `<g fill="#d8b55e"><circle cx="54" cy="52" r="1.6"/><circle cx="104" cy="46" r="1.3"/><circle cx="78" cy="64" r="1.4"/></g>`,
);

/** Grand arbre-emblème (écran vide). */
const TREE = svg(
  240,
  220,
  `<g stroke="{1}" fill="none" stroke-linecap="round"><path d="M120 210V96" stroke-width="5"/>` +
    `<path d="M120 200C104 202 92 196 78 200M120 200C136 202 148 196 162 200" stroke-width="3"/>` +
    `<path d="M120 150L86 118M120 134L156 100M120 120L160 128M120 120L80 132M120 96L98 60M120 96L142 56M120 108L150 150M120 108L90 150" stroke-width="3"/></g>` +
    cluster(86, 118, 3, '{1}', '{2}') +
    cluster(156, 100, 3, '{1}', '{2}') +
    cluster(98, 60, 3.2, '{1}', '{2}') +
    cluster(142, 56, 3.2, '{1}', '{2}') +
    cluster(120, 40, 3.6, '{1}', '{2}') +
    cluster(80, 132, 2.6, '{1}', '{2}') +
    cluster(160, 128, 2.6, '{1}', '{2}') +
    `<g fill="{2}">` +
    spark(60, 70, 5) +
    spark(186, 86, 4) +
    spark(120, 20, 5) +
    `</g>`,
);

// ——— Parts (dessins posés sur les composants) ———

const SEND = svg(40, 40, `${leaf(20, 20, 1.5, 135, '{1}', '{2}')}<path d="M20 11V30" stroke="{bg}" stroke-width="1.4" stroke-linecap="round" opacity="0.5" transform="rotate(135 20 20)"/>`);
const SEND_HOVER = svg(56, 56, `<g opacity="0.5">${spark(28, 28, 22, 'fill="{2}"')}</g>`);
const TYPING = svg(20, 20, leaf(10, 11, 0.9, 0, '{1}', '{2}'));
const SCROLL_THUMB = svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{1}"/><path d="M5 6V94" stroke="{bg}" stroke-opacity="0.4" stroke-width="0.8"/>`, NONE);
const SCROLL_CAP = svg(10, 10, leaf(5, 6, 0.42, 0, '{1}', '{2}'));

export const SYLVE: DecorTheme = {
  id: 'sylve-elfique',
  name: 'Sylve Elfique',
  icon: '🌿',
  description: 'Forêt elfique : vert tendre, argent lunaire et or pâle ; canopée qui respire, troncs élancés, lune, feuilles et pollen lumineux qui dérivent.',
  fonts: { ui: "'Mulish', system-ui, sans-serif", accent: "'Cormorant Garamond', Georgia, serif", google: ['Cormorant+Garamond:wght@500;600;700', 'Mulish:wght@400;500;600;700'] },
  radius: { sm: 8, md: 12, lg: 18, bubble: 20 },
  light: { bg: '#eef4ea', bgSidebar: '#e4ecdd', surface: '#ffffff', surface2: '#f3f7ef', border: '#d3e0c6', borderStrong: '#bccfae', text: '#1d2a21', text2: '#4a5a4c', text3: '#5f705f', userBubble: '#e2eed9', assistantBubble: '#fbfdf8', codeBg: '#eef3e8', accent: '#2f6a44', accentContrast: '#ffffff', deco: ['#4f8a5e', '#c6a24c', '#86a994'] },
  dark: { bg: '#0e1712', bgSidebar: '#0a120d', surface: '#16211a', surface2: '#121b15', border: '#263a2c', borderStrong: '#375040', text: '#e9f1e6', text2: '#b2c6b4', text3: '#85998a', userBubble: '#1b3426', assistantBubble: '#16211a', codeBg: '#0c140f', accent: '#7fd39a', accentContrast: '#08160e', deco: ['#6fc78e', '#d8b55e', '#9fd0bb'] },
  decor: {
    pattern: svg(210, 210, `${leaf(44, 48, 1.1, -20, '{t}', '{t}')}${leaf(150, 140, 0.9, 30, '{t}', '{t}')}<circle cx="172" cy="58" r="1.5" fill="{t}"/>`),
    patternSize: 210,
    patternOpacity: 0.035,
    cornerTop: svg(120, 120, VINE_CORNER),
    cornerBottom: svg(120, 120, `<g transform="translate(0 120) scale(1 -1)">${VINE_CORNER}</g>`),
    header: svg(60, 12, `<path d="M0 6Q15 0 30 6T60 6" stroke="{3}" stroke-width="1.2" fill="none"/>${leaf(30, 6, 0.7, 0, '{1}', '{2}')}`),
    headerHeight: 10,
    bullet: svg(32, 32, leaf(16, 17, 1.4, 0, '{1}', '{2}')),
    frameCorner: `<path d="M2 22V6Q2 2 6 2H22" stroke="{3}" stroke-width="1.2" fill="none"/><path d="M7 15Q7 8 14 8" stroke="{1}" stroke-width="0.9" fill="none"/>${leaf(15, 7, 0.5, 20, '{1}', '{2}')}<circle cx="7" cy="15" r="1.3" fill="{2}"/>`,
    animation: { name: 'sway', on: 'top' },
  },
  ambient: { volume: 0.2 },
  grand: {
    scene: {
      dark: [
        { slot: 'topwide', svg: CANOPY, opacity: 0.1 },
        { slot: 'side', svg: TRUNK, opacity: 0.06, mirror: true, dense: true },
        { slot: 'moon', svg: MOON, opacity: 0.9 },
        { slot: 'bottom', svg: UNDERSTORY, opacity: 0.1 },
      ],
      light: [
        { slot: 'topwide', svg: CANOPY, opacity: 0.1 },
        { slot: 'side', svg: TRUNK, opacity: 0.05, mirror: true, dense: true },
        { slot: 'moon', svg: MOON, opacity: 0.4 },
        { slot: 'bottom', svg: UNDERSTORY, opacity: 0.08 },
      ],
    },
    // Fond illustré plein cadre (remplace les couches `scene` ci-dessus, gardées en repli).
    sceneArt: { dark: sylveNight, light: sylveDay },
    particles: [
      // Feuilles qui tombent et dérivent en travers de l'écran, par-dessus l'illustration.
      { svg: LEAF_SPRITE, count: 9, size: 28, anim: 'g-fall', dur: 16, opacity: 0.85 },
      // Pollen lumineux : quelques éclats qui flottent sur place.
      { svg: POLLEN_SPRITE, count: 10, size: 12, anim: 'g-drift', dur: 15 },
    ],
    thumb: THUMB,
    parts: {
      send: SEND,
      'send-hover': SEND_HOVER,
      'typing-1': TYPING,
      'typing-2': TYPING,
      'typing-3': TYPING,
      'scroll-thumb': SCROLL_THUMB,
      'scroll-cap': SCROLL_CAP,
    },
    colors: { light: { glow: '#78be8c', fill: '#4f8a5e' }, dark: { glow: '#6ed296', fill: '#6fc78e' } },
    // L'illustration de fond porte déjà la scène : l'écran d'accueil n'affiche que le titre et le sous-titre.
    empty: { art: '', title: 'La Sylve s’éveille', subtitle: 'Sous la canopée, tout murmure' },
  },
};

// ═══════════════════════════════════ 2. VAL ROND ═══════════════════════════════════

/** Petite fleur à 5 pétales, centrée en (x, y). */
function blossom(x: number, y: number, s: number, petal: string, heart: string) {
  let out = '';
  for (let i = 0; i < 5; i++) out += `<ellipse cx="${x}" cy="${r1(y - s * 0.6)}" rx="${r1(s * 0.34)}" ry="${r1(s * 0.6)}" transform="rotate(${i * 72} ${x} ${y})" fill="${petal}"/>`;
  return out + `<circle cx="${x}" cy="${y}" r="${r1(s * 0.26)}" fill="${heart}"/>`;
}

/** Collines rondes, maison-colline à porte ronde, cheminée fumante, buissons fleuris. slot 'bottom'. */
const VR_HILLS = svg(
  1600,
  420,
  `<path d="M0 420V250C220 180 420 210 640 240S1040 190 1280 220S1560 250 1600 230V420Z" fill="{1}" opacity="0.5"/>` +
    `<path d="M0 420V320C280 270 560 300 880 288S1360 262 1600 300V420Z" fill="{1}" opacity="0.72"/>` +
    `<g transform="translate(330 420)">` +
    `<path d="M-180 0C-180 -130 -96 -196 0 -196S180 -130 180 0Z" fill="{1}"/>` +
    `<circle cx="0" cy="-78" r="50" fill="{bg}"/>` +
    `<circle cx="0" cy="-78" r="50" fill="none" stroke="{3}" stroke-width="6"/>` +
    `<path d="M-50 -78H50M0 -128V-28" stroke="{3}" stroke-width="2.4" opacity="0.5"/>` +
    `<circle cx="22" cy="-72" r="5" fill="{2}"/>` +
    `<rect x="92" y="-172" width="26" height="44" rx="3" fill="{3}"/>` +
    `<rect x="87" y="-178" width="36" height="10" rx="2" fill="{3}"/>` +
    `<g class="g-vapor"><path d="M105 -178C91 -200 119 -214 105 -238C96 -254 118 -266 108 -288" stroke="{3}" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.4"/></g>` +
    `</g>` +
    `${blossom(760, 356, 12, '{2}', '{3}')}${blossom(820, 372, 9, '{2}', '{3}')}${blossom(1180, 352, 11, '{2}', '{3}')}` +
    `<path d="M1040 420C1040 376 1074 356 1108 356S1176 376 1176 420Z" fill="{1}" opacity="0.85"/>` +
    `<path d="M560 420C560 388 582 372 606 372S652 388 652 420Z" fill="{1}" opacity="0.85"/>`,
  SLICE_B,
);

/** Treille fleurie qui pend du haut. slot 'topwide'. */
const VR_TRELLIS = svg(
  1600,
  300,
  `<path d="M0 26H1600" stroke="{1}" stroke-width="3" opacity="0.4"/>` +
    [120, 360, 640, 900, 1180, 1460]
      .map((x, i) => {
        const h = 64 + (i % 3) * 40;
        return `<path d="M${x} 26C${x - 8} ${26 + h * 0.5} ${x + 8} ${26 + h * 0.7} ${x} ${26 + h}" stroke="{1}" stroke-width="2.4" fill="none" opacity="0.45"/>${cluster(x, 26 + h, 2, '{1}', '{2}')}${blossom(x, 26 + h + 12, 8, '{2}', '{3}')}`;
      })
      .join(''),
  SLICE_T,
);

/** Soleil doux (jour) / lune chaude (soir) : disque, rayons qui tournent lentement, halo qui respire. slot 'moon'. */
const VR_SUN = svg(
  130,
  130,
  `<circle class="g-breathe" cx="66" cy="60" r="42" fill="{2}" opacity="0.22"/>` +
    `<g class="g-rot"><g stroke="{2}" stroke-width="3" stroke-linecap="round">` +
    Array.from({ length: 12 }, (_, i) => {
      const a = (i * Math.PI) / 6;
      return `<path d="M${r1(66 + 30 * Math.cos(a))} ${r1(60 + 30 * Math.sin(a))}L${r1(66 + 40 * Math.cos(a))} ${r1(60 + 40 * Math.sin(a))}"/>`;
    }).join('') +
    `</g></g>` +
    `<circle cx="66" cy="60" r="24" fill="{2}"/>`,
);

const VR_PETAL_SPRITE = svg(24, 24, `<path d="M12 3C7 8 6 13 8 17A5.5 6.5 0 0 0 16 17C18 13 17 8 12 3Z" fill="{2}"/>`);
const VR_POLLEN_SPRITE = svg(24, 24, `<circle cx="12" cy="12" r="5.5" fill="{2}" opacity="0.18"/><circle cx="12" cy="12" r="1.9" fill="{2}"/>`);

const VR_THUMB = svg(
  160,
  92,
  `<rect width="160" height="92" fill="#191510"/>` +
    `<circle cx="130" cy="24" r="12" fill="#e0a84e"/>` +
    `<path d="M0 92V62C44 48 86 58 124 52S160 46 160 56V92Z" fill="#8fae55" opacity="0.7"/>` +
    `<g transform="translate(46 92)"><path d="M-36 0C-36 -28 -19 -40 0 -40S36 -28 36 0Z" fill="#8fae55"/><circle cx="0" cy="-17" r="12" fill="#191510"/><circle cx="0" cy="-17" r="12" fill="none" stroke="#c0794a" stroke-width="2.4"/><circle cx="5" cy="-15" r="1.6" fill="#e0a84e"/></g>` +
    `${blossom(104, 72, 7, '#e0a84e', '#8fae55')}`,
);

const VR_DOOR = svg(
  220,
  200,
  `<path d="M18 200C18 92 70 42 110 42S202 92 202 200Z" fill="{1}" opacity="0.22"/>` +
    `<circle cx="110" cy="118" r="56" fill="{s}" stroke="{3}" stroke-width="6"/>` +
    `<path d="M54 118H166M110 62V174" stroke="{3}" stroke-width="2.5" opacity="0.5"/>` +
    `<circle cx="138" cy="118" r="7" fill="{2}"/>` +
    `<path d="M110 62C103 48 117 42 110 28" stroke="{1}" stroke-width="3" fill="none" stroke-linecap="round"/>` +
    cluster(110, 26, 2.2, '{1}', '{2}') +
    `${blossom(56, 150, 12, '{2}', '{3}')}${blossom(168, 150, 11, '{2}', '{3}')}${blossom(40, 182, 9, '{2}', '{3}')}`,
);

const VR_SEND = svg(40, 40, leaf(20, 20, 1.5, 135, '{1}', '{2}'));
const VR_SEND_HOVER = svg(56, 56, `<g opacity="0.5">${blossom(28, 28, 20, '{2}', '{3}')}</g>`);
const VR_TYPING = svg(20, 20, blossom(10, 11, 7, '{2}', '{3}'));
const VR_SCROLL_THUMB = svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{1}"/>`, NONE);
const VR_SCROLL_CAP = svg(10, 10, blossom(5, 5, 4, '{2}', '{3}'));

export const VAL_ROND: DecorTheme = {
  id: 'val-rond',
  name: 'Val Rond',
  icon: '🍃',
  description: 'Un comté paisible : prairie, terre cuite, miel et bois ; collines rondes, porte ronde, cheminée fumante, treille fleurie, soleil doux, pétales et pollen qui volent.',
  fonts: { ui: "'Nunito', system-ui, sans-serif", accent: "'Bitter', Georgia, serif", google: ['Bitter:wght@500;600;700', 'Nunito:wght@400;600;700'] },
  radius: { sm: 10, md: 16, lg: 24, bubble: 22 },
  light: { bg: '#f5efe0', bgSidebar: '#ede4ce', surface: '#fffdf6', surface2: '#f2ead6', border: '#ddd0b2', borderStrong: '#c7b690', text: '#332a1b', text2: '#564832', text3: '#786a50', userBubble: '#e7edd2', assistantBubble: '#fdfaf0', codeBg: '#f0e8d3', accent: '#57702f', accentContrast: '#ffffff', deco: ['#7a9440', '#c88a3c', '#a5683f'] },
  dark: { bg: '#191510', bgSidebar: '#131009', surface: '#221d13', surface2: '#1c1710', border: '#352c1d', borderStrong: '#4a3d28', text: '#f1e8d4', text2: '#cebfa2', text3: '#9c8f72', userBubble: '#2d2915', assistantBubble: '#221d13', codeBg: '#110e08', accent: '#d8a24e', accentContrast: '#191510', deco: ['#8fae55', '#e0a84e', '#c0794a'] },
  decor: {
    pattern: svg(200, 200, `${blossom(46, 50, 7, '{t}', '{t}')}${blossom(150, 140, 6, '{t}', '{t}')}<circle cx="168" cy="60" r="1.5" fill="{t}"/>`),
    patternSize: 200,
    patternOpacity: 0.035,
    cornerTop: svg(120, 120, `<path d="M6 116V34Q6 6 34 6H116" stroke="{3}" stroke-width="1.4" fill="none"/>${blossom(30, 40, 7, '{2}', '{3}')}${leaf(60, 24, 1.2, 50, '{1}', '{2}')}`),
    cornerBottom: svg(120, 120, `<path d="M6 4V86Q6 114 34 114H116" stroke="{3}" stroke-width="1.4" fill="none"/>${blossom(30, 80, 7, '{2}', '{3}')}`),
    header: svg(60, 12, `<path d="M0 6Q15 1 30 6T60 6" stroke="{3}" stroke-width="1.2" fill="none"/>${blossom(30, 6, 4, '{2}', '{3}')}`),
    headerHeight: 10,
    bullet: svg(32, 32, blossom(16, 16, 11, '{2}', '{3}')),
    frameCorner: `<path d="M2 22V6Q2 2 6 2H22" stroke="{3}" stroke-width="1.2" fill="none"/>${blossom(8, 8, 4, '{2}', '{3}')}`,
    animation: { name: 'sway', on: 'bottom' },
  },
  ambient: { volume: 0.2 },
  grand: {
    scene: {
      dark: [
        { slot: 'topwide', svg: VR_TRELLIS, opacity: 0.1 },
        { slot: 'moon', svg: VR_SUN, opacity: 0.85 },
        { slot: 'bottom', svg: VR_HILLS, opacity: 0.12 },
      ],
      light: [
        { slot: 'topwide', svg: VR_TRELLIS, opacity: 0.09 },
        { slot: 'moon', svg: VR_SUN, opacity: 0.5 },
        { slot: 'bottom', svg: VR_HILLS, opacity: 0.1 },
      ],
    },
    // L'illustration peinte (sceneArt) remplace les couches `scene` ; celles-ci restent en repli.
    sceneArt: { dark: valrondNight, light: valrondDay },
    particles: [
      { svg: VR_PETAL_SPRITE, count: 9, size: 20, anim: 'g-leaf', dur: 16, opacity: 0.55 },
      { svg: VR_POLLEN_SPRITE, count: 10, size: 11, anim: 'g-drift', dur: 15 },
    ],
    thumb: VR_THUMB,
    parts: {
      send: VR_SEND,
      'send-hover': VR_SEND_HOVER,
      'typing-1': VR_TYPING,
      'typing-2': VR_TYPING,
      'typing-3': VR_TYPING,
      'scroll-thumb': VR_SCROLL_THUMB,
      'scroll-cap': VR_SCROLL_CAP,
    },
    colors: { light: { glow: '#c88a3c', fill: '#7a9440' }, dark: { glow: '#e0a84e', fill: '#8fae55' } },
    empty: { art: VR_DOOR, title: 'Le Val Rond', subtitle: 'À la table, au coin du feu' },
  },
};

export const FANTASY_THEMES: DecorTheme[] = [SYLVE, VAL_ROND];
