/**
 * « Grande collection » de thèmes décoratifs : Roi-Soleil, Terres Anciennes, Voyages Extraordinaires,
 * Académie des Arcanes. Mêmes clés que les autres thèmes (lib/themes.ts) plus une extension `grand` :
 * scène de fond en plusieurs couches (par mode), dessins posés sur les composants (variables CSS
 * --g-<nom>), vignette du sélecteur et écran vide illustré.
 *
 * Tout est dessiné ici en SVG (aucun fichier, aucune image bitmap). Jetons de couleur comme dans
 * lib/themes.ts : {1} {2} {3} décor, {t} texte, {t2} texte secondaire, {bg} fond, {s} surface.
 * Classes d'animation (styles/grand.css) : g-rot, g-tw, g-drift, g-breathe, g-bub, g-balloon,
 * g-beam, g-flame, g-shoot, g-vapor, g-jelly, g-route. Univers originaux : aucun élément d'œuvre protégée.
 */
import type { DecorTheme } from './themes';
// Illustrations plein cadre du Roi-Soleil (SVG GPT-Image-2.6) : galerie des Glaces le soir, parterres le matin.
import roiSoleilNight from '../themes-art/roi-soleil-night.svg?raw';
import roiSoleilDay from '../themes-art/roi-soleil-day.svg?raw';

import terresNight from '../themes-art/terres-anciennes-night.svg?raw';
import terresDay from '../themes-art/terres-anciennes-day.svg?raw';

import voyagesNight from '../themes-art/voyages-extraordinaires-night.svg?raw';
import voyagesDay from '../themes-art/voyages-extraordinaires-day.svg?raw';

import arcanesNight from '../themes-art/academie-arcanes-night.svg?raw';
import arcanesDay from '../themes-art/academie-arcanes-day.svg?raw';

import odysseeNight from '../themes-art/odyssee-night.svg?raw';
import odysseeDay from '../themes-art/odyssee-day.svg?raw';

const r1 = (n: number) => Math.round(n * 10) / 10;
const svg = (w: number, h: number, body: string, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${extra}>${body}</svg>`;
const pt = (cx: number, cy: number, r: number, a: number) => `${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`;
const SLICE_B = 'preserveAspectRatio="xMidYMax slice"';
const SLICE_T = 'preserveAspectRatio="xMidYMin slice"';
const SLICE = 'preserveAspectRatio="xMidYMid slice"';
const NONE = 'preserveAspectRatio="none"';
/** Délai d'animation pseudo-aléatoire mais stable. */
const delay = (i: number, span: number) => `animation-delay:-${r1((((i * 7.31) % span) + span) % span)}s`;
/** Bruit stable (pour des silhouettes irrégulières sans hasard). */
const noise = (i: number) => Math.sin(i * 12.9898) * 0.5 + Math.sin(i * 4.1414) * 0.3 + Math.sin(i * 1.7) * 0.2;

/** Spirale (volute) : r0 rayon de départ, turns tours, dir 1 / -1. */
function spiral(cx: number, cy: number, r0: number, turns: number, dir = 1, start = 0) {
  const n = Math.round(turns * 22);
  let d = '';
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = start + dir * t * turns * 2 * Math.PI;
    d += `${i ? 'L' : 'M'}${pt(cx, cy, r0 * (1 - 0.82 * t), a)}`;
  }
  return d;
}

/** Étoile à n branches. */
function star(x: number, y: number, r: number, n = 5, inner = 0.45, attrs = '') {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) pts.push(pt(x, y, i % 2 ? r * inner : r, -Math.PI / 2 + (i * Math.PI) / n).replace(' ', ','));
  return `<polygon ${attrs} points="${pts.join(' ')}"/>`;
}

/** Étincelle à 4 branches. */
const sparkle = (x: number, y: number, r: number, attrs = '') => `<path ${attrs} d="M${x} ${r1(y - r)}Q${x} ${y} ${r1(x + r)} ${y}Q${x} ${y} ${x} ${r1(y + r)}Q${x} ${y} ${r1(x - r)} ${y}Q${x} ${y} ${x} ${r1(y - r)}Z"/>`;

/** Cercle irrégulier (cire, sceau). */
function blob(cx: number, cy: number, r: number, n = 16, amp = 0.08) {
  const pts: string[] = [];
  for (let i = 0; i < n; i++) pts.push(pt(cx, cy, r * (1 + amp * noise(i + cx)), (i * 2 * Math.PI) / n));
  return `M${pts.join('L')}Z`;
}

/** Miroir horizontal d'un dessin autour de x = w/2. */
const mirror = (body: string, w: number) => `<g>${body}</g><g transform="translate(${w} 0) scale(-1 1)">${body}</g>`;

// ═══════════════════════════════════ 1. ROI-SOLEIL ═══════════════════════════════════

/** Fleur de lys (motif héraldique historique), dans un carré 20×20. */
const LYS = 'M10 1C13 4 13 8 10 12C7 8 7 4 10 1ZM9 12C6 12 3 10 3 7C3 5 5 4 6 6C5 6 4.5 7.5 6 9C7 10 8.5 10.5 9 12ZM11 12C14 12 17 10 17 7C17 5 15 4 14 6C15 6 15.5 7.5 14 9C13 10 11.5 10.5 11 12ZM6 12H14V13.6H6ZM8.2 13.6L10 18.4L11.8 13.6Z';
const lys = (fill: string, x = 0, y = 0, s = 1) => `<path fill="${fill}" transform="translate(${x} ${y}) scale(${s})" d="${LYS}"/>`;

/** Visage solaire stylisé (original), centré sur (cx, cy), rayon du disque r. */
function sunFace(cx: number, cy: number, r: number, ink: string) {
  const k = r / 52;
  const X = (v: number) => r1(cx + v * k);
  const Y = (v: number) => r1(cy + v * k);
  return `<g stroke="${ink}" stroke-width="${r1(1.6 * k)}" fill="none" stroke-linecap="round"><path d="M${X(-30)} ${Y(-18)}Q${X(-18)} ${Y(-26)} ${X(-6)} ${Y(-19)}M${X(30)} ${Y(-18)}Q${X(18)} ${Y(-26)} ${X(6)} ${Y(-19)}"/><path d="M${X(-28)} ${Y(-10)}Q${X(-18)} ${Y(-17)} ${X(-8)} ${Y(-10)}Q${X(-18)} ${Y(-5)} ${X(-28)} ${Y(-10)}ZM${X(28)} ${Y(-10)}Q${X(18)} ${Y(-17)} ${X(8)} ${Y(-10)}Q${X(18)} ${Y(-5)} ${X(28)} ${Y(-10)}Z"/><path d="M${X(0)} ${Y(-12)}Q${X(-3)} ${Y(6)} ${X(2)} ${Y(10)}Q${X(-2)} ${Y(12)} ${X(-5)} ${Y(10)}"/><path d="M${X(-14)} ${Y(20)}Q${X(0)} ${Y(28)} ${X(14)} ${Y(20)}M${X(-10)} ${Y(23)}Q${X(0)} ${Y(30)} ${X(10)} ${Y(23)}"/><path d="${spiral(cx - 30 * k, cy + 8 * k, 6 * k, 1, 1)}M${spiral(cx + 30 * k, cy + 8 * k, 6 * k, 1, -1, Math.PI).slice(1)}"/></g><g fill="${ink}"><circle cx="${X(-18)}" cy="${Y(-10)}" r="${r1(2.4 * k)}"/><circle cx="${X(18)}" cy="${Y(-10)}" r="${r1(2.4 * k)}"/></g>`;
}

/** Rayons alternés droits et flammés. */
function sunRays(cx: number, cy: number, rIn: number, rLong: number, rShort: number, n: number, fill: string) {
  let straight = '';
  let flamed = '';
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    if (i % 2 === 0) {
      const len = i % 4 === 0 ? rLong : rLong * 0.86;
      straight += `M${pt(cx, cy, rIn, a - 0.045)}L${pt(cx, cy, len, a)}L${pt(cx, cy, rIn, a + 0.045)}Z`;
    } else {
      // Rayon flammé : ligne ondulée
      let d = `M${pt(cx, cy, rIn, a)}`;
      const steps = 5;
      for (let k = 1; k <= steps; k++) {
        const rr = rIn + ((rShort - rIn) * k) / steps;
        const off = (k % 2 ? 1 : -1) * 0.07 * (1 - k / (steps + 1));
        d += `Q${pt(cx, cy, rr - (rShort - rIn) / steps / 2, a + off)} ${pt(cx, cy, rr, a)}`;
      }
      flamed += d;
    }
  }
  return `<path d="${straight}" fill="${fill}"/><path d="${flamed}" stroke="${fill}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
}

const RS_SUN = svg(
  400,
  300,
  `<defs><radialGradient id="gs-rs-gold" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="{3}"/><stop offset="1" stop-color="{1}"/></radialGradient></defs><g class="g-rot">${sunRays(200, 150, 60, 146, 122, 32, 'url(#gs-rs-gold)')}</g><circle cx="200" cy="150" r="54" fill="url(#gs-rs-gold)" stroke="{1}" stroke-width="2"/><circle cx="200" cy="150" r="47" fill="none" stroke="{2}" stroke-width="0.8" opacity="0.6"/>${sunFace(200, 150, 50, '{2}')}`,
);

/** Lustre à pampilles (traits fins dorés), suspendu au bord supérieur. */
function chandelier() {
  const cx = 100;
  let links = '';
  for (let y = 4; y < 34; y += 6) links += `<ellipse cx="${cx}" cy="${y}" rx="1.6" ry="3"/>`;
  let arms = '';
  let crystals = '';
  let k = 0;
  const cups: [number, number][] = [];
  for (const [dx, y0, y1] of [
    [30, 104, 118],
    [62, 104, 118],
    [90, 104, 116],
    [24, 80, 92],
    [48, 80, 92],
  ]) {
    for (const s of [-1, 1]) {
      const x = cx + s * dx;
      arms += `M${cx} ${y0}C${r1(cx + s * dx * 0.25)} ${y1 + 16} ${r1(cx + s * dx * 0.85)} ${y1 + 16} ${x} ${y1}`;
      cups.push([x, y1]);
    }
  }
  let candles = '';
  for (const [x, y] of cups) {
    candles += `<ellipse cx="${x}" cy="${y}" rx="5" ry="1.8"/><rect x="${x - 1.8}" y="${y - 15}" width="3.6" height="14" fill="{3}" stroke="none"/><path d="M${x} ${y - 23}Q${x + 2.6} ${y - 18} ${x} ${y - 15.5}Q${x - 2.6} ${y - 18} ${x} ${y - 23}Z" fill="{1}" stroke="none"/>`;
    // Pampilles qui pendent sous chaque coupelle
    for (let j = 1; j <= 4; j++) {
      const yy = y + 4 + j * 7;
      const big = j === 4 ? 1.5 : 1;
      crystals += `<path class="g-tw" style="${delay(k++, 7)}" d="M${x} ${r1(yy - 3 * big)}L${r1(x + 2 * big)} ${yy}L${x} ${r1(yy + 4 * big)}L${r1(x - 2 * big)} ${yy}Z" fill="{3}"/>`;
    }
  }
  // Guirlandes de cristaux entre les coupelles du bas
  const low = cups.filter((c) => c[1] >= 116).sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < low.length - 1; i++) {
    const [xa, ya] = low[i];
    const [xb] = low[i + 1];
    for (let j = 1; j <= 3; j++) {
      const t = j / 4;
      const x = r1(xa + (xb - xa) * t);
      const y = r1(ya + 3 + Math.sin(t * Math.PI) * 12);
      crystals += `<circle class="g-tw" style="${delay(k++, 7)}" cx="${x}" cy="${y}" r="1.4" fill="{3}"/>`;
    }
  }
  return svg(
    200,
    210,
    `<g stroke="{1}" stroke-width="1.1" fill="none">${links}<path d="M${cx} 34V40M88 40H112L106 50H94Z"/><ellipse cx="${cx}" cy="58" rx="6" ry="4"/><ellipse cx="${cx}" cy="70" rx="4" ry="5"/><ellipse cx="${cx}" cy="84" rx="7" ry="4"/><path d="M92 96Q${cx} 116 108 96Z"/><path d="${arms}"/>${candles}</g>${crystals}`,
  );
}

/** Pilastre cannelé à chapiteau (côtés). */
const RS_PILASTER = svg(
  80,
  1200,
  `<g stroke="{1}" stroke-width="1.4" fill="none"><path d="M6 22H74V30H6Z"/><path d="${spiral(18, 42, 10, 1.3, -1, -Math.PI / 2)}"/><path d="${spiral(62, 42, 10, 1.3, 1, -Math.PI / 2)}"/><path d="M14 52Q40 62 66 52"/><path d="M40 54Q32 72 40 90Q48 72 40 54ZM26 60Q22 76 28 90M54 60Q58 76 52 90"/><path d="M14 94H66M14 99H66"/><path d="M16 104V1200M64 104V1200"/><path d="M24 116Q24 108 28 108Q32 108 32 116V1200M24 116V1200M36 116Q36 108 40 108Q44 108 44 116V1200M36 116V1200M48 116Q48 108 52 108Q56 108 56 116V1200M48 116V1200"/></g>`,
  SLICE_T,
);

/** Parterres de broderie symétriques (bas). */
function parterres(color: string) {
  let half = '';
  half += `<rect x="40" y="70" width="320" height="240" rx="26"/><rect x="420" y="70" width="340" height="240" rx="26"/><rect x="56" y="86" width="288" height="240" rx="18" stroke-width="0.8"/>`;
  for (const cx of [120, 280, 500, 660]) {
    half += `<path d="${spiral(cx - 30, 170, 24, 1.4, 1, Math.PI)}"/><path d="${spiral(cx + 30, 170, 24, 1.4, -1, 0)}"/><path d="M${cx - 54} 170C${cx - 54} 124 ${cx + 54} 124 ${cx + 54} 170"/><path d="M${cx} 130Q${cx - 8} 112 ${cx} 98Q${cx + 8} 112 ${cx} 130Z"/><path d="M${cx - 20} 210Q${cx} 196 ${cx + 20} 210"/>`;
  }
  half += `<path d="M760 120C730 150 730 200 760 230"/>`;
  return svg(1600, 240, `<g stroke="${color}" stroke-width="1.6" fill="none">${mirror(half, 1600)}<path d="${spiral(770, 160, 30, 1.5, -1)}"/><path d="${spiral(830, 160, 30, 1.5, 1, Math.PI)}"/><path d="M800 92Q788 120 800 150Q812 120 800 92Z"/></g>`, SLICE_B);
}

const RS_FRIEZE_HALF = `<path d="M80 8C72 8 70 2 62 2C54 2 52 10 44 10C38 10 36 6 32 6" /><path d="${spiral(62, 6, 4, 1, -1)}"/><path d="M44 10Q40 14 36 12M62 2Q58 -1 54 1"/><path d="M0 8H30" stroke-width="0.6"/>`;
const RS_FRIEZE = svg(160, 16, `<g stroke="{1}" stroke-width="1" fill="none">${mirror(RS_FRIEZE_HALF, 160)}</g><circle cx="80" cy="8" r="3" fill="{1}"/>`);

const RS_GATE = svg(
  280,
  190,
  (() => {
    let bars = '';
    for (let x = 72; x <= 208; x += 13.6) {
      const top = r1(78 - 30 * (1 - Math.abs(x - 140) / 70));
      bars += `<path d="M${r1(x)} ${top + 10}V178"/>${lys('{1}', r1(x - 5), top - 2, 0.5)}`;
    }
    const pillar = (x: number) => `<rect x="${x}" y="70" width="28" height="108"/><rect x="${x - 3}" y="62" width="34" height="8"/><path d="M${x + 4} 62Q${x + 2} 46 ${x + 14} 42Q${x + 26} 46 ${x + 24} 62Z"/><path d="M${x + 14} 42V34"/>${lys('{1}', x + 9, 22, 0.5)}<path d="M${x + 6} 84V170M${x + 14} 84V170M${x + 22} 84V170" stroke-width="0.6"/>`;
    return `<g stroke="{1}" stroke-width="1.6" fill="none">${pillar(30)}${pillar(222)}${bars}<path d="M58 100H222M58 156H222M58 170H222"/><path d="M58 70C90 66 110 34 140 30C170 34 190 66 222 70"/><path d="${spiral(98, 54, 10, 1.2, -1)}"/><path d="${spiral(182, 54, 10, 1.2, 1, Math.PI)}"/><path d="M8 178H272"/></g>${sunRays(140, 30, 12, 26, 22, 16, '{1}')}<circle cx="140" cy="30" r="11" fill="{1}"/>`;
  })(),
);

const ROI_SOLEIL: DecorTheme = {
  id: 'roi-soleil',
  name: 'Roi-Soleil',
  icon: '☀️',
  description: 'Versailles au Grand Siècle : or ciselé sur bleu royal, symétrie absolue, galerie des Glaces le soir et parterres à la française le matin.',
  fonts: { ui: "'EB Garamond', Garamond, Georgia, serif", accent: "'Cormorant Garamond', 'EB Garamond', Georgia, serif", google: ['Cormorant+Garamond:wght@500;600;700', 'EB+Garamond:wght@400;500;600'] },
  radius: { sm: 3, md: 5, lg: 8, bubble: 6 },
  light: { bg: '#f6f0e2', bgSidebar: '#efe6d1', surface: '#fbf8f0', surface2: '#f2ebdb', border: '#e2d5b5', borderStrong: '#cdb98a', text: '#2e2416', text2: '#4a3c28', text3: '#5e4e36', userBubble: '#dfe6f4', assistantBubble: '#fcfaf3', codeBg: '#f1eada', accent: '#24407f', accentContrast: '#ffffff', deco: ['#b8922a', '#7e2838', '#24407f'] },
  dark: { bg: '#101b3d', bgSidebar: '#0c1532', surface: '#1a2a55', surface2: '#15234a', border: '#2a3c70', borderStrong: '#3b5190', text: '#f7f1e1', text2: '#e3d9bf', text3: '#c9bea1', userBubble: '#6e1f2e', assistantBubble: '#172650', codeBg: '#0b132d', accent: '#c9a227', accentContrast: '#101b3d', deco: ['#c9a227', '#6e1f2e', '#f5e3b3'] },
  decor: {
    pattern: svg(120, 120, `<g fill="{1}">${lys('{1}', 22, 22, 0.8)}${lys('{1}', 82, 82, 0.8)}</g>`),
    patternSize: 120,
    patternOpacity: 0.03,
    cornerTop: svg(120, 120, `<path d="M4 116V4H116" stroke="{1}" stroke-width="1.4" fill="none"/>${lys('{1}', 14, 14, 1)}`),
    cornerBottom: svg(120, 120, `<path d="M4 0V116H116" stroke="{1}" stroke-width="1.4" fill="none"/>`),
    header: svg(60, 12, `<path d="M0 6C7 6 8 2 15 2C22 2 23 10 30 10C37 10 38 2 45 2C52 2 53 6 60 6" stroke="{1}" stroke-width="1.1" fill="none"/><circle cx="15" cy="2" r="1.1" fill="{1}"/><circle cx="45" cy="2" r="1.1" fill="{1}"/><path d="M30 10q-3 -4 0 -6q3 2 0 6Z" fill="{1}"/>`),
    headerHeight: 10,
    bullet: svg(32, 32, `${sunRays(16, 16, 8, 15, 13, 16, '{1}')}<circle cx="16" cy="16" r="8" fill="{1}"/><circle cx="13.3" cy="14.6" r="0.9" fill="{bg}"/><circle cx="18.7" cy="14.6" r="0.9" fill="{bg}"/><path d="M12.8 18Q16 20.6 19.2 18" stroke="{bg}" stroke-width="0.9" fill="none"/>`),
    frameCorner: `<path d="M1.5 23V1.5H23" stroke="{1}" stroke-width="1.1" fill="none"/><path d="M4.2 23V4.2H23" stroke="{1}" stroke-width="0.6" fill="none"/><path d="M5 5C10 6.5 13.5 10 13 13C10 13.5 6.5 10 5 5Z" fill="{1}"/><path d="M9 4.6Q13 3.6 15.5 5.6M4.6 9Q3.6 13 5.6 15.5" stroke="{1}" stroke-width="0.7" fill="none"/>`,
  },
  // Musique d'ambiance (baroque) : public/themes/roi-soleil/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    scene: {
      dark: [
        { slot: 'top', svg: RS_SUN, opacity: 0.1 },
        { slot: 'topl', svg: chandelier(), opacity: 0.12, mirror: true, dense: true },
        { slot: 'side', svg: RS_PILASTER, opacity: 0.05, mirror: true, dense: true },
        { slot: 'bottom', svg: parterres('{1}'), opacity: 0.06 },
      ],
      light: [
        { slot: 'top', svg: RS_SUN, opacity: 0.1 },
        { slot: 'topl', svg: chandelier(), opacity: 0.1, mirror: true, dense: true },
        { slot: 'side', svg: RS_PILASTER, opacity: 0.05, mirror: true, dense: true },
        { slot: 'bottom', svg: parterres('#7f9b8d'), opacity: 0.06 },
      ],
    },
    // Fond illustré plein cadre : galerie des Glaces le soir / parterres le matin (remplace les couches `scene`, gardées en repli).
    sceneArt: { dark: roiSoleilNight, light: roiSoleilDay },
    particles: [
      // Fines poussières d'or qui dérivent dans la lumière.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="4.5" fill="{1}" opacity="0.14"/><circle cx="12" cy="12" r="1.5" fill="{1}"/>`), count: 14, size: 12, anim: 'g-drift', dur: 17, opacity: 0.6 },
    ],
    thumb: svg(
      160,
      92,
      `<rect width="160" height="92" fill="#101b3d"/><g opacity="0.95">${sunRays(80, 50, 14, 34, 28, 24, '#c9a227')}<circle cx="80" cy="50" r="13" fill="#e8c96a"/>${sunFace(80, 50, 12, '#6e1f2e')}</g><rect x="4" y="4" width="152" height="84" fill="none" stroke="#c9a227" stroke-width="1.2"/><rect x="7" y="7" width="146" height="78" fill="none" stroke="#c9a227" stroke-width="0.5"/>${[
        [7, 7, 0],
        [153, 7, 90],
        [153, 85, 180],
        [7, 85, 270],
      ]
        .map(([x, y, a]) => `<path transform="translate(${x} ${y}) rotate(${a})" d="M1 1C7 2.5 10.5 6 10 10C6 10.5 2.5 7 1 1Z" fill="#c9a227"/>`)
        .join('')}`,
    ),
    parts: {
      send: svg(40, 40, `${sunRays(20, 20, 11, 19, 17, 16, '{1}')}<circle cx="20" cy="20" r="11" fill="{1}"/><circle cx="16.4" cy="18.2" r="1.2" fill="{bg}"/><circle cx="23.6" cy="18.2" r="1.2" fill="{bg}"/><path d="M15.6 22.6Q20 26 24.4 22.6" stroke="{bg}" stroke-width="1.2" fill="none" stroke-linecap="round"/>`),
      'send-hover': svg(56, 56, sunRays(28, 28, 16, 27, 24, 24, '{1}')),
      'typing-1': svg(20, 20, lys('{1}')),
      'typing-2': svg(20, 20, lys('{1}')),
      'typing-3': svg(20, 20, lys('{1}')),
      'scroll-thumb': svg(10, 100, `<rect x="1" y="0" width="8" height="100" rx="1" fill="{1}"/><path d="M3.5 2V98M5 2V98M6.5 2V98" stroke="{bg}" stroke-opacity="0.45" stroke-width="0.6"/>`, NONE),
      'scroll-cap': svg(10, 10, `<path d="M0 2H10V4.4H0Z" fill="{1}"/><path d="M1 9.5Q0.6 5 3.4 5M9 9.5Q9.4 5 6.6 5" stroke="{1}" stroke-width="1.1" fill="none"/>`),
      frieze: RS_FRIEZE,
      sidebar: svg(
        200,
        800,
        `<g stroke="{1}" stroke-opacity="0.26" fill="none" stroke-width="1"><path vector-effect="non-scaling-stroke" d="M22 12H178L188 22V368L178 378H22L12 368V22Z"/><path vector-effect="non-scaling-stroke" d="M28 20H172L180 28V362L172 370H28L20 362V28Z"/><path vector-effect="non-scaling-stroke" d="M22 412H178L188 422V778L178 788H22L12 778V422Z"/><path vector-effect="non-scaling-stroke" d="M28 420H172L180 428V772L172 780H28L20 772V428Z"/></g>`,
        NONE,
      ),
    },
    colors: { light: { hover: '#9a7a22', marble: '#d8d3c8', fill: '#b8922a' }, dark: { hover: '#e8c96a', marble: '#d8d3c8', fill: '#c9a227' } },
    empty: { art: RS_GATE, title: 'Bienvenue à la Cour', subtitle: 'Nec pluribus impar' },
  },
};

// ═══════════════════════════════════ 2. TERRES ANCIENNES ═══════════════════════════════════

/** Runes du Futhark ancien (alphabet historique) dessinées en traits, cellule 10×16. Purement ornementales. */
const RUNES: Record<string, string> = {
  fehu: 'M2 0V16M2 4L8 0M2 8L8 4',
  uruz: 'M2 16V0L8 5V16',
  thurisaz: 'M2 0V16M2 4L7 8L2 12',
  ansuz: 'M2 0V16M2 2L8 6M2 7L8 11',
  raido: 'M2 16V0L7 3L2 7L8 16',
  kaunan: 'M8 0L2 8L8 16',
  gebo: 'M1 1L9 15M9 1L1 15',
  hagalaz: 'M2 0V16M8 0V16M2 5L8 11',
  naudiz: 'M5 0V16M2 6L8 10',
  isa: 'M5 0V16',
  jera: 'M4 2L1 6L4 10M6 6L9 10L6 14',
  eihwaz: 'M5 0V16M5 0L8 3M5 16L2 13',
  algiz: 'M5 16V0M5 7L1 2M5 7L9 2',
  sowilo: 'M7 0L2 6L8 10L3 16',
  tiwaz: 'M5 16V0M1 5L5 0L9 5',
  berkano: 'M2 0V16L8 12L2 8L8 4L2 0',
  ehwaz: 'M1 16V0L5 5L9 0V16',
  laguz: 'M2 16V0L8 5',
  ingwaz: 'M5 1L9 8L5 15L1 8Z',
  othala: 'M5 0L9 5L1 13M5 0L1 5L9 13',
  dagaz: 'M1 1V15L9 1V15Z',
};
const runeRow = (names: string[], x: number, y: number, s: number, gap: number) => names.map((n, i) => `<path transform="translate(${r1(x + i * gap)} ${y}) scale(${s})" d="${RUNES[n]}"/>`).join('');

/** Arbre-emblème original (tronc, racines, couronne). */
function treeEmblem(cx: number, cy: number, s: number, stroke: string, w = 1.4) {
  const X = (v: number) => r1(cx + v * s);
  const Y = (v: number) => r1(cy + v * s);
  return `<g stroke="${stroke}" stroke-width="${w}" fill="none" stroke-linecap="round"><path d="M${X(0)} ${Y(14)}V${Y(-2)}"/><path d="M${X(0)} ${Y(12)}Q${X(-4)} ${Y(14)} ${X(-8)} ${Y(15)}M${X(0)} ${Y(12)}Q${X(4)} ${Y(14)} ${X(8)} ${Y(15)}M${X(0)} ${Y(13)}Q${X(-1)} ${Y(15)} ${X(-3)} ${Y(16)}M${X(0)} ${Y(13)}Q${X(1)} ${Y(15)} ${X(3)} ${Y(16)}"/><path d="M${X(0)} ${Y(4)}L${X(-7)} ${Y(-3)}M${X(0)} ${Y(2)}L${X(7)} ${Y(-5)}M${X(0)} ${Y(6)}L${X(8)} ${Y(1)}M${X(0)} ${Y(7)}L${X(-8)} ${Y(3)}M${X(0)} ${Y(-2)}L${X(-3)} ${Y(-9)}M${X(0)} ${Y(-2)}L${X(3)} ${Y(-10)}"/><path d="M${X(-11)} ${Y(-1)}A${r1(11 * s)} ${r1(10 * s)} 0 1 1 ${X(11)} ${Y(-1)}"/></g>`;
}

/** Carte ancienne (mode clair). */
function oldMap() {
  // Côte : ligne brisée régulière, avec hachures côté mer
  const coast: [number, number][] = [];
  const base: [number, number][] = [
    [1600, 70],
    [1400, 120],
    [1300, 230],
    [1350, 330],
    [1260, 430],
    [1310, 530],
    [1220, 650],
    [1290, 770],
    [1200, 890],
    [1250, 1000],
  ];
  for (let i = 0; i < base.length - 1; i++) {
    const [xa, ya] = base[i];
    const [xb, yb] = base[i + 1];
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      coast.push([r1(xa + (xb - xa) * t + noise(i * 6 + k) * 16), r1(ya + (yb - ya) * t)]);
    }
  }
  coast.push(base[base.length - 1]);
  let hatch = '';
  coast.forEach(([x, y], i) => (hatch += `M${r1(x + 6)} ${y}h${i % 2 ? 9 : 5}`));
  const mount = (x: number, y: number, s: number) => `M${x - s} ${y}A${s} ${s} 0 0 1 ${x + s} ${y}M${x + 2} ${r1(y - s * 0.7)}L${r1(x + s * 0.5)} ${y}M${r1(x + s * 0.4)} ${r1(y - s * 0.55)}L${r1(x + s * 0.8)} ${y}`;
  let mountains = '';
  for (const [x, y] of [
    [480, 300],
    [520, 290],
    [560, 306],
    [600, 296],
    [640, 310],
    [880, 640],
    [920, 628],
    [960, 646],
    [300, 520],
    [340, 512],
  ])
    mountains += mount(x, y, 18);
  const tree = (x: number, y: number) => `M${x} ${y + 5}V${y}M${r1(x - 3.5)} ${y}a3.5 3.5 0 1 1 7 0a3.5 3.5 0 1 1 -7 0`;
  let forest = '';
  for (let i = 0; i < 26; i++) forest += tree(r1(700 + (i % 7) * 14 + (i % 2) * 6), r1(380 + Math.floor(i / 7) * 13));
  for (let i = 0; i < 18; i++) forest += tree(r1(180 + (i % 6) * 14), r1(300 + Math.floor(i / 6) * 13));
  const castle = (x: number, y: number) => `M${x - 6} ${y}V${y - 8}H${x + 6}V${y}ZM${x - 6} ${y - 8}l2 -3l2 3M${x + 2} ${y - 8}l2 -3l2 3`;
  const rose = (() => {
    const cx = 150;
    const cy = 860;
    let d = '';
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 4;
      const r = i % 2 ? 34 : 62;
      d += `M${pt(cx, cy, 7, a - Math.PI / 4)}L${pt(cx, cy, r, a)}L${pt(cx, cy, 7, a + Math.PI / 4)}`;
    }
    return `<path d="${d}"/><circle cx="${cx}" cy="${cy}" r="44"/><circle cx="${cx}" cy="${cy}" r="48" stroke-width="0.6"/><path d="M${cx - 5} ${cy - 70}V${cy - 82}L${cx + 5} ${cy - 70}V${cy - 82}"/>`;
  })();
  const monster = `<path d="M1392 612q-14 4 -18 -10q4 -6 10 -2M1392 612q15 -24 30 0q15 -24 30 0q15 -24 30 0M1482 612q10 -32 30 -26q8 5 1 13q-8 3 -15 -2M1505 590l6 -10l3 9M1376 626q10 4 20 0t20 0t20 0t20 0t20 0t20 0"/><circle cx="1506" cy="590" r="1.6" fill="{t}"/>`;
  let waves = '';
  for (const [x, y] of [
    [1420, 300],
    [1480, 420],
    [1400, 820],
    [1500, 900],
    [1460, 200],
  ])
    waves += `M${x} ${y}q6 -5 12 0t12 0`;
  return svg(
    1600,
    1000,
    `<g stroke="{t}" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M${coast.map((c) => c.join(' ')).join('L')}"/><path d="${hatch}" stroke-width="0.9"/><path d="${mountains}"/><path d="${forest}" stroke-width="1"/><path d="M600 330C640 420 700 470 780 520C860 570 1000 560 1240 600" stroke-width="1"/><path class="g-route" d="M260 760C420 700 520 560 700 520S1000 420 1180 300" stroke-dasharray="2 9" stroke-width="1.6"/><path d="${castle(260, 760)}${castle(700, 520)}${castle(1180, 300)}"/>${rose}${monster}<path d="${waves}"/></g>`,
    SLICE,
  );
}

/** Crêtes montagneuses (mode sombre) : trois plans, le plus lointain le plus clair. */
function ridges() {
  const ridge = (base: number, amp: number, seed: number, step: number) => {
    let d = `M0 1000L0 ${base}`;
    for (let x = 0; x <= 1600; x += step) d += `L${x} ${r1(base - Math.abs(noise(seed + x / step)) * amp - (x % (step * 3) === 0 ? amp * 0.4 : 0))}`;
    return `${d}L1600 1000Z`;
  };
  return svg(1600, 1000, `<path d="${ridge(620, 120, 3, 80)}" fill="{2}" opacity="0.62"/><path d="${ridge(730, 90, 11, 60)}" fill="{2}" opacity="0.36"/><path d="${ridge(830, 70, 23, 50)}" fill="{bg}" opacity="0.9"/>`, SLICE_B);
}

function firs() {
  let d = '';
  for (let i = 0; i < 46; i++) {
    const x = r1(i * 36 + noise(i) * 10);
    const h = r1(70 + Math.abs(noise(i + 9)) * 70);
    const w = r1(h * 0.32);
    const b = 160;
    d += `M${x} ${r1(b - h)}L${r1(x + w * 0.55)} ${r1(b - h * 0.62)}H${r1(x + w * 0.25)}L${r1(x + w * 0.8)} ${r1(b - h * 0.3)}H${r1(x + w * 0.4)}L${r1(x + w)} ${b}H${r1(x - w)}L${r1(x - w * 0.4)} ${r1(b - h * 0.3)}H${r1(x - w * 0.8)}L${r1(x - w * 0.25)} ${r1(b - h * 0.62)}H${r1(x - w * 0.55)}Z`;
  }
  return svg(1600, 160, `<path d="${d}" fill="{2}"/>`, SLICE_B);
}

const FIREFLIES = svg(
  1600,
  1000,
  [
    [130, 560, 13],
    [250, 410, 17],
    [1390, 520, 15],
    [1480, 360, 19],
    [70, 760, 21],
  ]
    .map(([x, y, dur], i) => `<g class="g-drift" style="${delay(i, dur)};animation-duration:${dur}s"><circle cx="${x}" cy="${y}" r="9" fill="#f3e27a" opacity="0.22"/><circle cx="${x}" cy="${y}" r="2.6" fill="#f6ea9a"/></g>`)
    .join(''),
  SLICE,
);

// Fine lune d'argent : croissant dessiné (pas de masque), halo qui « respire »
const TA_MOON = svg(120, 120, `<circle class="g-breathe" cx="60" cy="60" r="50" fill="{2}" opacity="0.22"/><circle cx="60" cy="60" r="31" fill="{2}" opacity="0.18"/><path d="M60 38A22 22 0 1 0 60 82A17 22 0 1 1 60 38Z" fill="{2}"/>`);

const TA_SEAL = (cx: number, cy: number, r: number) =>
  `<path d="${blob(cx, cy, r, 18, 0.07)}" fill="{3}"/><circle cx="${cx}" cy="${cy}" r="${r1(r * 0.76)}" fill="none" stroke="#000" stroke-opacity="0.28" stroke-width="${r1(r * 0.05)}"/>${treeEmblem(cx, cy, r / 22, 'rgba(0,0,0,0.38)', r1(r * 0.05))}<path d="M${pt(cx, cy, r * 0.86, -2.4)}A${r1(r * 0.86)} ${r1(r * 0.86)} 0 0 1 ${pt(cx, cy, r * 0.86, -1.2)}" stroke="#fff" stroke-opacity="0.22" stroke-width="${r1(r * 0.06)}" fill="none"/>`;

const TERRES: DecorTheme = {
  id: 'terres-anciennes',
  name: 'Terres Anciennes',
  icon: '🗺️',
  description: 'Un royaume inventé : cartes anciennes à l’encre sépia, crêtes sous la lune, forêts profondes, entrelacs et runes du Futhark ancien.',
  fonts: { ui: "'Alegreya', Georgia, serif", accent: "'Cinzel', 'Trajan Pro', Georgia, serif", google: ['Cinzel:wght@500;700', 'Alegreya:wght@400;500;700'] },
  radius: { sm: 3, md: 5, lg: 9, bubble: 8 },
  light: { bg: '#f1e7cf', bgSidebar: '#e9ddbf', surface: '#f7f0dd', surface2: '#ede2c6', border: '#dbc9a0', borderStrong: '#c2ab77', text: '#3b2f1e', text2: '#4e3f29', text3: '#5e4d34', userBubble: '#ece0c2', assistantBubble: '#f8f2e1', codeBg: '#ebe0c4', accent: '#2f5d3a', accentContrast: '#ffffff', deco: ['#a8842f', '#2f5d3a', '#8e2f2b'] },
  dark: { bg: '#0f1a14', bgSidebar: '#0b140f', surface: '#1e3326', surface2: '#182a1f', border: '#2c4636', borderStrong: '#3d5c48', text: '#e9dcc0', text2: '#d3c4a3', text3: '#b6a888', userBubble: '#3a2c1e', assistantBubble: '#1a2d21', codeBg: '#0a120d', accent: '#b99a4b', accentContrast: '#0f1a14', deco: ['#b99a4b', '#aebfc9', '#c45a2c'] },
  decor: {
    // Grain de parchemin très léger (turbulence SVG)
    pattern: svg(200, 200, `<filter id="gt-grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0.25 0 0 0 0 0.19 0 0 0 0 0.12 0 0 0 1 0"/></filter><rect width="200" height="200" filter="url(#gt-grain)"/>`),
    patternSize: 200,
    patternOpacity: 0.03,
    cornerTop: svg(120, 120, `<path d="M4 116V20Q4 4 20 4H116" stroke="{1}" stroke-width="1.4" fill="none"/><g stroke="{1}" fill="none" stroke-width="1.2">${runeRow(['fehu', 'ansuz', 'algiz'], 30, 14, 0.8, 12)}</g>`),
    cornerBottom: svg(120, 120, `<path d="M4 0V100Q4 116 20 116H116" stroke="{1}" stroke-width="1.4" fill="none"/>`),
    header: svg(
      150,
      16,
      `<g stroke="{1}" stroke-opacity="0.6" stroke-width="1" fill="none" transform="translate(0 2) scale(0.75)">${runeRow(['fehu', 'uruz', 'thurisaz', 'ansuz', 'raido', 'kaunan', 'gebo', 'hagalaz', 'naudiz', 'isa', 'jera', 'eihwaz', 'algiz', 'sowilo', 'tiwaz', 'berkano', 'ehwaz', 'laguz', 'ingwaz', 'othala'], 2, 0, 1, 10)}</g>`,
    ),
    headerHeight: 12,
    bullet: svg(32, 32, treeEmblem(16, 15, 0.82, '{2}', 1.6)),
    frameCorner: `<path d="M2 23V9Q2 2 9 2H23" stroke="{1}" stroke-width="1.2" fill="none"/><path d="M6 23V12Q6 6 12 6H23" stroke="{1}" stroke-width="0.6" fill="none"/><circle cx="8.5" cy="8.5" r="3.3" stroke="{1}" fill="none" stroke-width="1"/><path d="M8.5 5C13.5 5 15.5 8.5 15.5 11.5M5 8.5C5 13.5 8.5 15.5 11.5 15.5" stroke="{1}" fill="none" stroke-width="1"/>`,
  },
  // Musique d'ambiance (fantasy nordique-celtique) : public/themes/terres-anciennes/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    scene: {
      light: [{ slot: 'full', svg: oldMap(), opacity: 0.08 }],
      dark: [
        { slot: 'full', svg: ridges(), opacity: 0.12 },
        { slot: 'moon', svg: TA_MOON, opacity: 0.12 },
        { slot: 'bottom', svg: firs(), opacity: 0.1 },
        { slot: 'full', svg: FIREFLIES, opacity: 0.32, dense: true },
      ],
    },
    // Fond illustré plein cadre : paysage sous la lune le soir / carte sur parchemin le jour (remplace les couches `scene`, gardées en repli).
    sceneArt: { dark: terresNight, light: terresDay },
    particles: [
      // Lucioles dorées qui flottent au ras de la forêt.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="4" fill="{1}" opacity="0.14"/><circle cx="12" cy="12" r="1.4" fill="{1}"/>`), count: 13, size: 11, anim: 'g-drift', dur: 15, opacity: 0.55 },
    ],
    thumb: svg(
      160,
      92,
      `<rect width="160" height="92" fill="#0f1a14"/><circle cx="118" cy="22" r="16" fill="#aebfc9" opacity="0.18"/><circle cx="118" cy="22" r="8" fill="#aebfc9"/><circle cx="122" cy="19" r="7" fill="#0f1a14"/><path d="M0 92V52L18 40L34 50L52 32L72 48L92 30L114 46L134 34L160 50V92Z" fill="#aebfc9" opacity="0.4"/><path d="M0 92V64L22 56L40 66L60 54L84 66L104 56L126 66L146 58L160 64V92Z" fill="#aebfc9" opacity="0.22"/><path d="M0 92V74L20 70L44 78L70 70L96 78L122 70L144 76L160 72V92Z" fill="#0a120d"/><circle cx="40" cy="44" r="5" fill="#f3e27a" opacity="0.3"/><circle cx="40" cy="44" r="1.6" fill="#f6ea9a"/><g stroke="#b99a4b" stroke-width="1" fill="none">${runeRow(['fehu', 'ansuz', 'raido', 'kaunan', 'gebo', 'algiz', 'sowilo', 'tiwaz', 'berkano', 'othala', 'dagaz', 'ingwaz', 'eihwaz', 'uruz'], 8, 79, 0.62, 10.8)}</g>`,
    ),
    parts: {
      send: svg(40, 40, `<circle cx="20" cy="20" r="13" stroke="{s}" stroke-width="1.6" fill="none"/><path d="M20 9L26.5 22L20 18.4L13.5 22Z" fill="{s}"/><path d="M20 18.4V31" stroke="{s}" stroke-width="1.6"/><path d="M17 28L20 31L23 28" stroke="{s}" stroke-width="1.2" fill="none"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="24" stroke="{1}" stroke-width="1.4" fill="none" stroke-dasharray="3 4"/>`),
      'typing-lead': svg(24, 24, `<path d="M3 21L12 12C15 7 20 3.5 22 2C21 6 18 11 13.5 14Z" fill="{t}" opacity="0.85"/><path d="M3 21L14 10" stroke="{t}" stroke-width="0.8"/>`),
      'typing-1': svg(12, 18, `<path transform="translate(1 1)" d="${RUNES.fehu}" stroke="{1}" stroke-width="1.6" fill="none"/>`),
      'typing-2': svg(12, 18, `<path transform="translate(1 1)" d="${RUNES.ansuz}" stroke="{1}" stroke-width="1.6" fill="none"/>`),
      'typing-3': svg(12, 18, `<path transform="translate(1 1)" d="${RUNES.algiz}" stroke="{1}" stroke-width="1.6" fill="none"/>`),
      'scroll-thumb': svg(10, 100, `<path d="M2.5 0H7.5V100H2.5Z" fill="{2}"/><path d="M5 0V100" stroke="{bg}" stroke-opacity="0.5" stroke-width="0.8"/>`, NONE),
      'scroll-cap': svg(10, 14, `<rect x="0" y="9" width="10" height="2.6" rx="1" fill="{1}"/><rect x="3.6" y="2.4" width="2.8" height="6.6" fill="{1}" opacity="0.85"/><circle cx="5" cy="2" r="1.8" fill="{1}"/>`),
      frieze: svg(120, 12, `<g stroke="{1}" stroke-width="1" fill="none"><path d="M0 6C10 0 20 0 30 6S50 12 60 6S80 0 90 6S110 12 120 6"/><path d="M0 6C10 12 20 12 30 6S50 0 60 6S80 12 90 6S110 0 120 6"/></g>`),
      'sidebar-mark': svg(10, 10, `<path d="M5 1L9 5L5 9L1 5Z" stroke="{1}" fill="none" stroke-width="1"/><path d="M5 3.4L6.6 5L5 6.6L3.4 5Z" fill="{1}"/>`),
      'user-badge': svg(24, 24, TA_SEAL(12, 12, 10)),
    },
    colors: { light: { wood: '#7a5a36', iron: '#5b5a55', leather: '#6b4e32', ink: '#3b2f1e' }, dark: { wood: '#4a3826', iron: '#7d8a90', leather: '#3a2a1a', ink: '#e9dcc0' } },
    empty: {
      art: svg(
        260,
        200,
        `<rect x="34" y="22" width="192" height="156" rx="4" fill="{t}" fill-opacity="0.07" stroke="{1}" stroke-opacity="0.7"/><path d="M34 30Q28 26 34 22M226 30Q232 26 226 22M34 170Q28 174 34 178M226 170Q232 174 226 178" stroke="{1}" stroke-opacity="0.7" fill="none"/><g stroke="{1}" stroke-opacity="0.45" fill="none" stroke-width="0.9">${runeRow(['fehu', 'uruz', 'ansuz', 'raido', 'gebo', 'algiz', 'tiwaz', 'berkano', 'othala', 'dagaz', 'ingwaz', 'jera', 'laguz', 'sowilo', 'ehwaz', 'eihwaz'], 44, 30, 0.7, 11.2)}</g><path d="M112 138L102 176L114 168L120 180L124 140Z" fill="{3}" opacity="0.85"/><path d="M148 138L158 176L146 168L140 180L136 140Z" fill="{3}" opacity="0.85"/>${TA_SEAL(130, 104, 46)}`,
      ),
      title: 'Le récit peut commencer',
    },
  },
};

// ═══════════════════════════════════ 3. VOYAGES EXTRAORDINAIRES ═══════════════════════════════════

const fish = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-9 0C-5 -5 5 -5 9 0C5 5 -5 5 -9 0ZM-9 0L-15 -4V4Z"/><circle cx="5" cy="-1" r="0.9" fill="{t}"/></g>`;

function jelly(x: number, y: number, s: number, i: number) {
  let t = '';
  for (let k = -2; k <= 2; k++) t += `M${r1(x + k * 7 * s)} ${r1(y + 2 * s)}q${r1(4 * s)} ${r1(12 * s)} 0 ${r1(24 * s)}t0 ${r1(24 * s)}t0 ${r1(18 * s)}`;
  return `<g class="g-jelly" style="${delay(i, 11)}"><path d="M${r1(x - 22 * s)} ${y}C${r1(x - 22 * s)} ${r1(y - 30 * s)} ${r1(x + 22 * s)} ${r1(y - 30 * s)} ${r1(x + 22 * s)} ${y}Q${r1(x + 11 * s)} ${r1(y + 5 * s)} ${x} ${y}Q${r1(x - 11 * s)} ${r1(y + 5 * s)} ${r1(x - 22 * s)} ${y}Z" fill="{t}" fill-opacity="0.18"/><path d="${t}"/></g>`;
}

function abyss() {
  let school = '';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI;
    school += fish(r1(240 + Math.cos(a) * 150 + noise(i) * 14), r1(720 - Math.sin(a) * 60 + noise(i + 3) * 14), r1(1 + (i % 3) * 0.15));
  }
  let ribs = '';
  for (let x = 1290; x < 1470; x += 18) ribs += `M${x} 290V334`;
  return svg(
    1600,
    1000,
    `<defs><linearGradient id="gs-vg-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{3}" stop-opacity="0.6"/><stop offset="0.6" stop-color="{3}" stop-opacity="0.18"/><stop offset="1" stop-color="{3}" stop-opacity="0"/></linearGradient><linearGradient id="gs-vg-beam" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="{t}" stop-opacity="0.55"/><stop offset="1" stop-color="{t}" stop-opacity="0"/></linearGradient></defs><rect width="1600" height="1000" fill="url(#gs-vg-water)"/><g class="g-beam" style="transform-origin:1236px 312px"><path d="M1236 312L860 226L878 470Z" fill="url(#gs-vg-beam)"/></g><g stroke="{t}" stroke-width="1.2" fill="none" stroke-linejoin="round">${school}${jelly(1080, 640, 1, 1)}${jelly(1230, 770, 0.8, 2)}<path d="M1250 312C1260 292 1300 286 1390 286L1470 288C1505 290 1520 300 1525 312C1520 324 1505 334 1470 336L1390 338C1300 338 1260 332 1250 312Z"/><path d="M1250 312H1228M1360 286L1366 270H1402L1408 286M1525 312l10 -12M1525 312l10 12M1525 312h14"/><path d="${ribs}" stroke-width="0.6"/><circle cx="1300" cy="312" r="5"/><circle cx="1330" cy="312" r="5"/><circle cx="1236" cy="312" r="3" fill="{t}"/></g>`,
    SLICE,
  );
}

const BUBBLES = svg(
  80,
  1200,
  Array.from({ length: 14 }, (_, i) => {
    const x = r1(16 + Math.abs(noise(i)) * 48);
    const r = r1(2 + Math.abs(noise(i + 5)) * 5);
    const dur = r1(16 + Math.abs(noise(i + 2)) * 14);
    return `<circle class="g-bub" style="${delay(i, dur)};animation-duration:${dur}s" cx="${x}" cy="1190" r="${r}" stroke="{t}" stroke-width="1" fill="none"/>`;
  }).join(''),
  SLICE_B,
);

function skyMap() {
  const balloon = `<g class="g-balloon"><path d="M1260 120C1210 120 1196 190 1220 236C1236 266 1252 280 1252 296H1268C1268 280 1284 266 1300 236C1324 190 1310 120 1260 120Z"/><path d="M1260 120C1240 170 1244 240 1256 296M1260 120C1280 170 1276 240 1264 296M1260 120C1224 160 1226 230 1254 296M1260 120C1296 160 1294 230 1266 296"/><path d="M1206 180Q1260 196 1314 180M1214 226Q1260 242 1306 226" stroke-width="0.8"/><path d="M1252 296L1246 330M1268 296L1274 330"/><path d="M1244 330H1276V346H1244ZM1244 338H1276M1252 330V346M1260 330V346M1268 330V346" stroke-width="0.9"/></g>`;
  const bird = `<path d="M380 236Q402 218 424 232Q446 216 476 226M424 232l-6 4"/>`;
  let palms = '';
  for (const [x, h] of [
    [1300, 50],
    [1330, 38],
  ])
    palms += `M${x} 870Q${x - 6} ${870 - h / 2} ${x + 2} ${870 - h}M${x + 2} ${870 - h}q-16 -2 -24 8M${x + 2} ${870 - h}q16 -4 24 6M${x + 2} ${870 - h}q-6 -12 -18 -14M${x + 2} ${870 - h}q8 -12 20 -12`;
  let hatch = '';
  for (let x = 1200; x < 1420; x += 9) hatch += `M${x} ${r1(880 - Math.sin(((x - 1180) / 250) * Math.PI) * 26)}v14`;
  let clouds = '';
  for (const [x, y] of [
    [300, 140],
    [700, 110],
    [980, 180],
  ])
    clouds += `M${x} ${y}h80M${x + 12} ${y + 6}h60M${x + 24} ${y + 12}h40`;
  return svg(
    1600,
    1000,
    `<g stroke="{t}" stroke-width="1.2" fill="none" stroke-linecap="round">${balloon}${bird}<path d="M0 900H1600" stroke-opacity="0.6"/><path d="M1160 900Q1250 836 1330 866Q1380 846 1440 900"/><path d="${hatch}" stroke-width="0.7"/><path d="${palms}"/><path d="${clouds}" stroke-width="0.8"/><path class="g-route" d="M40 760C300 640 520 820 800 700S1250 560 1560 640" stroke-dasharray="3 10" stroke-width="1.6"/><circle cx="40" cy="760" r="4"/><circle cx="800" cy="700" r="4"/><circle cx="1560" cy="640" r="4"/></g>`,
    SLICE,
  );
}

const VERNE_GLOBE = svg(
  260,
  210,
  (() => {
    let mer = '';
    for (const k of [0.3, 0.62, 0.88]) mer += `<ellipse cx="130" cy="88" rx="${r1(52 * k)}" ry="52"/>`;
    let par = '';
    for (const y of [-34, -17, 0, 17, 34]) par += `M${r1(130 - Math.sqrt(52 * 52 - y * y))} ${88 + y}H${r1(130 + Math.sqrt(52 * 52 - y * y))}`;
    return `<rect x="16" y="8" width="228" height="194" fill="none" stroke="{2}" stroke-width="1.6"/><rect x="22" y="14" width="216" height="182" fill="none" stroke="{1}" stroke-width="0.8"/><g stroke="{t}" stroke-width="1.1" fill="none"><circle cx="130" cy="88" r="52"/>${mer}<path d="${par}" stroke-width="0.7"/><path d="M104 62Q118 54 128 64Q120 76 106 74ZM140 92Q156 86 162 100Q150 116 140 106Z" fill="{t}" fill-opacity="0.18"/><path d="M70 88A60 60 0 0 1 190 88" stroke-width="1.6"/><path d="M130 140V152M114 152H146"/></g><path d="M20 160H240L230 170L240 180H20L30 170Z" fill="{s}" stroke="{2}" stroke-width="1.2"/><text x="130" y="173.6" text-anchor="middle" font-family="'Playfair Display', Georgia, serif" font-size="10" letter-spacing="0.9" fill="{2}">VOYAGES EXTRAORDINAIRES</text>`;
  })(),
);

const GAUGE_TICKS = Array.from({ length: 11 }, (_, i) => {
  const a = ((-210 + i * 24) * Math.PI) / 180;
  return `M${pt(16, 16, 9, a)}L${pt(16, 16, 12, a)}`;
}).join('');

const VOYAGES: DecorTheme = {
  id: 'voyages-extraordinaires',
  name: 'Voyages Extraordinaires',
  icon: '🎈',
  description: 'L’univers de Jules Verne : la mer des abysses, le ciel des ballons et la bibliothèque de l’éditeur — cartonnages rouge et or, gravures au trait, hublots de laiton.',
  fonts: { ui: "'Lora', Georgia, serif", accent: "'Playfair Display', Georgia, serif", google: ['Playfair+Display:wght@500;700', 'Lora:wght@400;500;600'] },
  radius: { sm: 4, md: 8, lg: 14, bubble: 18 },
  light: { bg: '#f4eedf', bgSidebar: '#ece3cd', surface: '#faf5e8', surface2: '#efe7d4', border: '#ddd0b2', borderStrong: '#c7b48a', text: '#27333a', text2: '#3c4a52', text3: '#4e5c64', userBubble: '#f2e3d8', assistantBubble: '#fbf7ec', codeBg: '#eee6d3', accent: '#a62222', accentContrast: '#ffffff', deco: ['#b38a2e', '#a62222', '#2e5e7a'] },
  dark: { bg: '#0a1e2c', bgSidebar: '#071722', surface: '#123649', surface2: '#0f2d3e', border: '#1e4a61', borderStrong: '#2d6280', text: '#d7e4ea', text2: '#bdccd4', text3: '#a2b5bf', userBubble: '#3a2a22', assistantBubble: '#0f2c3c', codeBg: '#061520', accent: '#c9972f', accentContrast: '#0a1e2c', deco: ['#c9972f', '#9e1b1b', '#2e6e66'] },
  decor: {
    pattern: svg(140, 140, `<g stroke="{t}" stroke-width="1" fill="none"><path d="M10 30q8 -6 16 0t16 0M80 100q8 -6 16 0t16 0"/><circle cx="110" cy="30" r="3"/><circle cx="30" cy="104" r="2"/></g>`),
    patternSize: 140,
    patternOpacity: 0.03,
    cornerTop: svg(120, 120, `<circle cx="40" cy="40" r="24" stroke="{1}" stroke-width="5" fill="none"/><circle cx="40" cy="40" r="16" fill="{3}" opacity="0.6"/>`),
    cornerBottom: svg(120, 120, `<path d="M4 0V116H116" stroke="{2}" stroke-width="1.4" fill="none"/>`),
    header: svg(40, 10, `<path d="M0 3.5H40M0 6.5H40" stroke="{1}" stroke-width="0.8"/><path d="M20 2.5L22.5 5L20 7.5L17.5 5Z" fill="{2}"/>`),
    headerHeight: 9,
    bullet: svg(
      32,
      32,
      `<circle cx="16" cy="16" r="14" fill="{1}"/><circle cx="16" cy="16" r="10" fill="{3}"/><path d="M8 18q4 -3 8 0t8 0" stroke="#fff" stroke-opacity="0.6" stroke-width="1.2" fill="none"/>${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${r1(16 + 12 * Math.cos((i * Math.PI) / 3))}" cy="${r1(16 + 12 * Math.sin((i * Math.PI) / 3))}" r="1" fill="{bg}"/>`).join('')}`,
    ),
    rivets: true,
  },
  // Musique d'ambiance (aventure Jules Verne) : public/themes/voyages-extraordinaires/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    scene: {
      dark: [
        { slot: 'full', svg: abyss(), opacity: 0.1 },
        { slot: 'side', svg: BUBBLES, opacity: 0.12, dense: true },
      ],
      light: [{ slot: 'full', svg: skyMap(), opacity: 0.1 }],
    },
    // Fond illustré plein cadre : abysses au hublot le soir / ciel des ballons le jour (remplace les couches `scene`, gardées en repli).
    sceneArt: { dark: voyagesNight, light: voyagesDay },
    particles: [
      // Fines poussières dorées en suspension dans la lumière.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="4" fill="{1}" opacity="0.13"/><circle cx="12" cy="12" r="1.4" fill="{1}"/>`), count: 12, size: 11, anim: 'g-drift', dur: 18, opacity: 0.5 },
    ],
    thumb: svg(
      160,
      92,
      `<rect width="160" height="92" fill="#f4eedf"/><rect x="2.5" y="2.5" width="155" height="87" fill="none" stroke="#a62222" stroke-width="2"/><circle cx="80" cy="46" r="34" fill="#0a1e2c"/><circle cx="80" cy="46" r="34" fill="none" stroke="#c9972f" stroke-width="6"/><circle cx="80" cy="46" r="28" fill="none" stroke="#e2bd6a" stroke-width="0.8"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<circle cx="${r1(80 + 34 * Math.cos((i * Math.PI) / 4))}" cy="${r1(46 + 34 * Math.sin((i * Math.PI) / 4))}" r="1.3" fill="#7a5512"/>`).join('')}<path d="M62 50C64 46 68 45 78 45L92 45.5C97 46 99 48 100 50C99 52 97 54 92 54.5L78 55C68 55 64 54 62 50Z" fill="none" stroke="#d7e4ea" stroke-width="1"/><path d="M80 45L81 42H86L87 45" fill="none" stroke="#d7e4ea" stroke-width="0.9"/><path d="M62 50L48 46L49 56Z" fill="#d7e4ea" opacity="0.25"/><circle cx="70" cy="34" r="1.2" fill="none" stroke="#d7e4ea" stroke-width="0.6"/><circle cx="74" cy="28" r="1.8" fill="none" stroke="#d7e4ea" stroke-width="0.6"/>`,
    ),
    parts: {
      'send-bg': svg(40, 40, `<circle cx="20" cy="20" r="15" stroke="{s}" stroke-width="1.2" fill="none"/><path d="M20 4.5V8M20 32V35.5M4.5 20H8M32 20H35.5" stroke="{s}" stroke-width="1.4"/>`),
      send: svg(40, 40, `<path d="M20 7L23 20H17Z" fill="{s}"/><path d="M17 20H23L20 33Z" fill="{s}" opacity="0.5"/><circle cx="20" cy="20" r="1.8" fill="{s}"/>`),
      'typing-1': svg(16, 16, sparkle(8, 8, 7, 'fill="{1}"')),
      'typing-2': svg(16, 16, sparkle(8, 8, 7, 'fill="{1}"')),
      'typing-3': svg(16, 16, sparkle(8, 8, 7, 'fill="{1}"')),
      'scroll-thumb': svg(10, 100, `<rect x="1.5" y="0" width="7" height="100" rx="3" fill="{1}"/><rect x="4" y="2" width="2" height="96" fill="{t}" opacity="0.6"/><path d="M1.5 10H3.5M1.5 20H3.5M1.5 30H3.5M1.5 40H3.5M1.5 50H3.5M1.5 60H3.5M1.5 70H3.5M1.5 80H3.5M1.5 90H3.5" stroke="{bg}" stroke-opacity="0.6" stroke-width="0.6"/>`, NONE),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3.6" fill="{1}"/><circle cx="4" cy="4" r="1.2" fill="#fff" opacity="0.5"/>`),
      frieze: svg(160, 16, `<g stroke="{1}" stroke-width="1" fill="none"><path d="M0 8q8 -5 16 0t16 0t16 0t16 0M96 8q8 -5 16 0t16 0t16 0t16 0"/><path d="M80 2V13M76 5H84M73 10Q80 16 87 10"/><circle cx="80" cy="2.6" r="1.4"/></g>`),
      'gauge-dial': svg(32, 32, `<circle cx="16" cy="16" r="14" fill="{s}" stroke="{1}" stroke-width="2.4"/><path d="${GAUGE_TICKS}" stroke="{t}" stroke-width="0.9"/><path d="M${pt(16, 16, 10.5, (-30 * Math.PI) / 180)}A10.5 10.5 0 0 1 ${pt(16, 16, 10.5, (30 * Math.PI) / 180)}" stroke="{2}" stroke-width="1.6" fill="none"/>`),
      'gauge-needle': svg(32, 32, `<path d="M16 16L16 5.5" stroke="{2}" stroke-width="1.6" stroke-linecap="round"/><circle cx="16" cy="16" r="2.2" fill="{1}"/>`),
    },
    colors: { light: { copper: '#b06a3b', red: '#a62222', brass: '#b38a2e', paper: '#f2e3d8' }, dark: { copper: '#b06a3b', red: '#b8312b', brass: '#c9972f', paper: '#3a2a22' } },
    empty: { art: VERNE_GLOBE, title: '', subtitle: 'Le voyage peut commencer' },
  },
};

// ═══════════════════════════════════ 4. ACADÉMIE DES ARCANES ═══════════════════════════════════

/** Symboles zodiacaux historiques (bélier, lion, sagittaire), en traits. */
const ZODIAC: Record<string, string> = {
  aries: 'M-8 8C-10 -6 -2 -10 0 0C2 -10 10 -6 8 8M0 0V10',
  leo: 'M-6 6A4 4 0 1 1 -2 2C-2 -6 8 -8 8 0C8 6 4 6 6 10',
  sagittarius: 'M-8 8L8 -8M2 -8H8V-2M-6 0L0 6',
};

function constellations() {
  const groups: [number, number][][] = [
    [
      [180, 90],
      [240, 60],
      [300, 100],
      [350, 70],
      [330, 140],
    ],
    [
      [620, 120],
      [680, 80],
      [740, 130],
      [700, 180],
      [640, 170],
      [620, 120],
    ],
    [
      [980, 70],
      [1040, 110],
      [1100, 90],
      [1160, 140],
      [1120, 190],
    ],
    [
      [1380, 100],
      [1440, 60],
      [1500, 110],
      [1460, 160],
    ],
  ];
  let lines = '';
  let stars = '';
  for (const g of groups) {
    lines += `M${g.map((p) => p.join(' ')).join('L')}`;
    g.forEach(([x, y], i) => (stars += `<circle cx="${x}" cy="${y}" r="${i % 2 ? 2 : 2.8}" fill="{2}"/>`));
  }
  for (let i = 0; i < 70; i++) stars += `<circle cx="${r1(((i * 233) % 1600) + noise(i) * 20)}" cy="${r1(((i * 97) % 380) + 20)}" r="${r1(0.7 + Math.abs(noise(i + 4)) * 0.8)}" fill="{2}" opacity="0.7"/>`;
  const zod = (
    [
      ['aries', 470, 210],
      ['leo', 880, 240],
      ['sagittarius', 1290, 220],
    ] as [string, number, number][]
  )
    .map(([n, x, y]) => `<path transform="translate(${x} ${y}) scale(1.6)" d="${ZODIAC[n]}" stroke="{1}" stroke-width="1.1" fill="none" stroke-linecap="round"/>`)
    .join('');
  return svg(
    1600,
    450,
    `<defs><linearGradient id="gs-ga-shoot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{2}" stop-opacity="0"/><stop offset="1" stop-color="{2}"/></linearGradient></defs><path d="${lines}" stroke="{2}" stroke-width="0.8" fill="none"/>${stars}${zod}<g class="g-shoot"><path d="M120 40L230 76" stroke="url(#gs-ga-shoot)" stroke-width="2.2" stroke-linecap="round"/><circle cx="230" cy="76" r="2" fill="{2}"/></g>`,
    SLICE_T,
  );
}

function shelves() {
  let d = '';
  let books = '';
  for (let y = 300; y <= 1180; y += 220) {
    d += `M0 ${y}H120V${y + 7}H0Z`;
    let x = 4;
    let i = y;
    while (x < 112) {
      const w = r1(8 + Math.abs(noise(i)) * 9);
      const h = r1(70 + Math.abs(noise(i + 3)) * 60);
      const tilt = noise(i + 7) > 0.55 && x < 96 ? 8 : 0;
      books += `<rect x="${r1(x)}" y="${r1(y - h)}" width="${w}" height="${h}" rx="1"${tilt ? ` transform="rotate(${tilt} ${r1(x)} ${y})"` : ''}/>`;
      x += w + 1.5 + (tilt ? 6 : 0);
      i++;
    }
  }
  return svg(120, 1200, `<g fill="{t}"><path d="${d}"/>${books}</g>`, 'preserveAspectRatio="xMinYMax slice"');
}

function candlesAndVial() {
  const candle = (x: number, h: number, i: number) =>
    `<rect x="${x - 7}" y="${210 - h}" width="14" height="${h}" rx="2" fill="{t}" opacity="0.75"/><path d="M${x - 7} ${214 - h}q3 10 0 16" stroke="{t}" stroke-width="3" fill="none" opacity="0.6"/><path d="M${x} ${210 - h}V${204 - h}" stroke="{t}" stroke-width="1.2"/><g class="g-flame" style="${delay(i, 3)}"><circle cx="${x}" cy="${194 - h}" r="12" fill="{1}" opacity="0.28"/><path d="M${x} ${180 - h}Q${x + 6} ${192 - h} ${x} ${203 - h}Q${x - 6} ${192 - h} ${x} ${180 - h}Z" fill="{1}"/></g>`;
  const vial = `<path d="M1452 140V160A26 26 0 1 0 1468 160V140Z" stroke="{t}" stroke-width="1.6" fill="none"/><path d="M1448 140H1472" stroke="{t}" stroke-width="2.4"/><path d="M1436 184A26 26 0 0 0 1484 184Z" fill="{3}" opacity="0.85"/><g class="g-vapor"><path d="M1460 136q-8 -14 0 -26t0 -26" stroke="{3}" stroke-width="2" fill="none" stroke-linecap="round"/></g><g class="g-vapor" style="animation-delay:-3.5s"><path d="M1464 134q8 -14 0 -26t0 -22" stroke="{3}" stroke-width="1.4" fill="none" stroke-linecap="round"/></g>`;
  const ink = `<path d="M232 210V188Q232 178 242 178H266Q276 178 276 188V210Z" fill="{t}" opacity="0.65"/><path d="M262 182C276 150 300 116 330 92C320 124 296 156 268 184Z" fill="{t}" opacity="0.5"/><path d="M262 182L322 100" stroke="{t}" stroke-width="0.8"/>`;
  const stack = `<g fill="{t}" opacity="0.55"><rect x="1330" y="194" width="80" height="16" rx="2"/><rect x="1338" y="178" width="66" height="16" rx="2"/><rect x="1334" y="162" width="72" height="16" rx="2"/></g>`;
  return svg(1600, 220, `${candle(70, 70, 0)}${candle(112, 100, 1)}${candle(152, 58, 2)}${ink}${stack}${vial}`, SLICE_B);
}

function alchemy() {
  const ring = (cx: number, cy: number, r: number) => {
    const tri = (rr: number, up: boolean) => [0, 1, 2].map((i) => pt(cx, cy, rr, (up ? -Math.PI / 2 : Math.PI / 2) + (i * 2 * Math.PI) / 3)).join('L');
    let glyphs = '';
    for (let i = 0; i < 7; i++) {
      const [x, y] = pt(cx, cy, r * 0.9, -Math.PI / 2 + (i * 2 * Math.PI) / 7)
        .split(' ')
        .map(Number);
      glyphs += i % 2 ? `<circle cx="${x}" cy="${y}" r="7"/><circle cx="${x}" cy="${y}" r="1.4" fill="{2}"/>` : `<path d="M${r1(x - 5)} ${r1(y - 7)}A8 8 0 1 0 ${r1(x - 5)} ${r1(y + 7)}A6 6 0 1 1 ${r1(x - 5)} ${r1(y - 7)}Z"/>`;
    }
    return `<circle cx="${cx}" cy="${cy}" r="${r}"/><circle cx="${cx}" cy="${cy}" r="${r - 18}"/><circle cx="${cx}" cy="${cy}" r="${r1(r * 0.6)}"/><path d="M${tri(r * 0.6, true)}Z"/><path d="M${tri(r * 0.6, false)}Z"/><rect x="${r1(cx - r * 0.3)}" y="${r1(cy - r * 0.3)}" width="${r1(r * 0.6)}" height="${r1(r * 0.6)}"/>${glyphs}`;
  };
  return svg(1600, 1000, `<g stroke="{2}" stroke-width="1.4" fill="none">${ring(270, 520, 230)}${ring(1330, 480, 190)}<path d="M760 840l40 -70l40 70ZM880 770l40 70l40 -70ZM764 818H836M884 792H956"/></g>`, SLICE);
}

function marginNotes() {
  let d = '';
  for (let y = 120; y < 940; y += 56) {
    for (const x0 of [44, 1370]) {
      let x = x0;
      d += `M${x} ${y}`;
      while (x < x0 + 180) {
        const w = r1(6 + Math.abs(noise(x + y)) * 10);
        d += `q${r1(w / 2)} ${r1(-5 - Math.abs(noise(x)) * 4)} ${w} 0`;
        x += w;
        if (noise(x * 3) > 0.7) {
          x += 8;
          d += 'm8 0';
        }
      }
    }
  }
  return svg(1600, 1000, `<path d="${d}" stroke="{t}" stroke-width="1" fill="none"/>`, SLICE);
}

function astrolabe(cx: number, cy: number, r: number, c: string, w = 1.3) {
  let ticks = '';
  for (let i = 0; i < 24; i++) ticks += `M${pt(cx, cy, r * 0.82, (i * Math.PI) / 12)}L${pt(cx, cy, r * (i % 6 === 0 ? 0.66 : 0.74), (i * Math.PI) / 12)}`;
  return `<g stroke="${c}" stroke-width="${w}" fill="none"><circle cx="${cx}" cy="${cy}" r="${r}"/><circle cx="${cx}" cy="${cy}" r="${r1(r * 0.82)}" stroke-width="${r1(w * 0.6)}"/><path d="${ticks}" stroke-width="${r1(w * 0.6)}"/><path d="M${pt(cx, cy, r * 0.6, -2.2)}L${pt(cx, cy, r * 0.6, 0.9)}"/><circle cx="${r1(cx + r * 0.12)}" cy="${r1(cy - r * 0.14)}" r="${r1(r * 0.34)}"/><circle cx="${cx}" cy="${r1(cy - r - r * 0.16)}" r="${r1(r * 0.14)}"/></g><circle cx="${cx}" cy="${cy}" r="${r1(r * 0.1)}" fill="${c}"/>`;
}

const ARC_SEAL = (cx: number, cy: number, r: number) => `<path d="${blob(cx, cy, r, 16, 0.08)}" fill="#8f2d3c"/><circle cx="${cx}" cy="${cy}" r="${r1(r * 0.72)}" fill="none" stroke="#000" stroke-opacity="0.3" stroke-width="${r1(r * 0.07)}"/>${star(cx, cy, r * 0.5, 7, 0.45, 'fill="#000" fill-opacity="0.3"')}`;

const INVOCATION = svg(
  240,
  240,
  (() => {
    const c = 120;
    let ticks = '';
    for (let i = 0; i < 72; i++) ticks += `M${pt(c, c, 100, (i * Math.PI) / 36)}L${pt(c, c, i % 6 === 0 ? 111 : 106, (i * Math.PI) / 36)}`;
    const v = Array.from({ length: 7 }, (_, i) => pt(c, c, 86, -Math.PI / 2 + (i * 2 * Math.PI) / 7));
    let hepta = `M${v[0]}`;
    for (let k = 1; k <= 7; k++) hepta += `L${v[(k * 3) % 7]}`;
    const dots = Array.from({ length: 7 }, (_, i) => {
      const [x, y] = pt(c, c, 48, -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / 7).split(' ');
      return `<circle cx="${x}" cy="${y}" r="1.8" fill="{1}"/>`;
    }).join('');
    return `<g stroke="{1}" fill="none"><circle cx="${c}" cy="${c}" r="112" stroke-width="1.4"/><circle cx="${c}" cy="${c}" r="100" stroke-width="1"/><path d="${ticks}" stroke-width="0.8"/><circle cx="${c}" cy="${c}" r="70" stroke-width="0.8"/><circle cx="${c}" cy="${c}" r="28" stroke-width="1"/></g><path d="${hepta}" stroke="{2}" stroke-width="1.3" fill="none"/>${v.map((p) => `<circle cx="${p.split(' ')[0]}" cy="${p.split(' ')[1]}" r="4" fill="{bg}" stroke="{1}" stroke-width="1"/>`).join('')}${dots}${sparkle(c, c, 10, 'fill="{1}"')}`;
  })(),
);

const ARCANES: DecorTheme = {
  id: 'academie-arcanes',
  name: 'Académie des Arcanes',
  icon: '🔮',
  description: 'Une école de magie imaginaire : bibliothèque de grimoires à minuit, constellations, bougies, alambics, encre qui s’anime et sceaux de cire.',
  fonts: { ui: "'Crimson Pro', Georgia, serif", accent: "'IM Fell English', 'Crimson Pro', Georgia, serif", google: ['IM+Fell+English:ital@0;1', 'Crimson+Pro:wght@400;500;600'] },
  radius: { sm: 3, md: 5, lg: 8, bubble: 6 },
  light: { bg: '#f3ead3', bgSidebar: '#ebdfc2', surface: '#f8f1df', surface2: '#eee4cb', border: '#dccca5', borderStrong: '#c5af7e', text: '#33261b', text2: '#4a3a2b', text3: '#5a4937', userBubble: '#ece0c3', assistantBubble: '#faf4e4', codeBg: '#ebe0c6', accent: '#4c3a73', accentContrast: '#ffffff', deco: ['#b08d33', '#4c3a73', '#2f6e54'] },
  dark: { bg: '#17122b', bgSidebar: '#120e23', surface: '#241b3e', surface2: '#1e1735', border: '#362a58', borderStrong: '#4a3a75', text: '#efe3c4', text2: '#d9cba8', text3: '#bdaf8e', userBubble: '#33243f', assistantBubble: '#20183a', codeBg: '#100c1f', accent: '#d8a93f', accentContrast: '#17122b', deco: ['#d8a93f', '#b9c4da', '#3f8e6b'] },
  decor: {
    pattern: svg(120, 120, `${sparkle(24, 26, 5, 'fill="{t}"')}${sparkle(90, 86, 3.5, 'fill="{t}"')}<circle cx="80" cy="30" r="1.2" fill="{t}"/><circle cx="30" cy="90" r="1" fill="{t}"/>`),
    patternSize: 120,
    patternOpacity: 0.035,
    cornerTop: svg(120, 120, astrolabe(46, 50, 30, '{2}')),
    cornerBottom: svg(120, 120, `<path d="M4 0V116H116" stroke="{1}" stroke-width="1.4" fill="none"/>`),
    header: svg(48, 12, `${sparkle(12, 6, 4, 'fill="{2}"')}<circle cx="30" cy="6" r="1" fill="{2}"/><path d="M40 3.2A3.2 3.2 0 1 0 40 8.8A2.4 2.4 0 1 1 40 3.2Z" fill="{1}"/>`),
    headerHeight: 10,
    bullet: svg(32, 32, astrolabe(16, 17, 11, '{2}', 1.4)),
  },
  // Musique d'ambiance (magie érudite) : public/themes/academie-arcanes/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    scene: {
      dark: [
        { slot: 'topwide', svg: constellations(), opacity: 0.12 },
        { slot: 'side', svg: shelves(), opacity: 0.07, mirror: true, dense: true },
        { slot: 'bottom', svg: candlesAndVial(), opacity: 0.12 },
      ],
      light: [
        { slot: 'full', svg: alchemy(), opacity: 0.06 },
        { slot: 'full', svg: marginNotes(), opacity: 0.05, dense: true },
      ],
    },
    // Fond illustré plein cadre : bibliothèque à minuit le soir / cabinet d'alchimiste le jour (remplace les couches `scene`, gardées en repli).
    sceneArt: { dark: arcanesNight, light: arcanesDay },
    particles: [
      // Poussières magiques dorées qui flottent.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="4" fill="{1}" opacity="0.14"/><circle cx="12" cy="12" r="1.4" fill="{1}"/>`), count: 13, size: 11, anim: 'g-drift', dur: 17, opacity: 0.5 },
    ],
    thumb: svg(
      160,
      92,
      `<rect width="160" height="92" fill="#17122b"/><path d="M50 18L80 10L110 20" stroke="#b9c4da" stroke-width="0.7" fill="none"/>${(
        [
          [50, 18],
          [80, 10],
          [110, 20],
        ] as [number, number][]
      )
        .map(([x, y]) => sparkle(x, y, 3.2, 'fill="#b9c4da"'))
        .join('')}<path d="M80 40C66 34 46 34 32 40V78C46 72 66 72 80 78Z" fill="#efe3c4"/><path d="M80 40C94 34 114 34 128 40V78C114 72 94 72 80 78Z" fill="#e6d7b1"/><path d="M80 40V78" stroke="#8a7a5a" stroke-width="0.8"/><path d="M40 48H72M40 54H70M40 60H72M88 48H120M88 54H116M88 60H120" stroke="#4c3a73" stroke-width="0.7" opacity="0.6"/><circle cx="116" cy="70" r="5" fill="#8f2d3c"/><rect x="12" y="62" width="7" height="22" rx="1" fill="#efe3c4" opacity="0.9"/><path d="M15.5 52Q19 57 15.5 61Q12 57 15.5 52Z" fill="#d8a93f"/><circle cx="15.5" cy="57" r="7" fill="#d8a93f" opacity="0.25"/>`,
    ),
    parts: {
      send: svg(40, 40, astrolabe(20, 21, 12, '{s}', 1.4)),
      'send-hover': svg(56, 56, `${sparkle(10, 14, 4, 'fill="{1}"')}${sparkle(46, 12, 3.4, 'fill="{1}"')}${sparkle(48, 44, 3.8, 'fill="{1}"')}`),
      'typing-lead': svg(24, 24, `<path d="M3 21L12 12C15 7 20 3.5 22 2C21 6 18 11 13.5 14Z" fill="{t}" opacity="0.85"/><path d="M3 21L14 10" stroke="{t}" stroke-width="0.8"/>`),
      'typing-1': svg(14, 16, `<path d="M2 12C3 4 8 2 9 6C10 10 5 12 4 9C3 6 8 3 12 6" stroke="{t}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`),
      'typing-2': svg(14, 16, `<path d="M2 4Q7 2 7 8Q7 14 12 12M4 9H11" stroke="{t}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`),
      'typing-3': svg(14, 16, `<path d="M3 13L6 3L9 13M4 9H8M11 4V13" stroke="{t}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="1" y="0" width="8" height="100" rx="1" fill="{1}"/><path d="M1 5H5M1 10H4M1 15H5M1 20H4M1 25H6.5M1 30H4M1 35H5M1 40H4M1 45H5M1 50H6.5M1 55H4M1 60H5M1 65H4M1 70H5M1 75H6.5M1 80H4M1 85H5M1 90H4M1 95H5" stroke="{bg}" stroke-opacity="0.6" stroke-width="0.5"/>`, NONE),
      frieze: svg(140, 14, `<path d="M0 7H56M84 7H140" stroke="{1}" stroke-width="0.7"/>${sparkle(46, 7, 3, 'fill="{2}"')}${sparkle(94, 7, 3, 'fill="{2}"')}<path d="M72 2.6A4.6 4.6 0 1 0 72 11.4A3.5 3.5 0 1 1 72 2.6Z" fill="{1}"/>`),
      'user-badge': svg(24, 24, ARC_SEAL(12, 12, 10)),
      clasp: svg(8, 14, `<rect x="0.5" y="2" width="7" height="10" rx="1.5" fill="{1}"/><rect x="2.5" y="5" width="3" height="4" rx="0.8" fill="{bg}" opacity="0.6"/>`),
      inkwell: svg(28, 28, `<path d="M5 26V16Q5 12 9 12H19Q23 12 23 16V26Z" fill="{t}" opacity="0.8"/><path d="M10 12V9H18V12" stroke="{t}" stroke-width="1.4" fill="none"/><path d="M15 11C18 6 22 3 26 1C24 5 21 8 17 11Z" fill="{1}"/>`),
    },
    colors: { light: { ink: '#4c3a73', wax: '#8f2d3c', brass: '#b08d33' }, dark: { ink: '#9c8ad6', wax: '#a3364a', brass: '#d8a93f' } },
    empty: { art: INVOCATION, title: 'L’Académie vous écoute' },
  },
};

// ═══════════════════════════════════ 5. L'ODYSSÉE ═══════════════════════════════════

const ODYSSEE: DecorTheme = {
  id: 'odyssee',
  name: "L'Odyssée",
  icon: '⛵',
  description:
    "L'épopée d'Ulysse en mer Égée : galère antique, sirènes ailées et temples doriques, céramique à figures rouges — grecques (méandre), amphores et colonnes.",
  fonts: { ui: "'Spectral', Georgia, serif", accent: "'Cinzel', 'Trajan Pro', Georgia, serif", google: ['Cinzel:wght@500;700', 'Spectral:wght@400;500;600'] },
  radius: { sm: 3, md: 5, lg: 8, bubble: 6 },
  light: { bg: '#f2e9d4', bgSidebar: '#eadfc4', surface: '#f8f1df', surface2: '#efe6cf', border: '#ddcfa8', borderStrong: '#c6b483', text: '#2a3f46', text2: '#3f565d', text3: '#546a71', userBubble: '#d8e8ea', assistantBubble: '#f8f1df', codeBg: '#ece2c8', accent: '#1e6d84', accentContrast: '#ffffff', deco: ['#b8863a', '#1e6d84', '#b4471f'] },
  dark: { bg: '#0e2436', bgSidebar: '#0a1a2a', surface: '#163247', surface2: '#122a3c', border: '#244b60', borderStrong: '#356178', text: '#eef1e8', text2: '#d3ddd2', text3: '#b4c2c0', userBubble: '#243246', assistantBubble: '#13233a', codeBg: '#081621', accent: '#d8b25a', accentContrast: '#0e2436', deco: ['#d8b25a', '#5ab0cf', '#d2693a'] },
  decor: {
    // Petit motif de grecque (méandre) répété, très discret.
    pattern: svg(120, 120, `<g fill="none" stroke="{1}" stroke-width="1.3" stroke-linecap="square"><path d="M14 44h12V24h26v20H40V32h8M74 100h12V80h26v20h-12V88h8"/></g>`),
    patternSize: 120,
    patternOpacity: 0.05,
    cornerTop: svg(120, 120, `<path d="M4 116V20Q4 4 20 4H116" stroke="{1}" stroke-width="1.4" fill="none"/><path d="${spiral(34, 34, 11, 1.2, 1)}" stroke="{1}" stroke-width="1.2" fill="none"/>`),
    cornerBottom: svg(120, 120, `<path d="M4 0V100Q4 116 20 116H116" stroke="{1}" stroke-width="1.4" fill="none"/>`),
    header: svg(60, 12, `<path d="M0 6H24M36 6H60" stroke="{1}" stroke-width="1.1"/><path d="M30 2 34 6 30 10 26 6Z" fill="{1}"/>`),
    headerHeight: 10,
    bullet: svg(32, 32, `${star(16, 16, 11, 8, 0.5, 'fill="{1}"')}<circle cx="16" cy="16" r="4" fill="{bg}"/><circle cx="16" cy="16" r="2.4" fill="{1}"/>`),
    gradient: 'radial-gradient(ellipse at 85% 8%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 55%), radial-gradient(ellipse at 10% 100%, color-mix(in srgb, var(--accent) 7%, transparent), transparent 50%)',
  },
  // Musique d'ambiance (Grèce antique, odyssée) : public/themes/odyssee/ambient.mp3
  ambient: { volume: 0.2 },
  grand: {
    // Fond illustré plein cadre : la galère sur la mer vineuse le soir / la mer Égée en plein jour.
    scene: { light: [], dark: [] },
    sceneArt: { dark: odysseeNight, light: odysseeDay },
    particles: [
      // Embruns dorés / éclats de lumière qui dérivent.
      { svg: svg(24, 24, `<circle cx="12" cy="12" r="4" fill="{1}" opacity="0.14"/><circle cx="12" cy="12" r="1.4" fill="{1}"/>`), count: 12, size: 11, anim: 'g-drift', dur: 17, opacity: 0.5 },
    ],
    thumb: odysseeNight,
    parts: {
      send: svg(40, 40, `<path d="M10 8V32L30 20Z" fill="{s}"/><path d="M10 20H30" stroke="{s}" stroke-width="2"/>`),
      'send-hover': svg(56, 56, `<circle cx="28" cy="28" r="18" fill="{1}" opacity="0.3"/>`),
      'typing-1': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{1}"/>`),
      'typing-2': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{2}"/>`),
      'typing-3': svg(20, 20, `<circle cx="10" cy="10" r="3" fill="{3}"/>`),
      'scroll-thumb': svg(10, 100, `<rect x="2" y="0" width="6" height="100" rx="3" fill="{1}"/>`, NONE),
      'scroll-cap': svg(10, 10, `<circle cx="5" cy="5" r="3" fill="{1}"/>`),
    },
    colors: { light: { bronze: '#b8863a', azure: '#1e6d84', clay: '#b4471f' }, dark: { bronze: '#d8b25a', azure: '#5ab0cf', clay: '#d2693a' } },
    empty: { art: '', title: "L'Odyssée", subtitle: 'La mer vineuse' },
  },
};

/** Les grands thèmes de la collection, dans l'ordre du sélecteur. */
export const GRAND_THEMES: DecorTheme[] = [ROI_SOLEIL, TERRES, VOYAGES, ARCANES, ODYSSEE];
