/**
 * Thèmes décoratifs de DACS. Un thème est un objet de DONNÉES : palette claire et sombre, polices
 * (Google Fonts), rayons, forme des bulles, et une couche de décorations faite de SVG originaux
 * (motif de fond très léger, ornements de coins, bordure d'en-tête, puce des bulles).
 *
 * Les SVG utilisent des jetons de couleur remplacés selon le mode clair / sombre :
 *   {1} {2} {3} = couleurs décoratives du thème, {t} texte, {t2} texte secondaire,
 *   {bg} fond, {s} surface.
 * Le groupe marqué class="anim" d'un ornement porte l'animation (subtile) du thème.
 *
 * Images optionnelles : déposez app/public/themes/<id>/background.png (fond tuilable) ou
 * banner.png (bande d'en-tête) ; elles remplacent les motifs SVG, sinon repli automatique.
 */

export interface ThemePalette {
  bg: string;
  bgSidebar: string;
  surface: string;
  surface2: string;
  border: string;
  borderStrong: string;
  text: string;
  text2: string;
  text3: string;
  userBubble: string;
  assistantBubble: string;
  codeBg: string;
  accent: string;
  /** Couleur du texte posé sur l'accent (boutons). */
  accentContrast: string;
  /** Couleurs des décorations. */
  deco: [string, string, string];
}

export type DecorAnimation = 'sway' | 'float' | 'twinkle' | 'pulse' | 'spin' | 'blink' | 'flicker';

export interface ThemeDecor {
  /** Motif de fond (SVG) : tuile répétée, ou image unique en bas (« bottom »). */
  pattern: string;
  patternSize: number;
  patternMode?: 'tile' | 'bottom';
  /** Opacité du motif de fond : jamais plus de 5 %. */
  patternOpacity?: number;
  /** Ornement des coins du haut (dessiné pour le coin haut-gauche, retourné à droite). */
  cornerTop: string;
  /** Ornement des coins du bas (dessiné pour le coin bas-gauche, retourné à droite). */
  cornerBottom: string;
  cornerOpacity?: number;
  /** Bordure décorative sous l'en-tête (tuile répétée horizontalement). */
  header: string;
  headerHeight?: number;
  /** Puce des bulles de chat (avatar de l'assistant, coin des bulles de l'utilisateur). */
  bullet: string;
  /** Une animation subtile, coupée avec l'interrupteur « Décorations ». */
  animation?: { name: DecorAnimation; on: 'top' | 'bottom' };
  /** Dégradé doux de fond (CSS), optionnel. */
  gradient?: string;
  /** Coin de cadre ornementé (contenu SVG d'un carré 24×24 dessiné pour le coin haut-gauche), posé aux 4 coins des bulles et panneaux. */
  frameCorner?: string;
  /** Rivets aux coins des panneaux (zone de saisie, cartes, bulles de l'assistant). */
  rivets?: boolean;
}

export interface DecorTheme {
  id: string;
  name: string;
  icon: string;
  description: string;
  fonts?: { ui: string; accent: string; /** Police des blocs de code (sinon celle choisie dans Apparence). */ code?: string; /** Familles Google Fonts (paramètre « family » de css2). */ google?: string[] };
  radius: { sm: number; md: number; lg: number; bubble: number };
  shape?: 'round' | 'square' | 'bevel';
  border?: 'solid' | 'double';
  glow?: boolean;
  light: ThemePalette;
  dark: ThemePalette;
  decor?: ThemeDecor;
  /** Noms des images optionnelles dans public/themes/<id>/ (par défaut background.png et banner.png). */
  images?: { background?: string; banner?: string };
  /** « Grande collection » : scène en couches, ornements des composants, vignette, écran vide (lib/themesGrand.ts). */
  grand?: GrandDecor;
  /**
   * Musique d'ambiance : sa présence indique que le thème a une musique, public/themes/<id>/ambient.mp3
   * (même convention que les images). `volume` = volume par défaut du thème (0–1, 1 si absent).
   */
  ambient?: { volume?: number };
}

/** Emplacement d'une couche de la scène de fond (styles/grand.css). */
export type GrandSlot = 'full' | 'top' | 'topwide' | 'topl' | 'side' | 'bottom' | 'moon';

export interface GrandLayer {
  slot: GrandSlot;
  svg: string;
  /** Opacité de la couche (motifs de fond : 12 % au plus). */
  opacity?: number;
  /** Aussi dessinée retournée de l'autre côté (lustres, pilastres, rayonnages). */
  mirror?: boolean;
  /** Masquée sur petit écran (densité décorative réduite). */
  dense?: boolean;
}

/** Particule de premier plan d'un thème « grand » (feuilles, pollen…), générée dynamiquement par ThemeDecor. */
export interface GrandParticle {
  /** SVG unitaire dans un carré 0 0 24 24, avec les jetons de couleur. */
  svg: string;
  /** Nombre à densité 100 %. */
  count: number;
  /** Taille de base en px (échelle 100 %). */
  size: number;
  /** Classe d'animation (g-leaf, g-drift…). */
  anim?: string;
  /** Durée d'animation de base (s). */
  dur?: number;
  /** Opacité de base (0–1). */
  opacity?: number;
}

export interface GrandDecor {
  /** Scène de fond en plusieurs couches, propre à chaque mode. */
  scene: { light: GrandLayer[]; dark: GrandLayer[] };
    /** Illustration de fond plein cadre (SVG complet, ex. généré par GPT-Image) par mode.
   *  Si présente, elle remplace les couches `scene` du mode affiché (ses animations internes sont conservées). */
  sceneArt?: { light?: string; dark?: string };
  /** Particules de premier plan (densité et taille réglables dans Apparence). */
  particles?: GrandParticle[];
  /** Vignette du sélecteur : mini-scène SVG 160×92. */
  thumb: string;
  /** Dessins posés sur les composants : nom → SVG, disponibles en CSS sous --g-<nom>. */
  parts: Record<string, string>;
  /** Couleurs supplémentaires par mode : nom → couleur, disponibles en CSS sous --g-c-<nom>. */
  colors?: { light: Record<string, string>; dark: Record<string, string> };
  /** Écran vide illustré (conversation sans message). */
  empty?: { art: string; title?: string; subtitle?: string };
}

// ——— Petites formes réutilisées par les dessins (elles produisent du texte SVG) ———

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Étincelle à 4 branches. */
function sparkle(x: number, y: number, r: number, attrs = '') {
  return `<path ${attrs} d="M${x} ${r1(y - r)}Q${x} ${y} ${r1(x + r)} ${y}Q${x} ${y} ${x} ${r1(y + r)}Q${x} ${y} ${r1(x - r)} ${y}Q${x} ${y} ${x} ${r1(y - r)}Z"/>`;
}

/** Cœur centré en (x, y), de taille s. */
function heart(x: number, y: number, s: number, attrs = '') {
  return `<path ${attrs} d="M${x} ${r1(y + 0.6 * s)}C${r1(x - 1.15 * s)} ${r1(y - 0.15 * s)} ${r1(x - 0.6 * s)} ${r1(y - 1.05 * s)} ${x} ${r1(y - 0.45 * s)}C${r1(x + 0.6 * s)} ${r1(y - 1.05 * s)} ${r1(x + 1.15 * s)} ${r1(y - 0.15 * s)} ${x} ${r1(y + 0.6 * s)}Z"/>`;
}

/** Étoile à 5 branches. */
function star5(x: number, y: number, r: number, attrs = '') {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(`${r1(x + rr * Math.cos(a))},${r1(y + rr * Math.sin(a))}`);
  }
  return `<polygon ${attrs} points="${pts.join(' ')}"/>`;
}

/** Flocon à six branches (traits). */
function flake(x: number, y: number, r: number) {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const tx = x + r * Math.cos(a);
    const ty = y + r * Math.sin(a);
    d += `M${x} ${y}L${r1(tx)} ${r1(ty)}`;
    const bx = x + 0.6 * r * Math.cos(a);
    const by = y + 0.6 * r * Math.sin(a);
    for (const s of [-0.7, 0.7]) d += `M${r1(bx)} ${r1(by)}L${r1(bx + 0.32 * r * Math.cos(a + s))} ${r1(by + 0.32 * r * Math.sin(a + s))}`;
  }
  return d;
}

/** Engrenage (contour) : r = rayon extérieur, n = nombre de dents. */
function gear(cx: number, cy: number, r: number, n: number) {
  const ri = r * 0.8;
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n;
    const w = Math.PI / n;
    const seq: [number, number][] = [
      [a - w * 0.55, ri],
      [a - w * 0.3, r],
      [a + w * 0.3, r],
      [a + w * 0.55, ri],
    ];
    for (const [aa, rr] of seq) pts.push(`${r1(cx + rr * Math.cos(aa))},${r1(cy + rr * Math.sin(aa))}`);
  }
  return `M${pts.join('L')}Z`;
}

/** Hexagone (contour). */
function hex(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    pts.push(`${r1(cx + r * Math.cos(a))},${r1(cy + r * Math.sin(a))}`);
  }
  return `M${pts.join('L')}Z`;
}

/** Toile d'araignée ancrée au coin (0,0). */
function web(size: number) {
  const angles = [0, 18, 36, 54, 72, 90].map((d) => (d * Math.PI) / 180);
  let d = '';
  for (const a of angles) d += `M0 0L${r1(size * Math.cos(a))} ${r1(size * Math.sin(a))}`;
  for (const k of [0.24, 0.45, 0.66, 0.87]) {
    const R = size * k;
    for (let i = 0; i < angles.length - 1; i++) {
      const a0 = angles[i];
      const a1 = angles[i + 1];
      const am = (a0 + a1) / 2;
      const p0 = [R * Math.cos(a0), R * Math.sin(a0)];
      const p1 = [R * Math.cos(a1), R * Math.sin(a1)];
      const c = [R * 0.82 * Math.cos(am), R * 0.82 * Math.sin(am)];
      d += `M${r1(p0[0])} ${r1(p0[1])}Q${r1(c[0])} ${r1(c[1])} ${r1(p1[0])} ${r1(p1[1])}`;
    }
  }
  return d;
}

const BAT = 'M0 6C5 0 10 1 12 5C13 3 15 2 16 4L18 2L20 4C21 2 23 3 24 5C26 1 31 0 36 6C31 5 29 8 28 11C26 8 23 8 22 11C21 9 19 8 18 10C17 8 15 9 14 11C13 8 10 8 8 11C7 8 5 5 0 6Z';
const bat = (x: number, y: number, s: number, fill = '{2}') => `<path fill="${fill}" transform="translate(${x} ${y}) scale(${s})" d="${BAT}"/>`;

function pumpkin(x: number, y: number, s: number) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-1 -10Q0 -16 5 -17" stroke="{3}" stroke-width="2.4" fill="none" stroke-linecap="round"/><ellipse cx="-7" cy="0" rx="8" ry="10" fill="{1}"/><ellipse cx="7" cy="0" rx="8" ry="10" fill="{1}"/><ellipse cx="0" cy="0" rx="8.5" ry="11" fill="{1}"/><path fill="{bg}" opacity="0.9" d="M-7 -3L-3.5 -6.5L-1.5 -2ZM7 -3L3.5 -6.5L1.5 -2ZM-6.5 3.5Q0 9.5 6.5 3.5L3.6 4.6L2 2.8L0 4.8L-2 2.8L-3.6 4.6Z"/></g>`;
}

/** Petit chat rond original (tête seule). */
function catFace(x: number, y: number, s: number, fill: string) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path fill="${fill}" d="M-9.5 -3L-8.5 -14L-1.5 -8.5ZM9.5 -3L8.5 -14L1.5 -8.5Z"/><circle r="10" fill="${fill}"/><circle cx="-3.6" cy="-1" r="1.4" fill="{t2}"/><circle cx="3.6" cy="-1" r="1.4" fill="{t2}"/><path d="M-2.6 2.2Q-1.3 3.8 0 2.2Q1.3 3.8 2.6 2.2" stroke="{t2}" stroke-width="0.9" fill="none" stroke-linecap="round"/><ellipse cx="-6" cy="2.6" rx="2" ry="1.2" fill="{1}" opacity="0.8"/><ellipse cx="6" cy="2.6" rx="2" ry="1.2" fill="{1}" opacity="0.8"/></g>`;
}

const svg = (w: number, h: number, body: string, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${extra}>${body}</svg>`;

import { GRAND_THEMES } from './themesGrand';
import { FANTASY_THEMES } from './themesFantasy';
// Illustrations plein cadre du thème Halloween (SVG vectoriels GPT-Image-2.6), inlinées comme fond.
import halloweenNight from '../themes-art/halloween-night.svg?raw';
import halloweenDay from '../themes-art/halloween-day.svg?raw';
// Illustrations plein cadre du thème Léonard de Vinci : codex de jour / codex à la chandelle la nuit.
import vinciNight from '../themes-art/vinci-night.svg?raw';
import vinciDay from '../themes-art/vinci-day.svg?raw';
// Illustrations plein cadre du thème Belle Époque : cadre Art nouveau au gaz la nuit / en ivoire le jour.
import belleEpoqueNight from '../themes-art/belle-epoque-night.svg?raw';
import belleEpoqueDay from '../themes-art/belle-epoque-day.svg?raw';
// Illustrations plein cadre du thème Gothique : cathédrale à la chandelle la nuit / vitraux au soleil le jour.
import gothiqueNight from '../themes-art/gothique-night.svg?raw';
import gothiqueDay from '../themes-art/gothique-day.svg?raw';

import steampunkNight from '../themes-art/steampunk-night.svg?raw';
import steampunkDay from '../themes-art/steampunk-day.svg?raw';

import noelNight from '../themes-art/noel-night.svg?raw';
import noelDay from '../themes-art/noel-day.svg?raw';

import roseGlamNight from '../themes-art/rose-glam-night.svg?raw';
import roseGlamDay from '../themes-art/rose-glam-day.svg?raw';

import kawaiiNight from '../themes-art/kawaii-night.svg?raw';
import kawaiiDay from '../themes-art/kawaii-day.svg?raw';

import techNight from '../themes-art/tech-night.svg?raw';
import techDay from '../themes-art/tech-day.svg?raw';

import futurNight from '../themes-art/futur-night.svg?raw';
import futurDay from '../themes-art/futur-day.svg?raw';
import loveNight from '../themes-art/love-forever-night.svg?raw';
import loveDay from '../themes-art/love-forever-day.svg?raw';

// ——— Classique (modes clair / sombre actuels, sans décoration) ———

const CLASSIC: DecorTheme = {
  id: 'classic',
  name: 'Classique',
  icon: '✨',
  description: 'Le thème habituel de DACS, clair ou sombre, sans décoration.',
  radius: { sm: 6, md: 10, lg: 16, bubble: 18 },
  light: { bg: '#faf9f5', bgSidebar: '#f3f1ea', surface: '#ffffff', surface2: '#f5f4ef', border: '#e6e3da', borderStrong: '#d4d0c4', text: '#1f1e1d', text2: '#5c5a55', text3: '#8f8c84', userBubble: '#efece3', assistantBubble: '#faf9f5', codeBg: '#f6f5f0', accent: '#c96442', accentContrast: '#ffffff', deco: ['#c96442', '#8f8c84', '#1f1e1d'] },
  dark: { bg: '#262624', bgSidebar: '#1f1e1d', surface: '#30302e', surface2: '#2b2b29', border: '#3d3c38', borderStrong: '#4d4b46', text: '#f0eee6', text2: '#bdbab0', text3: '#8a877e', userBubble: '#3a3936', assistantBubble: '#262624', codeBg: '#1e1e1c', accent: '#c96442', accentContrast: '#ffffff', deco: ['#c96442', '#8a877e', '#f0eee6'] },
};

// ——— 1. Halloween ———

const HALLOWEEN: DecorTheme = {
  id: 'halloween',
  name: 'Halloween',
  icon: '🎃',
  description: 'Nuit violette et orange, citrouilles, chauves-souris et toiles d’araignée.',
  fonts: { ui: "'Nunito Sans', system-ui, sans-serif", accent: "'Grenze Gotisch', Georgia, serif", google: ['Grenze+Gotisch:wght@500;700', 'Nunito+Sans:wght@400;600;700'] },
  radius: { sm: 6, md: 10, lg: 16, bubble: 16 },
  light: { bg: '#f7f1fb', bgSidebar: '#efe5f6', surface: '#ffffff', surface2: '#f3ecf8', border: '#e0d2ea', borderStrong: '#cbb6da', text: '#2a1636', text2: '#4f3a5c', text3: '#685474', userBubble: '#fde3cc', assistantBubble: '#f4ecfa', codeBg: '#f5eff9', accent: '#a84500', accentContrast: '#ffffff', deco: ['#e8701a', '#5b2a86', '#2a1636'] },
  dark: { bg: '#1b1026', bgSidebar: '#150b1f', surface: '#26173a', surface2: '#20132f', border: '#3a2752', borderStrong: '#4d3569', text: '#f3eaff', text2: '#cdbbe0', text3: '#a893bf', userBubble: '#4a2a1a', assistantBubble: '#251639', codeBg: '#140a1d', accent: '#ff8a2a', accentContrast: '#1b1026', deco: ['#ff8a2a', '#a66bd6', '#e9dcf7'] },
  decor: {
    pattern: svg(160, 160, `${bat(10, 22, 0.9, '{t}')}${bat(96, 112, 0.7, '{t}')}${pumpkin(124, 42, 0.8)}<path fill="{t}" d="M40 108A11 11 0 1 0 49 126A9 9 0 1 1 40 108Z"/><circle cx="76" cy="20" r="1.6" fill="{t}"/><circle cx="20" cy="76" r="1.3" fill="{t}"/><circle cx="140" cy="88" r="1.4" fill="{t}"/>`),
    patternSize: 160,
    patternOpacity: 0.05,
    cornerTop: svg(180, 180, `<path d="${web(170)}" stroke="{3}" stroke-width="1.1" fill="none" opacity="0.55"/><g class="anim"><path d="M132 0V112" stroke="{3}" stroke-width="1" opacity="0.7"/><g fill="{3}"><circle cx="132" cy="122" r="6.5"/><circle cx="132" cy="113" r="4"/></g><path d="M126 119Q117 112 114 118M126 123Q116 122 113 128M138 119Q147 112 150 118M138 123Q148 122 151 128M127 126Q120 132 120 138M137 126Q144 132 144 138" stroke="{3}" stroke-width="1.4" fill="none" stroke-linecap="round"/></g>`),
    cornerBottom: svg(180, 150, `${bat(98, 26, 1.3)}${bat(48, 58, 0.8)}${pumpkin(42, 122, 1.5)}${pumpkin(100, 132, 1)}<path d="M0 150Q40 140 90 146T180 148V150Z" fill="{2}" opacity="0.35"/>`),
    header: svg(48, 12, `<path d="M0 2Q12 12 24 2Q36 12 48 2" stroke="{1}" stroke-width="1.4" fill="none"/><circle cx="12" cy="8.5" r="1.2" fill="{2}"/><circle cx="36" cy="8.5" r="1.2" fill="{2}"/>`),
    headerHeight: 10,
    bullet: svg(32, 32, pumpkin(16, 18, 1.05)),
    animation: { name: 'sway', on: 'top' },
  },
  // Musique d'ambiance (volume doux) : public/themes/halloween/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : l'illustration plein cadre (sceneArt) les remplace ; elles servent de repli.
    scene: { light: [], dark: [] },
    // Fond illustré jour/nuit (généré avec GPT-Image-2.6).
    sceneArt: { dark: halloweenNight, light: halloweenDay },
    particles: [
      // Feuilles mortes d'automne qui tombent par-dessus l'illustration.
      {
        svg: svg(
          24,
          24,
          `<path d="M12 2C7 7 5 12 7 18A6 7 0 0 0 17 18C19 12 17 7 12 2Z" fill="{1}"/><path d="M12 5V17" stroke="{2}" stroke-width="0.9" fill="none" stroke-linecap="round"/><path d="M12 9L8.5 7M12 9L15.5 7M12 12.5L8.5 10.5M12 12.5L15.5 10.5" stroke="{2}" stroke-width="0.6" fill="none"/>`,
        ),
        count: 10,
        size: 26,
        anim: 'g-fall',
        dur: 16,
        opacity: 0.9,
      },
      // Quelques chauves-souris qui dérivent lentement.
      { svg: svg(24, 24, bat(2, 8, 0.6, '{1}')), count: 4, size: 32, anim: 'g-drift', dur: 18, opacity: 0.5 },
    ],
    thumb: halloweenNight,
    parts: {
      send: svg(40, 40, pumpkin(20, 22, 1.15)),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="20" fill="{1}" opacity="0.35"/>`),
      'typing-1': svg(20, 20, pumpkin(10, 12, 0.5)),
      'typing-2': svg(20, 20, pumpkin(10, 12, 0.5)),
      'typing-3': svg(20, 20, pumpkin(10, 12, 0.5)),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{1}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3.2" fill="{1}"/>`),
    },
    empty: { art: '', title: 'Nuit d’Halloween', subtitle: 'Sous la lune, le cimetière s’éveille' },
  },
};

// ——— 2. Noël ———

const NOEL: DecorTheme = {
  id: 'noel',
  name: 'Noël',
  icon: '🎄',
  description: 'Rouge profond, vert sapin et doré, flocons discrets, guirlande et coins enneigés.',
  fonts: { ui: "'Lato', system-ui, sans-serif", accent: "'Mountains of Christmas', Georgia, serif", google: ['Mountains+of+Christmas:wght@700', 'Lato:wght@400;700'] },
  radius: { sm: 6, md: 10, lg: 16, bubble: 18 },
  light: { bg: '#fbf7f0', bgSidebar: '#f3ece0', surface: '#ffffff', surface2: '#f7f1e7', border: '#e6dcc9', borderStrong: '#d2c3a8', text: '#1d2a22', text2: '#3f4e46', text3: '#5a675f', userBubble: '#f6dcd8', assistantBubble: '#eaf3ec', codeBg: '#f6f2ea', accent: '#a11d2b', accentContrast: '#ffffff', deco: ['#b3202f', '#1e6b3a', '#c9a227'] },
  dark: { bg: '#0f1f17', bgSidebar: '#0b1811', surface: '#183022', surface2: '#142a1c', border: '#24412f', borderStrong: '#30553e', text: '#f4efe3', text2: '#d2cbb8', text3: '#a9b3a5', userBubble: '#4a1a1f', assistantBubble: '#16301f', codeBg: '#0a160f', accent: '#e8b84a', accentContrast: '#1a1a12', deco: ['#e04b55', '#3fae68', '#e8c25a'] },
  decor: {
    pattern: svg(140, 140, `<path d="${flake(26, 30, 10)}${flake(96, 72, 7)}${flake(44, 112, 6)}${flake(122, 124, 4)}" stroke="{t}" stroke-width="1.4" fill="none" stroke-linecap="round"/><circle cx="70" cy="18" r="1.6" fill="{t}"/><circle cx="12" cy="80" r="1.3" fill="{t}"/><circle cx="128" cy="30" r="1.2" fill="{t}"/>`),
    patternSize: 140,
    patternOpacity: 0.05,
    cornerTop: svg(190, 150, `<path d="M0 0H190Q176 17 160 10Q141 29 118 14Q97 33 74 16Q53 36 35 21Q22 47 15 68Q9 98 19 118Q5 128 0 150Z" fill="#ffffff" stroke="{3}" stroke-width="1" opacity="0.92"/><g transform="translate(46 40) rotate(-20)"><path d="M0 0Q10 -8 22 -2Q18 2 22 6Q10 10 0 0Z" fill="{2}"/></g><g transform="translate(52 44) rotate(40)"><path d="M0 0Q10 -8 22 -2Q18 2 22 6Q10 10 0 0Z" fill="{2}"/></g><circle cx="50" cy="44" r="4.2" fill="{1}"/><circle cx="57" cy="48" r="3.6" fill="{1}"/><circle cx="48" cy="52" r="3.2" fill="{1}"/>`),
    cornerBottom: svg(170, 150, `<path d="M55 22L80 62H68L95 100H80L108 140H2L30 100H15L42 62H30Z" fill="{2}"/><rect x="48" y="140" width="14" height="10" fill="{3}" opacity="0.7"/><circle cx="45" cy="80" r="3.5" fill="{1}"/><circle cx="68" cy="94" r="3.5" fill="{3}"/><circle cx="40" cy="120" r="3.5" fill="{3}"/><circle cx="78" cy="124" r="3.5" fill="{1}"/><g class="anim">${star5(55, 16, 10, 'fill="{3}"')}</g><rect x="112" y="112" width="40" height="32" rx="2" fill="{1}"/><rect x="128" y="112" width="8" height="32" fill="{3}"/><rect x="112" y="124" width="40" height="7" fill="{3}"/><path d="M132 112Q120 100 126 98Q132 98 132 112Q132 98 138 98Q144 100 132 112Z" fill="{3}"/>`),
    header: svg(64, 14, `<path d="M0 3Q16 11 32 3Q48 11 64 3" stroke="{2}" stroke-width="2.4" fill="none"/><rect x="14.5" y="6.2" width="3" height="2" fill="{3}"/><circle cx="16" cy="10.5" r="2.8" fill="{1}"/><rect x="46.5" y="6.2" width="3" height="2" fill="{3}"/><circle cx="48" cy="10.5" r="2.8" fill="{3}"/>`),
    headerHeight: 13,
    bullet: svg(32, 32, `<rect x="13" y="5" width="6" height="5" rx="1" fill="{3}"/><circle cx="16" cy="19" r="10" fill="{1}"/><path d="M8 17Q16 21 24 17" stroke="{3}" stroke-width="1.6" fill="none"/><circle cx="12.5" cy="15" r="2" fill="#ffffff" opacity="0.6"/>`),
    animation: { name: 'twinkle', on: 'bottom' },
  },
  // Musique d'ambiance (berceuse de Noël, boîte à musique) : public/themes/noel/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : la veillée illustrée (sceneArt) les remplace ; repli sinon.
    scene: { light: [], dark: [] },
    sceneArt: { dark: noelNight, light: noelDay },
    particles: [
      // Flocons de neige qui tombent doucement.
      { svg: svg(24, 24, `<path d="${flake(12, 12, 9)}" stroke="#eef4f6" stroke-width="1.1" fill="none" stroke-linecap="round"/>`), count: 11, size: 14, anim: 'g-fall', dur: 22, opacity: 0.5 },
    ],
    thumb: noelNight,
    parts: {
      send: svg(40, 40, `<path d="M20 32C12 30 11 20 16 13 19 8 20 4 20 0 21 6 26 10 28 17 30 25 26 32 20 32Z" fill="{2}"/><circle cx="20" cy="22" r="3" fill="{1}"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{2}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{1}"/>`),
      'typing-2': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{2}"/>`),
      'typing-3': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{3}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{2}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3" fill="{1}"/>`),
    },
    empty: { art: '', title: 'Noël', subtitle: 'Veillée sous la neige' },
  },
};

// ——— 3. Kawaii ———

const KAWAII: DecorTheme = {
  id: 'kawaii',
  name: 'Kawaii',
  icon: '🐱',
  description: 'Pastels rose poudré, menthe et lavande, petits chats ronds, nuages et étoiles.',
  fonts: { ui: "'Nunito', system-ui, sans-serif", accent: "'Fredoka', 'Nunito', sans-serif", google: ['Fredoka:wght@500;600', 'Nunito:wght@400;600;700'] },
  radius: { sm: 10, md: 14, lg: 22, bubble: 26 },
  light: { bg: '#fff7fa', bgSidebar: '#fdeef4', surface: '#ffffff', surface2: '#fbf2f8', border: '#f1dbe6', borderStrong: '#e4c3d4', text: '#3d2a3a', text2: '#5c475a', text3: '#76616f', userBubble: '#ffe0ec', assistantBubble: '#e6f6f0', codeBg: '#faf5fb', accent: '#a83e72', accentContrast: '#ffffff', deco: ['#f4a0bd', '#93d8bf', '#c2aeea'] },
  dark: { bg: '#2a2233', bgSidebar: '#231c2b', surface: '#342a40', surface2: '#2f2639', border: '#463a55', borderStrong: '#574869', text: '#fbeff6', text2: '#dccbe0', text3: '#b6a5bd', userBubble: '#57364a', assistantBubble: '#2c4440', codeBg: '#221b29', accent: '#f6a5c8', accentContrast: '#2a2233', deco: ['#f6a5c0', '#8fd6bd', '#c7b5ec'] },
  decor: {
    pattern: svg(120, 120, `${star5(18, 20, 6, 'fill="{t}"')}${heart(84, 30, 6, 'fill="{t}"')}${catFace(88, 90, 0.8, '{t}')}${star5(30, 92, 4, 'fill="{t}"')}<circle cx="58" cy="60" r="1.6" fill="{t}"/>`),
    patternSize: 120,
    patternOpacity: 0.05,
    cornerTop: svg(190, 150, `<path d="M18 72a18 18 0 0 1 30 -16a25 25 0 0 1 46 6a16 16 0 0 1 10 30H24a14 14 0 0 1 -6 -20Z" fill="{s}" stroke="{3}" stroke-width="2"/><path d="M112 34a10 10 0 0 1 16 -8a13 13 0 0 1 24 4a9 9 0 0 1 4 16H116a8 8 0 0 1 -4 -12Z" fill="{s}" stroke="{2}" stroke-width="1.8"/>${star5(150, 82, 9, 'fill="{3}"')}${star5(20, 22, 7, 'fill="{1}"')}${star5(176, 120, 5, 'fill="{1}"')}<path d="M70 20A12 12 0 1 0 82 36A9 9 0 1 1 70 20Z" fill="{3}"/>`),
    cornerBottom: svg(170, 150, `<g class="anim"><path d="M104 128Q140 120 132 96" stroke="{2}" stroke-width="7" fill="none" stroke-linecap="round"/><ellipse cx="72" cy="122" rx="36" ry="27" fill="{2}"/>${catFace(72, 82, 2.4, '{2}')}<ellipse cx="58" cy="146" rx="9" ry="5" fill="{2}"/><ellipse cx="86" cy="146" rx="9" ry="5" fill="{2}"/></g>${star5(138, 40, 8, 'fill="{3}"')}${heart(24, 50, 8, 'fill="{1}"')}${star5(150, 76, 4, 'fill="{1}"')}`),
    header: svg(40, 12, `${star5(10, 6, 4, 'fill="{3}"')}<circle cx="30" cy="6" r="2.2" fill="{1}"/>`),
    headerHeight: 10,
    bullet: svg(32, 32, catFace(16, 19, 1.15, '{1}')),
    animation: { name: 'float', on: 'bottom' },
  },
  // Musique d'ambiance (berceuse mignonne) : public/themes/kawaii/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : les chats sur les nuages illustrés (sceneArt) les remplacent ; repli sinon.
    scene: { light: [], dark: [] },
    sceneArt: { dark: kawaiiNight, light: kawaiiDay },
    particles: [
      // Petits cœurs pastel qui flottent doucement.
      { svg: svg(24, 24, `<path d="M12 18C8 15 5 12 5 9C5 7 7 6 9 7C10.5 7.8 12 9 12 10C12 9 13.5 7.8 15 7C17 6 19 7 19 9C19 12 16 15 12 18Z" fill="{1}"/>`), count: 12, size: 13, anim: 'g-drift', dur: 16, opacity: 0.5 },
    ],
    thumb: kawaiiNight,
    parts: {
      send: svg(40, 40, `<path d="M20 31C13 25 8 20 8 15C8 11 11 9 15 10.5C17.5 11.5 20 14 20 16.5C20 14 22.5 11.5 25 10.5C29 9 32 11 32 15C32 20 27 25 20 31Z" fill="{s}"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{1}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{1}"/>`),
      'typing-2': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{2}"/>`),
      'typing-3': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{3}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{1}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3" fill="{1}"/>`),
    },
    empty: { art: '', title: 'Kawaii', subtitle: 'Doux rêves' },
  },
};

// ——— 4. Rose Glam ———

const ROSE_GLAM: DecorTheme = {
  id: 'rose-glam',
  name: 'Rose Glam',
  icon: '💖',
  description: 'Rose bonbon et blanc, cœurs et étincelles discrets, dégradés doux.',
  fonts: { ui: "'Poppins', system-ui, sans-serif", accent: "'Playfair Display', Georgia, serif", google: ['Playfair+Display:ital,wght@0,600;1,600', 'Poppins:wght@400;500;600'] },
  radius: { sm: 8, md: 12, lg: 20, bubble: 22 },
  light: { bg: '#fff5f8', bgSidebar: '#ffe9f0', surface: '#ffffff', surface2: '#fff0f5', border: '#f6d3df', borderStrong: '#eeb7ca', text: '#3a1426', text2: '#5e3046', text3: '#7a4c60', userBubble: '#ffd6e6', assistantBubble: '#fff0f6', codeBg: '#fff4f8', accent: '#c2185b', accentContrast: '#ffffff', deco: ['#ff4f9a', '#f7a8c8', '#d4a24c'] },
  dark: { bg: '#2a0f1d', bgSidebar: '#230b18', surface: '#3a1528', surface2: '#321223', border: '#57233d', borderStrong: '#6d2e4e', text: '#ffeef5', text2: '#f0c9da', text3: '#c999ae', userBubble: '#6a1f42', assistantBubble: '#381627', codeBg: '#1f0a15', accent: '#ff6fae', accentContrast: '#2a0f1d', deco: ['#ff6fae', '#ffb3d1', '#f2c46d'] },
  decor: {
    pattern: svg(120, 120, `${sparkle(20, 26, 7, 'fill="{t}"')}${sparkle(86, 62, 5, 'fill="{t}"')}${sparkle(40, 96, 4, 'fill="{t}"')}${heart(100, 104, 5, 'fill="{t}"')}${heart(62, 22, 4, 'fill="{t}"')}`),
    patternSize: 120,
    patternOpacity: 0.045,
    cornerTop: svg(180, 150, `<defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{1}"/><stop offset="1" stop-color="{3}"/></linearGradient></defs><g class="anim">${sparkle(40, 40, 26, 'fill="url(#rg)"')}${sparkle(150, 26, 9, 'fill="{3}"')}${sparkle(24, 112, 8, 'fill="{2}"')}</g>${heart(112, 74, 22, 'fill="none" stroke="{1}" stroke-width="2.4"')}${heart(112, 74, 13, 'fill="{2}" opacity="0.7"')}`),
    cornerBottom: svg(170, 140, `<defs><linearGradient id="rgb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{2}"/><stop offset="1" stop-color="{1}"/></linearGradient></defs>${heart(52, 96, 28, 'fill="url(#rgb)"')}${heart(104, 114, 14, 'fill="{2}"')}${sparkle(126, 64, 10, 'fill="{3}"')}${sparkle(20, 40, 6, 'fill="{3}"')}`),
    header: svg(56, 10, `<path d="M0 5H22M34 5H56" stroke="{2}" stroke-width="1.2"/><path d="M28 1L32 5L28 9L24 5Z" fill="{3}"/>`),
    headerHeight: 9,
    bullet: svg(32, 32, `<defs><linearGradient id="rbu" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{1}"/><stop offset="1" stop-color="{3}"/></linearGradient></defs>${sparkle(16, 16, 13, 'fill="url(#rbu)"')}`),
    animation: { name: 'twinkle', on: 'top' },
    gradient: 'radial-gradient(ellipse at 92% 0%, color-mix(in srgb, var(--accent) 11%, transparent), transparent 55%), radial-gradient(ellipse at 0% 100%, color-mix(in srgb, var(--accent) 8%, transparent), transparent 50%)',
  },
  // Musique d'ambiance (glam romantique) : public/themes/rose-glam/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : le boudoir illustré (sceneArt) les remplace ; repli sinon.
    scene: { light: [], dark: [] },
    sceneArt: { dark: roseGlamNight, light: roseGlamDay },
    particles: [
      // Étincelles dorées qui scintillent et dérivent doucement.
      { svg: svg(24, 24, `<path d="M12 3C12.6 9 15 11.4 21 12C15 12.6 12.6 15 12 21C11.4 15 9 12.6 3 12C9 11.4 11.4 9 12 3Z" fill="{3}"/>`), count: 13, size: 13, anim: 'g-drift', dur: 16, opacity: 0.5 },
    ],
    thumb: roseGlamNight,
    parts: {
      send: svg(40, 40, `<path d="M20 31C8 22 8 13 14 10C17.2 8.4 20 10.4 20 13.4C20 10.4 22.8 8.4 26 10C32 13 32 22 20 31Z" fill="{1}"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{1}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{1}"/>`),
      'typing-2': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{2}"/>`),
      'typing-3': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{3}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{1}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3" fill="{1}"/>`),
    },
    empty: { art: '', title: 'Rose Glam', subtitle: 'Boudoir rosé' },
  },
};

// ——— 5. Tech ———

const TECH: DecorTheme = {
  id: 'tech',
  name: 'Tech',
  icon: '💻',
  description: 'Vert terminal sur noir (ou bleu circuit en clair), motif de circuit imprimé, coins droits.',
  fonts: { ui: "'IBM Plex Sans', system-ui, sans-serif", accent: "'JetBrains Mono', Consolas, monospace", google: ['JetBrains+Mono:wght@500;700', 'IBM+Plex+Sans:wght@400;500;600'] },
  radius: { sm: 2, md: 3, lg: 4, bubble: 3 },
  shape: 'square',
  light: { bg: '#f3f7f6', bgSidebar: '#e9f0ee', surface: '#ffffff', surface2: '#eef4f2', border: '#cfdcd8', borderStrong: '#b3c6c0', text: '#0f1f1a', text2: '#2f4640', text3: '#4b5f59', userBubble: '#dff0e8', assistantBubble: '#f7faf9', codeBg: '#eaf1ef', accent: '#0b7a4b', accentContrast: '#ffffff', deco: ['#0b7a4b', '#1a5f8a', '#0f1f1a'] },
  dark: { bg: '#0a0f0c', bgSidebar: '#070b09', surface: '#111a15', surface2: '#0e1511', border: '#1f3128', borderStrong: '#2a4436', text: '#d7ffe6', text2: '#a6d9b9', text3: '#7fae91', userBubble: '#12301f', assistantBubble: '#0d1511', codeBg: '#050806', accent: '#39ff88', accentContrast: '#04140b', deco: ['#39ff88', '#2bb3ff', '#d7ffe6'] },
  decor: {
    pattern: svg(160, 160, `<g stroke="{t}" stroke-width="2" fill="none"><path d="M0 40H40L60 60H100M120 0V30L140 50V100M20 160V120L40 100H70M160 130H130L110 150V160M100 60V90H130"/><circle cx="100" cy="60" r="4"/><circle cx="140" cy="100" r="4"/><circle cx="70" cy="100" r="4"/><circle cx="130" cy="90" r="4"/></g><rect x="56" y="120" width="18" height="12" fill="{t}"/>`),
    patternSize: 160,
    patternOpacity: 0.05,
    cornerTop: svg(190, 150, `<g stroke="{1}" stroke-width="2" fill="none"><path d="M0 30H50L70 50V96M0 70H30L50 90V140M90 0V20L110 40M150 0V30L170 50H190"/><rect x="96" y="44" width="44" height="44"/><path d="M104 44V36M114 44V36M124 44V36M134 44V36M104 88V96M114 88V96M124 88V96M134 88V96M96 54H88M96 66H88M96 78H88M140 54H148M140 66H148M140 78H148"/><circle cx="70" cy="96" r="4"/><circle cx="50" cy="140" r="4"/><circle cx="110" cy="40" r="3"/></g><rect x="106" y="56" width="24" height="5" fill="{2}"/><rect x="106" y="66" width="16" height="5" fill="{2}" opacity="0.7"/>`),
    cornerBottom: svg(190, 110, `<rect x="10" y="20" width="170" height="80" rx="2" fill="{s}" stroke="{1}" stroke-width="2"/><path d="M10 34H180" stroke="{1}" stroke-width="1.5"/><circle cx="20" cy="27" r="2.5" fill="{1}"/><circle cx="29" cy="27" r="2.5" fill="{2}"/><path d="M22 52L30 58L22 64" stroke="{1}" stroke-width="2.4" fill="none"/><rect x="38" y="55" width="60" height="5" fill="{2}"/><rect x="22" y="74" width="40" height="5" fill="{1}" opacity="0.6"/><rect class="anim" x="68" y="72" width="9" height="11" fill="{1}"/>`),
    header: svg(60, 8, `<path d="M0 4H24M32 4H44L48 1H60" stroke="{1}" stroke-width="1.3" fill="none"/><circle cx="28" cy="4" r="2.2" stroke="{1}" stroke-width="1.2" fill="none"/>`),
    headerHeight: 8,
    bullet: svg(32, 32, `<rect x="9" y="9" width="14" height="14" fill="{1}"/><path d="M12 9V5M16 9V5M20 9V5M12 23V27M16 23V27M20 23V27M9 12H5M9 16H5M9 20H5M23 12H27M23 16H27M23 20H27" stroke="{1}" stroke-width="1.6"/>`),
    animation: { name: 'blink', on: 'bottom' },
  },
  // Musique d'ambiance (lo-fi tech) : public/themes/tech/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : le circuit imprimé illustré (sceneArt) les remplace ; repli sinon.
    scene: { light: [], dark: [] },
    sceneArt: { dark: techNight, light: techDay },
    particles: [
      // Petits nœuds de données qui dérivent le long du circuit.
      { svg: svg(24, 24, `<rect x="9" y="9" width="6" height="6" fill="{1}" opacity="0.14"/><rect x="11" y="11" width="2" height="2" fill="{1}"/>`), count: 13, size: 12, anim: 'g-drift', dur: 15, opacity: 0.5 },
    ],
    thumb: techNight,
    parts: {
      send: svg(40, 40, `<path d="M12 8L28 20L12 32Z" fill="{s}"/>`),
      'send-hover': svg(56, 56, `<rect x="10" y="10" width="36" height="36" fill="{1}" opacity="0.28"/>`),
      'typing-1': svg(20, 20, `<rect x="7" y="7" width="6" height="6" fill="{1}"/>`),
      'typing-2': svg(20, 20, `<rect x="7" y="7" width="6" height="6" fill="{2}"/>`),
      'typing-3': svg(20, 20, `<rect x="7" y="7" width="6" height="6" fill="{3}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" fill="{1}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<rect x="2" y="2" width="6" height="6" fill="{1}"/>`),
    },
    empty: { art: '', title: 'Tech', subtitle: 'Système prêt' },
  },
};

// ——— 6. Futur ———

function perspectiveGrid() {
  let d = '';
  for (const y of [18, 42, 74, 116, 170, 240, 326]) d += `M0 ${y}H1000`;
  for (let x = -1500; x <= 2500; x += 250) d += `M500 0L${x} 400`;
  return svg(1000, 400, `<path d="${d}" stroke="{1}" stroke-width="2" fill="none"/>`, 'preserveAspectRatio="none"');
}

const FUTUR: DecorTheme = {
  id: 'futur',
  name: 'Futur',
  icon: '🚀',
  description: 'Bleu nuit et cyan néon, lueurs douces, grille en perspective, coins biseautés.',
  fonts: { ui: "'Exo 2', system-ui, sans-serif", accent: "'Orbitron', 'Exo 2', sans-serif", google: ['Orbitron:wght@500;700', 'Exo+2:wght@400;500;600'] },
  radius: { sm: 4, md: 6, lg: 10, bubble: 6 },
  shape: 'bevel',
  glow: true,
  light: { bg: '#f2f6fb', bgSidebar: '#e8eff8', surface: '#ffffff', surface2: '#edf3fa', border: '#cfdbea', borderStrong: '#b3c5dc', text: '#0b1830', text2: '#2c3d5a', text3: '#475a77', userBubble: '#d9f3fb', assistantBubble: '#f6f9fd', codeBg: '#eaf0f8', accent: '#00709f', accentContrast: '#ffffff', deco: ['#00a8d6', '#3b5bdb', '#0b1830'] },
  dark: { bg: '#070d1f', bgSidebar: '#050a18', surface: '#0e1830', surface2: '#0b1428', border: '#1b2a4d', borderStrong: '#26396a', text: '#e6f4ff', text2: '#b4cdea', text3: '#8aa4c6', userBubble: '#0d3346', assistantBubble: '#0b152b', codeBg: '#040814', accent: '#22e1ff', accentContrast: '#031018', deco: ['#22e1ff', '#7b8cff', '#e6f4ff'] },
  decor: {
    pattern: perspectiveGrid(),
    patternSize: 1000,
    patternMode: 'bottom',
    patternOpacity: 0.05,
    cornerTop: svg(180, 140, `<g stroke="{1}" stroke-width="2.4" fill="none"><path d="M10 74V22L22 10H96"/><path d="M10 92V84M114 10H122"/><path d="M28 30H70M28 40H54" stroke-width="3" opacity="0.7"/></g><g class="anim"><circle cx="128" cy="68" r="20" stroke="{2}" stroke-width="2" fill="none" stroke-dasharray="6 5"/><circle cx="128" cy="68" r="8" stroke="{1}" stroke-width="2" fill="none"/></g><path d="M128 40V50M128 86V96M100 68H110M146 68H156" stroke="{1}" stroke-width="1.6"/>`),
    cornerBottom: svg(180, 120, `<g stroke="{1}" stroke-width="2" fill="none"><path d="M10 30V98L22 110H90"/><path d="${hex(70, 52, 14)}${hex(94, 66, 14)}${hex(94, 38, 14)}" stroke="{2}"/><path d="${hex(118, 52, 14)}"/></g><circle cx="94" cy="66" r="4" fill="{1}"/>`),
    header: svg(80, 8, `<path d="M0 4H30M34 4H40M44 1L48 4L44 7M50 4H80" stroke="{1}" stroke-width="1.3" fill="none"/>`),
    headerHeight: 8,
    bullet: svg(32, 32, `<path d="${hex(16, 16, 12)}" stroke="{1}" stroke-width="2.2" fill="none"/><circle cx="16" cy="16" r="4" fill="{1}"/>`),
    animation: { name: 'pulse', on: 'top' },
    gradient: 'radial-gradient(ellipse at 50% -12%, color-mix(in srgb, var(--accent) 13%, transparent), transparent 62%)',
  },
  // Musique d'ambiance (SF cinématique) : public/themes/futur/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : la cité orbitale illustrée (sceneArt) les remplace ; repli sinon.
    scene: { light: [], dark: [] },
    sceneArt: { dark: futurNight, light: futurDay },
    particles: [
      // Particules lumineuses qui dérivent dans le ciel.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="4" fill="{1}" opacity="0.14"/><path d="M12 8L14 12 12 16 10 12Z" fill="{1}"/>`), count: 14, size: 12, anim: 'g-drift', dur: 16, opacity: 0.5 },
    ],
    thumb: futurNight,
    parts: {
      send: svg(40, 40, `<path d="M12 8L28 20L12 32Z" fill="{s}"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{1}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{1}"/>`),
      'typing-2': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{2}"/>`),
      'typing-3': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{3}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="2" fill="{1}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<rect x="2" y="2" width="6" height="6" rx="1" fill="{1}"/>`),
    },
    empty: { art: '', title: 'Futur', subtitle: 'En orbite' },
  },
};

// ——— 7. Léonard de Vinci ———

const VINCI: DecorTheme = {
  id: 'vinci',
  name: 'Léonard de Vinci',
  icon: '📜',
  description: 'Parchemin et sépia, croquis techniques à la sanguine, écriture manuscrite, carnet ancien.',
  fonts: { ui: "'Alegreya', Georgia, serif", accent: "'Caveat', 'Segoe Print', cursive", google: ['Caveat:wght@600;700', 'Alegreya:wght@400;500;700'] },
  radius: { sm: 3, md: 5, lg: 8, bubble: 8 },
  border: 'double',
  light: { bg: '#f3e9d2', bgSidebar: '#ecdfc2', surface: '#f8f0dc', surface2: '#efe3c8', border: '#d8c49c', borderStrong: '#c4a874', text: '#2e2114', text2: '#4d3a24', text3: '#62503a', userBubble: '#ead6b3', assistantBubble: '#f6edd7', codeBg: '#efe4cb', accent: '#933720', accentContrast: '#ffffff', deco: ['#a0442a', '#6b4a2b', '#2e2114'] },
  dark: { bg: '#1f1810', bgSidebar: '#19130c', surface: '#2a2116', surface2: '#241c12', border: '#3e3122', borderStrong: '#52412c', text: '#f1e4c8', text2: '#d4c19e', text3: '#ad9a7a', userBubble: '#47301f', assistantBubble: '#281f14', codeBg: '#15100a', accent: '#e08a5f', accentContrast: '#1f1810', deco: ['#d0754f', '#c9a874', '#f1e4c8'] },
  decor: {
    pattern: svg(180, 180, `<g stroke="{t}" stroke-width="1.4" fill="none"><path d="${gear(40, 40, 15, 10)}"/><circle cx="40" cy="40" r="5"/><path d="${gear(132, 122, 11, 8)}"/><path d="M84 30q5 -4 10 0t10 0t10 0t10 0M84 40q5 -4 10 0t10 0t10 0M20 110q5 -4 10 0t10 0t10 0t10 0t10 0M20 120q5 -4 10 0t10 0"/><path d="M100 170H170M100 166V174M135 166V174M170 166V174"/></g>`),
    patternSize: 180,
    patternOpacity: 0.05,
    cornerTop: svg(200, 170, `<g stroke="{1}" fill="none"><g class="anim"><path d="${gear(62, 62, 38, 14)}" stroke-width="1.6"/><circle cx="62" cy="62" r="12" stroke-width="1.3"/><path d="M62 30V94M30 62H94" stroke-width="0.8"/></g><path d="${gear(122, 98, 26, 10)}" stroke-width="1.5"/><circle cx="122" cy="98" r="8" stroke-width="1.2"/><circle cx="62" cy="62" r="54" stroke-width="0.8" stroke-dasharray="3 4"/><path d="M0 0L190 160" stroke-width="0.7" stroke-dasharray="2 5"/></g><path d="M150 30q4 -3 8 0t8 0t8 0M150 38q4 -3 8 0t8 0" stroke="{2}" stroke-width="1" fill="none"/>`),
    cornerBottom: svg(200, 170, `<g stroke="{1}" fill="none" stroke-width="1.4"><path d="M24 150Q74 50 186 34"/><path d="M186 34Q168 72 148 74Q138 102 116 104Q106 128 84 128Q70 142 50 144Z" stroke-width="1.1"/><path d="M24 150L186 34M24 150L148 74M24 150L116 104M24 150L84 128"/><circle cx="24" cy="150" r="4"/></g><g stroke="{2}" fill="none" stroke-width="1"><rect x="132" y="108" width="50" height="50"/><circle cx="157" cy="128" r="30"/><path d="M132 108L182 158M182 108L132 158M157 98V168"/></g>`),
    header: svg(40, 8, `<path d="M0 2H40M0 6H40" stroke="{2}" stroke-width="0.9"/>`),
    headerHeight: 8,
    bullet: svg(32, 32, `<path d="${gear(16, 16, 12, 9)}" stroke="{1}" stroke-width="1.8" fill="none"/><circle cx="16" cy="16" r="4" stroke="{1}" stroke-width="1.6" fill="none"/>`),
    animation: { name: 'spin', on: 'top' },
  },
  // Musique d'ambiance (Renaissance) : public/themes/vinci/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : l'illustration de codex (sceneArt) les remplace ; repli sinon.
    scene: { light: [], dark: [] },
    // Fond illustré : codex de jour / codex à la chandelle la nuit (GPT-Image-2.6).
    sceneArt: { dark: vinciNight, light: vinciDay },
    particles: [
      // Fines poussières chaudes qui dérivent dans la lumière.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="3.5" fill="{1}" opacity="0.16"/><circle cx="12" cy="12" r="1.3" fill="{1}"/>`), count: 10, size: 10, anim: 'g-drift', dur: 18, opacity: 0.5 },
    ],
    thumb: vinciNight,
    parts: {
      send: svg(40, 40, `<circle cx="20" cy="12" r="2.4" fill="{1}"/><path d="M20 12L12 30M20 12L28 30" stroke="{1}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{1}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, `<circle cx="10" cy="11" r="3" fill="{1}"/>`),
      'typing-2': svg(20, 20, `<circle cx="10" cy="11" r="3" fill="{1}"/>`),
      'typing-3': svg(20, 20, `<circle cx="10" cy="11" r="3" fill="{1}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{1}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3" fill="{1}"/>`),
    },
    empty: { art: '', title: 'Le Codex', subtitle: 'Carnet d’études à la sanguine' },
  },
};

// ——— 8. Love Forever ———

const LOVE: DecorTheme = {
  id: 'love-forever',
  name: 'Love Forever',
  icon: '❤️',
  description: 'Rouge passion, blanc crème et doré rosé, cœurs entrelacés, rubans et pluie de petits cœurs.',
  fonts: { ui: "'Nunito', system-ui, sans-serif", accent: "'Dancing Script', 'Segoe Script', cursive", google: ['Dancing+Script:wght@600;700', 'Nunito:wght@400;600;700'] },
  radius: { sm: 8, md: 12, lg: 20, bubble: 24 },
  light: { bg: '#fff8f1', bgSidebar: '#fbefe4', surface: '#fffdf9', surface2: '#fbf2e8', border: '#efd9c8', borderStrong: '#e2bfa8', text: '#3a1015', text2: '#5c2a30', text3: '#76474b', userBubble: '#fbd9d9', assistantBubble: '#fff3ea', codeBg: '#fbf3ea', accent: '#b3122d', accentContrast: '#ffffff', deco: ['#c8102e', '#c98f78', '#e6b8a2'] },
  dark: { bg: '#240a10', bgSidebar: '#1d080d', surface: '#331118', surface2: '#2c0e14', border: '#4d1b25', borderStrong: '#632433', text: '#fff1ea', text2: '#f0cfc6', text3: '#c99e98', userBubble: '#5c1826', assistantBubble: '#320f16', codeBg: '#19060a', accent: '#ff6b81', accentContrast: '#240a10', deco: ['#ff4d6d', '#e8b4a0', '#f6d2c2'] },
  decor: {
    pattern: svg(130, 130, `${heart(20, 20, 5, 'fill="{t}"')}${heart(80, 40, 3.5, 'fill="{t}"')}${heart(46, 76, 4.5, 'fill="{t}"')}${heart(108, 96, 5, 'fill="{t}"')}${heart(20, 116, 3, 'fill="{t}"')}${heart(114, 10, 2.5, 'fill="{t}"')}`),
    patternSize: 130,
    patternOpacity: 0.05,
    cornerTop: svg(190, 160, `<path d="M8 18C40 6 54 38 32 50C10 62 22 92 54 98" stroke="{3}" stroke-width="4" fill="none" stroke-linecap="round"/><g class="anim">${heart(78, 70, 30, 'fill="none" stroke="{1}" stroke-width="3"')}${heart(116, 86, 26, 'fill="none" stroke="{2}" stroke-width="3"')}</g>${heart(160, 30, 7, 'fill="{1}"')}${heart(28, 132, 6, 'fill="{2}"')}`),
    cornerBottom: svg(190, 130, `<path d="M8 84Q58 54 108 84T186 74" stroke="{2}" stroke-width="9" fill="none" stroke-linecap="round" opacity="0.85"/><path d="M8 84Q58 54 108 84T186 74" stroke="{3}" stroke-width="2" fill="none" stroke-dasharray="1 6" stroke-linecap="round"/><path d="M8 84L0 100M8 84L18 102" stroke="{2}" stroke-width="5" stroke-linecap="round"/>${heart(60, 40, 12, 'fill="{1}"')}${heart(96, 28, 7, 'fill="{2}"')}${heart(140, 46, 9, 'fill="{1}"')}`),
    header: svg(50, 12, `<path d="M0 6Q12.5 0 25 6T50 6" stroke="{2}" stroke-width="1.4" fill="none"/>${heart(25, 6.4, 3.4, 'fill="{1}"')}`),
    headerHeight: 10,
    bullet: svg(32, 32, heart(16, 15, 12, 'fill="{1}"')),
    animation: { name: 'pulse', on: 'top' },
  },
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : l'illustration (sceneArt) les remplace ; repli sinon.
    scene: { light: [], dark: [] },
    sceneArt: { dark: loveNight, light: loveDay },
    particles: [
      // Pluie de petits cœurs.
      { svg: svg(26, 26, heart(13, 12, 8, 'fill="{1}"')), count: 14, size: 13, anim: 'g-fall', dur: 15, opacity: 0.5 },
      // Étincelles d'or rosé qui dérivent.
      { svg: svg(20, 20, `<path d="M10 4L11.5 8.5 16 10 11.5 11.5 10 16 8.5 11.5 4 10 8.5 8.5Z" fill="{3}"/><circle cx="10" cy="10" r="1.2" fill="{2}"/>`), count: 10, size: 10, anim: 'g-drift', dur: 18, opacity: 0.45 },
    ],
    thumb: loveNight,
    parts: {
      send: svg(40, 40, heart(20, 19, 15, 'fill="{s}"')),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{1}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, heart(10, 9, 6, 'fill="{1}"')),
      'typing-2': svg(20, 20, heart(10, 9, 6, 'fill="{2}"')),
      'typing-3': svg(20, 20, heart(10, 9, 6, 'fill="{3}"')),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{1}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<rect x="2" y="2" width="6" height="6" rx="2" fill="{1}"/>`),
    },
    empty: { art: '', title: 'Love Forever', subtitle: 'Pour toujours' },
  },
};

// ——— Formes des thèmes Belle Époque, Gothique et Steampunk ———

/** Fleur stylisée Art nouveau (5 pétales en ellipses) centrée en (x, y). */
function flower(x: number, y: number, r: number, fill: string, center: string) {
  let out = '';
  for (let i = 0; i < 5; i++) out += `<ellipse cx="${x}" cy="${r1(y - r * 0.55)}" rx="${r1(r * 0.32)}" ry="${r1(r * 0.55)}" transform="rotate(${i * 72} ${x} ${y})" fill="${fill}"/>`;
  return out + `<circle cx="${x}" cy="${y}" r="${r1(r * 0.22)}" fill="${center}"/>`;
}

/** Quadrilobe gothique (contour). */
function quatrefoil(cx: number, cy: number, r: number) {
  const o = r * 0.55;
  return `<circle cx="${r1(cx - o)}" cy="${cy}" r="${r1(r * 0.5)}"/><circle cx="${r1(cx + o)}" cy="${cy}" r="${r1(r * 0.5)}"/><circle cx="${cx}" cy="${r1(cy - o)}" r="${r1(r * 0.5)}"/><circle cx="${cx}" cy="${r1(cy + o)}" r="${r1(r * 0.5)}"/>`;
}

/** Bougie avec sa flamme (groupe class="anim" pour le vacillement) ; pied en (x, y), hauteur h. */
function candle(x: number, y: number, h: number, wax: string, flame: string) {
  return `<rect x="${x - 6}" y="${y - h}" width="12" height="${h}" rx="2" fill="${wax}"/><path d="M${x - 6} ${y - h + 4}q3 5 0 9" stroke="${wax}" stroke-width="2.5" fill="none" opacity="0.6"/><line x1="${x}" y1="${y - h}" x2="${x}" y2="${y - h - 5}" stroke="{t}" stroke-width="1.2"/><g class="anim"><path d="M${x} ${y - h - 22}C${x + 7} ${y - h - 12} ${x + 6} ${y - h - 4} ${x} ${y - h - 3}C${x - 6} ${y - h - 4} ${x - 7} ${y - h - 12} ${x} ${y - h - 22}Z" fill="${flame}"/><path d="M${x} ${y - h - 13}C${x + 3} ${y - h - 8} ${x + 2} ${y - h - 5} ${x} ${y - h - 4}C${x - 2} ${y - h - 5} ${x - 3} ${y - h - 8} ${x} ${y - h - 13}Z" fill="#fff6d8"/></g>`;
}

/** Cadran de manomètre (décoratif). */
function gauge(cx: number, cy: number, r: number) {
  let ticks = '';
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (0.75 + i * 0.15);
    const r0 = i % 5 === 0 ? r * 0.68 : r * 0.76;
    ticks += `M${r1(cx + r0 * Math.cos(a))} ${r1(cy + r0 * Math.sin(a))}L${r1(cx + r * 0.86 * Math.cos(a))} ${r1(cy + r * 0.86 * Math.sin(a))}`;
  }
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="{s}" stroke="{1}" stroke-width="3.5"/><circle cx="${cx}" cy="${cy}" r="${r1(r - 5)}" fill="none" stroke="{3}" stroke-width="0.8"/><path d="${ticks}" stroke="{t}" stroke-width="1.4"/><path d="M${r1(cx + r * 0.55 * Math.cos(Math.PI * 1.85))} ${r1(cy + r * 0.55 * Math.sin(Math.PI * 1.85))}A${r1(r * 0.55)} ${r1(r * 0.55)} 0 0 1 ${r1(cx + r * 0.55 * Math.cos(Math.PI * 2.25))} ${r1(cy + r * 0.55 * Math.sin(Math.PI * 2.25))}" stroke="#b03a2e" stroke-width="2.4" fill="none"/><line x1="${cx}" y1="${cy}" x2="${r1(cx + r * 0.7 * Math.cos(Math.PI * 1.62))}" y2="${r1(cy + r * 0.7 * Math.sin(Math.PI * 1.62))}" stroke="#8b1e12" stroke-width="2" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="3.4" fill="{1}"/>`;
}

const rivet = (x: number, y: number, r = 3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="{1}"/><circle cx="${r1(x - r * 0.3)}" cy="${r1(y - r * 0.3)}" r="${r1(r * 0.35)}" fill="#fff" opacity="0.55"/>`;

// ——— 9. Belle Époque / Art nouveau ———

const BELLE_EPOQUE: DecorTheme = {
  id: 'belle-epoque',
  name: 'Belle Époque',
  icon: '🌿',
  description: 'Art nouveau : ivoire, émeraude et bordeaux, filets dorés, courbes « coup de fouet » et cadres ornementés.',
  fonts: { ui: "'Lora', Georgia, serif", accent: "'Cinzel', 'Trajan Pro', Georgia, serif", google: ['Cinzel:wght@500;700', 'Lora:wght@400;500;600'] },
  radius: { sm: 4, md: 6, lg: 10, bubble: 6 },
  light: { bg: '#fbf6ea', bgSidebar: '#f4ecd8', surface: '#fffdf6', surface2: '#f6efdf', border: '#e3d6b6', borderStrong: '#cfbd8f', text: '#2a2418', text2: '#4a3f2a', text3: '#5e5139', userBubble: '#e3eee5', assistantBubble: '#fffbf2', codeBg: '#f5eedd', accent: '#0f5e45', accentContrast: '#ffffff', deco: ['#0f5e45', '#7d1d34', '#b08a2e'] },
  dark: { bg: '#18201b', bgSidebar: '#131a16', surface: '#212b25', surface2: '#1c2520', border: '#33423a', borderStrong: '#44574c', text: '#f3ead6', text2: '#d6c9aa', text3: '#ab9f84', userBubble: '#1f3d31', assistantBubble: '#1c2620', codeBg: '#101612', accent: '#d4b25a', accentContrast: '#18201b', deco: ['#3fae83', '#c0546d', '#d4b25a'] },
  decor: {
    pattern: svg(140, 140, `${flower(30, 32, 12, '{t}', '{t}')}${flower(104, 100, 9, '{t}', '{t}')}<path d="M70 20C90 30 60 50 84 64M14 96C30 86 46 112 60 100M118 30q8 10 0 20" stroke="{t}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`),
    patternSize: 140,
    patternOpacity: 0.045,
    cornerTop: svg(200, 170, `<path d="M6 168V6H196" stroke="{3}" stroke-width="1.6" fill="none"/><path d="M13 160V13H188" stroke="{3}" stroke-width="0.7" fill="none"/><path d="M22 22C70 18 84 64 128 46C156 34 166 58 146 70C132 78 122 64 134 58" stroke="{1}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M22 22C18 70 62 84 46 128C36 154 58 162 68 146C74 134 62 124 56 134" stroke="{2}" stroke-width="2" fill="none" stroke-linecap="round"/>${flower(30, 30, 13, '{2}', '{3}')}<path d="M80 34q14 -12 26 -4q-12 4 -26 4ZM34 82q-12 14 -4 26q4 -12 4 -26Z" fill="{1}" opacity="0.85"/>`),
    cornerBottom: svg(200, 160, `<path d="M6 0V154H196" stroke="{3}" stroke-width="1.6" fill="none"/><path d="M13 0V147H188" stroke="{3}" stroke-width="0.7" fill="none"/><path d="M24 140C64 146 90 110 128 120C156 128 170 108 156 96C146 88 134 100 144 108" stroke="{1}" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M40 140C40 110 60 90 54 64" stroke="{1}" stroke-width="1.6" fill="none"/>${flower(54, 58, 14, '{2}', '{3}')}<path d="M54 100q-16 -6 -22 6q12 2 22 -6ZM54 118q16 -6 22 6q-12 2 -22 -6Z" fill="{1}" opacity="0.85"/>`),
    header: svg(60, 12, `<path d="M0 6H18C24 6 24 1 30 1C36 1 36 11 42 11C48 11 48 6 60 6" stroke="{3}" stroke-width="1.3" fill="none"/><circle cx="30" cy="6" r="1.4" fill="{2}"/>`),
    headerHeight: 10,
    bullet: svg(32, 32, flower(16, 16, 14, '{2}', '{3}')),
    frameCorner: `<path d="M1.5 22V5.5Q1.5 1.5 5.5 1.5H22" stroke="{3}" stroke-width="1.3" fill="none"/><path d="M5 12Q5 5 12 5" stroke="{3}" stroke-width="0.9" fill="none"/><circle cx="5" cy="5" r="1.6" fill="{2}"/>`,
  },
  // Musique d'ambiance (valse Belle Époque) : public/themes/belle-epoque/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : le cadre Art nouveau illustré (sceneArt) les remplace ; repli sinon.
    scene: { light: [], dark: [] },
    // Fond illustré : cadre Art nouveau au gaz la nuit / en ivoire le jour (GPT-Image-2.6).
    sceneArt: { dark: belleEpoqueNight, light: belleEpoqueDay },
    particles: [
      // Fines lucioles / poussières dorées qui flottent dans la lumière.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="3.5" fill="{3}" opacity="0.18"/><circle cx="12" cy="12" r="1.4" fill="{3}"/>`), count: 12, size: 11, anim: 'g-drift', dur: 17, opacity: 0.6 },
    ],
    thumb: belleEpoqueNight,
    parts: {
      send: svg(40, 40, `<path d="M20 30C12 22 10 13 14 6 20 10 20 16 20 20 20 16 20 10 26 6 30 13 28 22 20 30Z" fill="{3}" stroke="{1}" stroke-width="0.8"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{3}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, `<circle cx="10" cy="11" r="3" fill="{3}"/>`),
      'typing-2': svg(20, 20, `<circle cx="10" cy="11" r="3" fill="{3}"/>`),
      'typing-3': svg(20, 20, `<circle cx="10" cy="11" r="3" fill="{3}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{3}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3" fill="{3}"/>`),
    },
    empty: { art: '', title: 'Belle Époque', subtitle: 'Sous les lampes à gaz' },
  },
};

// ——— 10. Gothique / Château ———

const GOTHIQUE: DecorTheme = {
  id: 'gothique',
  name: 'Gothique',
  icon: '🕯️',
  description: 'Château gothique : anthracite, bordeaux, or vieilli et lueur de bougie ; arcs en ogive et remplages.',
  fonts: { ui: "'Crimson Pro', Georgia, serif", accent: "'UnifrakturMaguntia', 'Old English Text MT', Georgia, serif", google: ['UnifrakturMaguntia', 'Crimson+Pro:wght@400;500;600'] },
  radius: { sm: 3, md: 5, lg: 8, bubble: 8 },
  light: { bg: '#f2efeb', bgSidebar: '#e8e3dd', surface: '#faf8f5', surface2: '#eeeae4', border: '#d6cec4', borderStrong: '#bfb3a5', text: '#1f1a1c', text2: '#423a3d', text3: '#584e52', userBubble: '#efdcdc', assistantBubble: '#f8f5f1', codeBg: '#ece7e1', accent: '#7a1526', accentContrast: '#ffffff', deco: ['#7a1526', '#8a7a55', '#2b2427'] },
  dark: { bg: '#17141a', bgSidebar: '#121015', surface: '#211d25', surface2: '#1c1920', border: '#362f3b', borderStrong: '#4a414f', text: '#ece6e0', text2: '#c9bfb7', text3: '#a39890', userBubble: '#3d1a22', assistantBubble: '#1e1a21', codeBg: '#0f0d11', accent: '#e0a95a', accentContrast: '#17141a', deco: ['#b0364c', '#b39a5e', '#e0a95a'] },
  decor: {
    pattern: svg(120, 120, `<g stroke="{t}" stroke-width="1.3" fill="none">${quatrefoil(30, 30, 14)}${quatrefoil(90, 90, 10)}</g><path d="M90 20v12M84 26h12M30 84v10M25 89h10" stroke="{t}" stroke-width="1.3"/>`),
    patternSize: 120,
    patternOpacity: 0.05,
    cornerTop: svg(200, 170, `<path d="${web(70)}" stroke="{3}" stroke-width="0.9" fill="none" opacity="0.5"/><g stroke="{2}" fill="none"><path d="M12 170V92C12 52 42 22 92 10" stroke-width="2.2"/><path d="M22 170V96C22 62 48 36 92 22" stroke-width="1"/><path d="M92 10C142 22 172 52 172 92V112" stroke-width="2.2"/><g stroke-width="1.2">${quatrefoil(92, 72, 22)}</g><circle cx="92" cy="72" r="26" stroke-width="1.6"/><path d="M92 98V170M60 120H124" stroke-width="1"/></g>`),
    cornerBottom: svg(190, 150, `<path d="M10 150H120M24 150V140H106V150" stroke="{2}" stroke-width="2" fill="{2}" fill-opacity="0.25"/>${candle(44, 140, 58, '#efe6d2', '{3}')}${candle(78, 140, 40, '#e4d9c2', '{3}')}<path d="M106 150V110Q120 96 134 110V150" stroke="{2}" stroke-width="1.6" fill="none"/>`),
    header: svg(40, 12, `<path d="M0 12V7Q5 0 10 7V12M10 12V7Q15 0 20 7V12M20 12V7Q25 0 30 7V12M30 12V7Q35 0 40 7V12" stroke="{2}" stroke-width="1.1" fill="none"/>`),
    headerHeight: 10,
    bullet: svg(32, 32, `<path d="M6 30V14Q6 5 16 2Q26 5 26 14V30Z" fill="{1}"/><g stroke="{3}" stroke-width="1.2" fill="none">${quatrefoil(16, 15, 9)}</g>`),
    animation: { name: 'flicker', on: 'bottom' },
  },
  // Musique d'ambiance (orgue de cathédrale) : public/themes/gothique/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : la cathédrale illustrée (sceneArt) les remplace ; repli sinon.
    scene: { light: [], dark: [] },
    // Fond illustré : cathédrale à la chandelle la nuit / vitraux au soleil le jour (GPT-Image-2.6).
    sceneArt: { dark: gothiqueNight, light: gothiqueDay },
    particles: [
      // Fines poussières chaudes qui flottent dans la lumière des cierges.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="3.5" fill="{2}" opacity="0.16"/><circle cx="12" cy="12" r="1.3" fill="{2}"/>`), count: 10, size: 10, anim: 'g-drift', dur: 18, opacity: 0.5 },
    ],
    thumb: gothiqueNight,
    parts: {
      send: svg(40, 40, `<path d="M20 32C12 30 11 20 16 13 19 8 20 4 20 0 21 6 26 10 28 17 30 25 26 32 20 32Z" fill="{2}"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{2}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, `<circle cx="10" cy="11" r="3" fill="{2}"/>`),
      'typing-2': svg(20, 20, `<circle cx="10" cy="11" r="3" fill="{2}"/>`),
      'typing-3': svg(20, 20, `<circle cx="10" cy="11" r="3" fill="{2}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{2}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3" fill="{2}"/>`),
    },
    empty: { art: '', title: 'Gothique', subtitle: 'À la lueur des cierges' },
  },
};

// ——— 11. Steampunk ———

const STEAMPUNK: DecorTheme = {
  id: 'steampunk',
  name: 'Steampunk',
  icon: '⚙️',
  description: 'Laiton, cuivre et noyer sur papier vieilli, vert-de-gris, engrenages, rivets et manomètre.',
  fonts: { ui: "'Barlow', system-ui, sans-serif", accent: "'Rye', Georgia, serif", code: "'Special Elite', 'Courier New', monospace", google: ['Rye', 'Special+Elite', 'Barlow:wght@400;500;600'] },
  radius: { sm: 3, md: 6, lg: 10, bubble: 8 },
  light: { bg: '#f1e6cf', bgSidebar: '#e8dabb', surface: '#f8efdb', surface2: '#ede0c3', border: '#d3bf95', borderStrong: '#bb9f68', text: '#2b1e12', text2: '#4a3522', text3: '#5c4733', userBubble: '#e6d4ac', assistantBubble: '#f7eed9', codeBg: '#ebdfc5', accent: '#8a4a1c', accentContrast: '#ffffff', deco: ['#a8702f', '#3f7f72', '#5a3b22'] },
  dark: { bg: '#1c1510', bgSidebar: '#17110c', surface: '#271d15', surface2: '#221912', border: '#3d2e20', borderStrong: '#52402c', text: '#f0e2c8', text2: '#d4bf9c', text3: '#ad977a', userBubble: '#3e2a1a', assistantBubble: '#231a12', codeBg: '#120d09', accent: '#d9a05b', accentContrast: '#1c1510', deco: ['#d9a05b', '#5fae9c', '#c47a45'] },
  decor: {
    pattern: svg(160, 160, `<g stroke="{t}" stroke-width="1.5" fill="none"><path d="${gear(36, 36, 16, 10)}"/><circle cx="36" cy="36" r="5"/><path d="${gear(118, 112, 12, 8)}"/><path d="M0 92H54Q66 92 66 104V160M100 0V30Q100 44 114 44H160"/></g><g fill="{t}"><circle cx="20" cy="92" r="2.4"/><circle cx="66" cy="130" r="2.4"/><circle cx="130" cy="44" r="2.4"/></g>`),
    patternSize: 160,
    patternOpacity: 0.05,
    cornerTop: svg(200, 170, `<g class="anim"><path d="${gear(70, 66, 44, 16)}" fill="{1}" stroke="{3}" stroke-width="1.5"/><circle cx="70" cy="66" r="26" fill="none" stroke="{3}" stroke-width="2"/><path d="M70 40V92M44 66H96M52 48L88 84M88 48L52 84" stroke="{3}" stroke-width="2.4"/><circle cx="70" cy="66" r="7" fill="{3}"/></g><path d="${gear(140, 116, 24, 10)}" fill="{2}" stroke="{3}" stroke-width="1.2"/><circle cx="140" cy="116" r="6" fill="{3}"/><path d="M0 150H40Q52 150 52 162V170" stroke="{3}" stroke-width="7" fill="none"/><path d="M0 150H40Q52 150 52 162V170" stroke="{1}" stroke-width="3" fill="none"/>${rivet(18, 150)}`),
    cornerBottom: svg(190, 150, `<path d="M0 118H40M120 118H190" stroke="{3}" stroke-width="8"/><path d="M0 118H40M120 118H190" stroke="{1}" stroke-width="3.5"/>${gauge(80, 104, 40)}${rivet(52, 72)}${rivet(108, 72)}${rivet(22, 118)}${rivet(160, 118)}`),
    header: svg(40, 10, `<path d="M0 5H40" stroke="{1}" stroke-width="3"/>${rivet(10, 5, 2.4)}${rivet(30, 5, 2.4)}`),
    headerHeight: 9,
    bullet: svg(32, 32, `<path d="${gear(16, 16, 14, 10)}" fill="{1}" stroke="{3}" stroke-width="1"/><circle cx="16" cy="16" r="4.5" fill="{s}" stroke="{3}" stroke-width="1"/>`),
    animation: { name: 'spin', on: 'top' },
    rivets: true,
  },
  // Musique d'ambiance (vapeur et rouages) : public/themes/steampunk/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Couches `scene` vides : le cadre mécanique illustré (sceneArt) les remplace ; repli sinon.
    scene: { light: [], dark: [] },
    sceneArt: { dark: steampunkNight, light: steampunkDay },
    particles: [
      // Poussière de laiton / escarbilles chaudes qui flottent.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="3" fill="{1}" opacity="0.14"/><circle cx="12" cy="12" r="1.2" fill="{1}"/>`), count: 12, size: 11, anim: 'g-drift', dur: 16, opacity: 0.55 },
    ],
    thumb: steampunkNight,
    parts: {
      send: svg(40, 40, `<path d="${gear(20, 20, 15, 10)}" fill="{1}"/><circle cx="20" cy="20" r="5" fill="{s}" stroke="{3}" stroke-width="1.4"/><path d="M20 9V31M9 20H31" stroke="{3}" stroke-width="1.6"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{1}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{1}"/>`),
      'typing-2': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{1}"/>`),
      'typing-3': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{1}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{1}"/>`, 'preserveAspectRatio="none"'),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3" fill="{1}"/>`),
    },
    empty: { art: '', title: 'Steampunk', subtitle: 'Sous pression' },
  },
};

/** Tous les thèmes, dans l'ordre du sélecteur (« Classique » en premier : c'est le défaut). */
export const THEMES: DecorTheme[] = [CLASSIC, HALLOWEEN, NOEL, KAWAII, ROSE_GLAM, TECH, FUTUR, VINCI, LOVE, BELLE_EPOQUE, GOTHIQUE, STEAMPUNK, ...GRAND_THEMES, ...FANTASY_THEMES];

export const themeById = (id: string | undefined): DecorTheme => THEMES.find((t) => t.id === id) || CLASSIC;

/** Mode « auto » : jour de 7h à 20h (heure locale de l'appareil), nuit en dehors. */
export function isDaytimeNow(): boolean {
  const h = new Date().getHours();
  return h >= 7 && h < 20;
}

/** Résout le réglage « Mode » (clair/sombre/système/auto) en 'light' | 'dark' effectif. */
export function resolveThemeMode(theme: 'light' | 'dark' | 'system' | 'auto', prefersDark: boolean): 'light' | 'dark' {
  if (theme === 'system') return prefersDark ? 'dark' : 'light';
  if (theme === 'auto') return isDaytimeNow() ? 'light' : 'dark';
  return theme;
}

// ——— Application ———

/** Remplace les jetons de couleur d'un dessin par les couleurs du mode courant. */
export function paint(svgText: string, p: ThemePalette): string {
  return svgText
    .replace(/\{1\}/g, p.deco[0])
    .replace(/\{2\}/g, p.deco[1])
    .replace(/\{3\}/g, p.deco[2])
    .replace(/\{t2\}/g, p.text2)
    .replace(/\{t\}/g, p.text)
    .replace(/\{bg\}/g, p.bg)
    .replace(/\{s\}/g, p.surface);
}

/** Rend uniques les identifiants internes d'un dessin (dégradés) quand il est affiché plusieurs fois dans la page. */
export function uniqueIds(svgText: string, suffix: string): string {
  return svgText.replace(/id="([\w-]+)"/g, `id="$1-${suffix}"`).replace(/url\(#([\w-]+)\)/g, `url(#$1-${suffix})`);
}

/** Dessin SVG → valeur CSS url(data:…). */
export const svgUrl = (svgText: string) => `url("data:image/svg+xml,${encodeURIComponent(svgText)}")`;

/** Couleur hexadécimale avec une opacité (pour les survols). */
function alpha(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Variables CSS posées par un thème (retirées quand on revient au thème Classique). */
const THEME_VARS = [
  '--bg', '--bg-sidebar', '--surface', '--surface-2', '--hover', '--active', '--border', '--border-strong', '--text', '--text-2', '--text-3',
  '--user-bubble', '--assistant-bubble', '--code-bg', '--accent-contrast', '--radius-sm', '--radius', '--radius-lg', '--bubble-radius',
  '--decor-pattern', '--decor-pattern-size', '--decor-pattern-opacity', '--decor-header', '--decor-header-h', '--decor-bullet', '--decor-gradient', '--decor-corner-opacity',
  '--decor-frame-tl', '--decor-frame-tr', '--decor-frame-bl', '--decor-frame-br', '--decor-rivet',
];
const THEME_ATTRS = ['themed', 'decorOn', 'decorShape', 'decorBorder', 'decorGlow', 'decorFrame', 'decorRivets', 'grand', 'grandMode'] as const;
/** Variables --g-* posées par le dernier thème de la grande collection (retirées au changement). */
let grandVars: string[] = [];
function clearGrandVars(st: CSSStyleDeclaration) {
  for (const v of grandVars) st.removeProperty(v);
  grandVars = [];
}

/** Charge les polices Google du thème (une seule balise <link>, remplacée au changement de thème). */
function loadFonts(th: DecorTheme) {
  const id = 'dacs-theme-fonts';
  const old = document.getElementById(id) as HTMLLinkElement | null;
  if (!th.fonts?.google?.length) {
    old?.remove();
    return;
  }
  const href = `https://fonts.googleapis.com/css2?${th.fonts.google.map((f) => `family=${f}`).join('&')}&display=swap`;
  if (old?.href === href) return;
  const link = old || document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = href;
  if (!old) document.head.appendChild(link);
}

export interface ApplyOptions {
  themeId: string;
  mode: 'light' | 'dark';
  decorations: boolean;
  /** Réglages du thème Classique (accent et police choisis par l'utilisateur). */
  accent: string;
  uiFont: string;
}

/** Applique le thème sur <html> : variables CSS, attributs data-* et polices. */
export function applyTheme(root: HTMLElement, o: ApplyOptions) {
  const th = themeById(o.themeId);
  const st = root.style;
  clearGrandVars(st);
  if (th.id === 'classic') {
    for (const v of THEME_VARS) st.removeProperty(v);
    for (const a of THEME_ATTRS) delete root.dataset[a];
    st.setProperty('--accent', o.accent);
    st.setProperty('--font-ui', o.uiFont);
    st.setProperty('--font-accent', o.uiFont);
    loadFonts(th);
    return;
  }
  const p = th[o.mode];
  const set: Record<string, string> = {
    '--bg': p.bg,
    '--bg-sidebar': p.bgSidebar,
    '--surface': p.surface,
    '--surface-2': p.surface2,
    '--hover': alpha(p.text, 0.06),
    '--active': alpha(p.text, 0.11),
    '--border': p.border,
    '--border-strong': p.borderStrong,
    '--text': p.text,
    '--text-2': p.text2,
    '--text-3': p.text3,
    '--user-bubble': p.userBubble,
    '--assistant-bubble': p.assistantBubble,
    '--code-bg': p.codeBg,
    '--accent': p.accent,
    '--accent-contrast': p.accentContrast,
    '--font-ui': th.fonts?.ui || o.uiFont,
    '--font-accent': th.fonts?.accent || th.fonts?.ui || o.uiFont,
    '--radius-sm': th.radius.sm + 'px',
    '--radius': th.radius.md + 'px',
    '--radius-lg': th.radius.lg + 'px',
    '--bubble-radius': th.radius.bubble + 'px',
  };
  const d = th.decor;
  if (d) {
    set['--decor-pattern'] = svgUrl(paint(d.pattern, p));
    set['--decor-pattern-size'] = d.patternMode === 'bottom' ? '100% 100%' : `${d.patternSize}px ${d.patternSize}px`;
    // Le motif de fond ne dépasse jamais 5 % d'opacité
    set['--decor-pattern-opacity'] = String(Math.min(0.05, d.patternOpacity ?? 0.05));
    set['--decor-header'] = svgUrl(paint(d.header, p));
    set['--decor-header-h'] = (d.headerHeight || 10) + 'px';
    set['--decor-bullet'] = svgUrl(paint(d.bullet, p));
    set['--decor-gradient'] = d.gradient || 'none';
    set['--decor-corner-opacity'] = String(d.cornerOpacity ?? (o.mode === 'dark' ? 0.6 : 0.7));
    if (d.frameCorner) {
      // Le même coin, retourné pour les quatre angles
      const body = paint(d.frameCorner, p);
      const flips: Record<string, string> = { tl: '', tr: 'translate(24 0) scale(-1 1)', bl: 'translate(0 24) scale(1 -1)', br: 'translate(24 24) scale(-1 -1)' };
      for (const [k, tr] of Object.entries(flips)) set[`--decor-frame-${k}`] = svgUrl(svg(24, 24, `<g transform="${tr}">${body}</g>`));
    }
    if (d.rivets) set['--decor-rivet'] = p.deco[0];
  }
  for (const [k, v] of Object.entries(set)) st.setProperty(k, v);
  root.dataset.themed = th.id;
  if (o.decorations && d) root.dataset.decorOn = '';
  else delete root.dataset.decorOn;
  if (th.shape && th.shape !== 'round') root.dataset.decorShape = th.shape;
  else delete root.dataset.decorShape;
  if (th.border === 'double') root.dataset.decorBorder = 'double';
  else delete root.dataset.decorBorder;
  if (o.decorations && d?.frameCorner) root.dataset.decorFrame = '';
  else delete root.dataset.decorFrame;
  if (o.decorations && d?.rivets) root.dataset.decorRivets = '';
  else delete root.dataset.decorRivets;
  // Police des blocs de code propre au thème (Steampunk : machine à écrire)
  if (th.fonts?.code) st.setProperty('--font-code', th.fonts.code);
  if (th.glow) root.dataset.decorGlow = '';
  else delete root.dataset.decorGlow;
  // Grande collection : dessins des composants et couleurs supplémentaires en variables CSS
  if (th.grand) {
    const g = th.grand;
    const vars: Record<string, string> = { '--g-1': p.deco[0], '--g-2': p.deco[1], '--g-3': p.deco[2] };
    for (const [k, v] of Object.entries(g.parts)) vars[`--g-${k}`] = svgUrl(paint(v, p));
    for (const [k, v] of Object.entries(g.colors?.[o.mode] || {})) vars[`--g-c-${k}`] = v;
    for (const [k, v] of Object.entries(vars)) st.setProperty(k, v);
    grandVars = Object.keys(vars);
    root.dataset.grand = th.id;
    root.dataset.grandMode = o.mode;
  } else {
    delete root.dataset.grand;
    delete root.dataset.grandMode;
  }
  loadFonts(th);
}

// ——— Contraste (WCAG) : utilisé par les vérifications ———

function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Rapport de contraste entre deux couleurs (1 à 21). */
export function contrast(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
