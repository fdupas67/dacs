/**
 * Studio de prompts, volet vidéo : un modèle de chat écrit un prompt adapté à la grammaire du modèle
 * de génération vidéo choisi (Wan 3.0, HappyWan, Seedance 2.5, MiniMax H3, Kling 4, LTX-2.5).
 * Chaque modèle a ses règles (formule, plans chronométrés, références, son, prompt négatif) ;
 * ce module les décrit et construit les instructions envoyées au modèle de chat. La réponse est lue
 * par parseStudioReply (même format JSON que pour les images).
 */

export type VideoModelId = 'wan3' | 'happywan' | 'seedance25' | 'minimax-h3' | 'kling4' | 'ltx25';

/** Ce que reçoit le modèle vidéo en plus du prompt. */
export type VideoInputMode = 'text' | 'image' | 'refs';

export type VideoAudioMode = 'none' | 'ambient' | 'dialogue';

export interface VideoModelSpec {
  id: VideoModelId;
  label: string;
  /** Durée par génération (secondes) : bornes indicatives et valeur proposée. */
  minDuration: number;
  maxDuration: number;
  defaultDuration: number;
  /** Nombre de références recommandé / accepté (images). */
  maxRefs: number;
  /** Champ de prompt négatif utile pour ce modèle ? */
  negative: boolean;
  /** Le modèle produit du son dans la même passe ? */
  audio: boolean;
  /** Comment citer une référence dans le prompt. */
  refSyntax: string;
  /** Longueur maximale du prompt (caractères), 0 = non documentée. */
  maxChars: number;
  /** Règles d'écriture propres au modèle (envoyées au modèle de chat). */
  guide: string;
}

export const VIDEO_MODELS: Record<VideoModelId, VideoModelSpec> = {
  happywan: {
    id: 'happywan',
    label: 'HappyWan (Reference to Video)',
    minDuration: 2,
    maxDuration: 15,
    defaultDuration: 10,
    maxRefs: 5,
    negative: false,
    audio: true,
    refSyntax: '@Image1, @Image2… (jusqu’à 5 images ; vidéos @Video1/2 et audio @Audio1/2 possibles)',
    maxChars: 0,
    guide:
      "HappyWan (Alibaba, nœud « Reference to Video »). Donne d'abord, en tête, UNE ligne par référence avec son rôle précis (« @Image1 = identité et apparence du personnage principal », « @Image2 = décor »…). " +
      "Structure du prompt, dans cet ordre : (1) lignes de références ; (2) « Style: » une phrase de style visuel verrouillé ; (3) des blocs « [Shot n · t–t s] » (valeur de plan, mouvement de caméra, UNE action simple et lisible, lumière) enchaînés par des coupes franches, sans fondu ni mouvement flou ; (4) « Staging lock: » positions relatives, côté écran, échelle des personnages et objets qui ne doivent pas bouger d'un plan à l'autre ; (5) « Locks: » apparences à ne pas modifier (couleurs, accessoires, proportions, texture) ; (6) « Audio design: » ambiances, bruitages et musique éventuelle ; (7) « Negative constraints: » courte liste de ce qu'on ne doit pas voir (texte à l'écran, personnage supplémentaire, changement de couleur…). " +
      "Le négatif est donc DANS le prompt : laisse negative_prompt vide. Si la séquence prolonge la précédente, indique que le plan 1 part de la pose exacte de la dernière image de la séquence précédente, fournie en dernière référence (last_frame). Un plan = une action ; ne décris pas la même action deux fois.",
  },
  wan3: {
    id: 'wan3',
    label: 'Wan 3.0 (Alibaba)',
    minDuration: 2,
    maxDuration: 15,
    defaultDuration: 8,
    maxRefs: 5,
    negative: true,
    audio: true,
    refSyntax: 'Image 1, Image 2… (références, mode R2V)',
    maxChars: 5000,
    guide:
      "Wan (Alibaba) : le modèle planifie avant de générer (Thinking Mode) et a besoin de battements concrets. Découpe le prompt en battements chronométrés : « [0-3s] la scène s'installe… », « [3-5s] le sujet amorce l'action, la caméra commence son mouvement… », « [5-8s] résolution, tenue du cadre final… ». Un battement = une action. " +
      "Ajoute une courte ligne « Son : … » (ambiance, bruitages, voix) pour piloter la piste audio native. En image-vers-vidéo, ne redécris pas l'image de départ : décris ce qui change. En mode références, donne un rôle à chaque image (identité, style, décor) et garde les mêmes descripteurs de personnage d'un plan à l'autre. Une transition de scène (démarrer dans un lieu, finir dans un autre) est possible : décris-la comme un battement. " +
      "Prompt négatif : cible précisément l'échec redouté (« no glowing plants, no warped hands, no text ») plutôt qu'une liste générique. Reste sous 5000 caractères.",
  },
  seedance25: {
    id: 'seedance25',
    label: 'Seedance 2.5 (ByteDance)',
    minDuration: 4,
    maxDuration: 30,
    defaultDuration: 10,
    maxRefs: 5,
    negative: false,
    audio: true,
    refSyntax: '@Image 1, @Image 2, @Video 1, @Audio 1',
    maxChars: 0,
    guide:
      "Seedance 2.5 (ByteDance) : formule officielle à 6 champs, en gardant seulement les utiles : Sujet + Action/Événement + Décor/Environnement + Style visuel + Travail de caméra + Son. Pose chaque action UNE fois, clairement, sans la reformuler. " +
      "Références : n'en charge pas plus de 4 à 5, chacune avec un rôle distinct et cité par balise (« @Image 1 = identité du personnage », « @Image 2 = style », « @Video 1 = rythme de montage », « @Audio 1 = piste sonore »). " +
      "Au-delà d'un seul plan, structure en battements chronométrés à la seconde (« 0-5s : mise en place… », « 5-10s : développement… ») — mise en place, développement, tournant, résolution — et non une longue phrase unique. Le son natif se décrit dans le prompt. Pas de prompt négatif : laisse negative_prompt vide et formule en positif ce qui doit rester stable.",
  },
  'minimax-h3': {
    id: 'minimax-h3',
    label: 'MiniMax H3 (Hailuo 3)',
    minDuration: 5,
    maxDuration: 15,
    defaultDuration: 10,
    maxRefs: 9,
    negative: false,
    audio: true,
    refSyntax: '<Picture 1>, <Picture 2>… (une référence par rôle)',
    maxChars: 7000,
    guide:
      "MiniMax H3 / Hailuo 3 : tout en anglais naturel, SANS les crochets de commandes de caméra de Hailuo 02 (« [Push in] » est ignoré) : le mouvement de caméra s'écrit en phrase (« slow tracking shot following the dog from the side »). " +
      "Ordre conseillé : sujet et identité → scène et moment → action dans l'ordre chronologique → cadrage et mouvement de caméra → lumière et style visuel → audio, dialogue et timing → références. " +
      "Précise TOUJOURS la caméra : sinon le modèle improvise et peut couper de lui-même en 5 secondes. Références : groupe-les par rôle sans chevauchement (identité/costume, mouvement de caméra, voix et timing). " +
      "Pour plusieurs plans : « [Shot 1] … », « [Shot 2] … » ; un timecode précis n'est nécessaire qu'à partir du deuxième plan. Pas de prompt négatif : laisse negative_prompt vide. Reste sous environ 7000 caractères.",
  },
  kling4: {
    id: 'kling4',
    label: 'Kling 4 (Kuaishou)',
    minDuration: 3,
    maxDuration: 15,
    defaultDuration: 10,
    maxRefs: 4,
    negative: true,
    audio: true,
    refSyntax: 'Element 1, Element 2… (personnages/objets verrouillés) ou image de début / de fin',
    maxChars: 0,
    guide:
      "Kling (Kuaishou) : formule à 5 éléments — [Mouvement de caméra] + [Sujet et physique de l'action] + [Environnement et lumière] + [Texture et détails] + [Son / émotion]. Écris les commandes de caméra dans des phrases séparées et clairement identifiées, et lie toujours le mouvement au sujet (« camera slowly pushes in on her face as she turns toward the window »). " +
      "Vocabulaire caméra : push-in / pull-out (dolly), pan left/right, tilt, tracking shot, orbit, static, Dutch tilt. Ne mélange jamais deux demandes contradictoires (zoom extrême et plan large dans la même phrase). " +
      "Plusieurs plans (Multi-Shot) : pose d'abord le décor général, puis chaque plan avec durée, taille de plan, perspective, contenu narratif et mouvement de caméra. Cohérence de personnage : cite les Elements (« Element 1 = la robote ») et répète les mêmes descripteurs de tenue et d'accessoires. " +
      "Prompt négatif utile contre les artefacts de mouvement, adapté au sujet (ex. « motion blur, face distortion, warping, morphing, inconsistent physics, floating objects, extra limbs, background shifting »).",
  },
  ltx25: {
    id: 'ltx25',
    label: 'LTX-2.5 (Lightricks)',
    minDuration: 2,
    maxDuration: 20,
    defaultDuration: 8,
    maxRefs: 1,
    negative: true,
    audio: true,
    refSyntax: 'pas de balise : l’image de départ est fournie hors prompt (frame 0)',
    maxChars: 0,
    guide:
      "LTX-2.5 (Lightricks, poids ouverts) : UN seul paragraphe fluide en anglais, comme un briefing de plateau, dans cet ordre : le plan (valeur, type), la scène, l'action, la lumière, la caméra, le son. Une action plausible et simple vaut mieux qu'un mouvement chaotique (artefacts). " +
      "Le son est généré dans la même passe : tout ce qui n'est pas décrit est inventé, donc décris l'audio explicitement (ambiances, bruitages, « no music » si besoin). Multishot natif en 2.5 : enchaîne les plans dans le paragraphe (« Cut to… ») en gardant personnage, lieu et lumière identiques. " +
      "En image-vers-vidéo, l'image de départ est fournie hors prompt : décris le mouvement à partir d'elle, sans la redécrire. Texte à l'écran : court, entre guillemets, à vérifier ensuite. Prompt négatif court et optionnel (utile sous ComfyUI).",
  },
};

export const VIDEO_MODEL_ORDER: VideoModelId[] = ['happywan', 'wan3', 'seedance25', 'minimax-h3', 'kling4', 'ltx25'];

export const VIDEO_INPUT_LABELS: Record<VideoInputMode, string> = {
  text: 'Texte seul (text-to-video)',
  image: 'Image de départ (image-to-video)',
  refs: 'Images de référence (personnages, décors)',
};

export const VIDEO_AUDIO_LABELS: Record<VideoAudioMode, string> = {
  none: 'Sans son',
  ambient: 'Ambiances et bruitages',
  dialogue: 'Ambiances, bruitages et dialogues',
};

export const VIDEO_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'] as const;

/** Le modèle vidéo supporte-t-il un prompt négatif séparé ? */
export const videoHasNegative = (id: VideoModelId) => VIDEO_MODELS[id].negative;

/** Cahier des charges d'un prompt vidéo (réglages du Studio). */
export interface VideoBrief {
  model: VideoModelId;
  duration: number;
  /** Nombre de plans (0 = au choix du modèle). */
  shots: number;
  ratio: string;
  audio: VideoAudioMode;
  input: VideoInputMode;
  /** Rôle de chaque référence, dans l'ordre (texte libre de l'utilisateur). */
  refs: string;
}

/** Ramène une durée dans les bornes indicatives du modèle. */
export function clampVideoDuration(id: VideoModelId, d: number): number {
  const m = VIDEO_MODELS[id];
  const n = Math.round(Number.isFinite(d) ? d : m.defaultDuration);
  return Math.min(m.maxDuration, Math.max(m.minDuration, n));
}

/** Instructions système envoyées au modèle de chat pour écrire un prompt vidéo. */
export function videoSystemPrompt(b: VideoBrief, extra: string): string {
  const m = VIDEO_MODELS[b.model];
  const dur = clampVideoDuration(b.model, b.duration);
  const per = b.shots > 0 ? Math.round((dur / b.shots) * 10) / 10 : 0;
  const spec: string[] = [`Durée du clip : ${dur} secondes.`];
  spec.push(
    b.shots > 0
      ? `Découpe en ${b.shots} plan${b.shots > 1 ? 's' : ''} d'environ ${per} s chacun${b.shots > 1 ? ' (coupes franches), avec les repères de temps au format du modèle' : ''}.`
      : 'Nombre de plans libre : choisis ce qui sert le mieux l\'histoire dans cette durée.',
  );
  spec.push(`Format : ${b.ratio}.`);
  if (b.input === 'text') spec.push('Aucune image fournie : décris tout (sujets, décor, style).');
  if (b.input === 'image') spec.push("Une image de départ est fournie comme première image : NE LA REDÉCRIS PAS ; décris le mouvement, l'action et la caméra à partir d'elle, et ce qui doit rester identique.");
  if (b.input === 'refs') {
    spec.push(`Des images de référence sont fournies (maximum conseillé : ${m.maxRefs}). Cite-les avec la syntaxe : ${m.refSyntax}. Donne à chacune un rôle clair.`);
    if (b.refs.trim()) spec.push(`Rôle des références, dans l'ordre : ${b.refs.trim()}`);
  }
  if (m.audio) {
    spec.push(
      b.audio === 'none'
        ? "Son : aucun son demandé (écris « no music, no dialogue » ou l'équivalent du modèle)."
        : b.audio === 'ambient'
          ? 'Son : décris les ambiances et les bruitages ; pas de dialogue ni de musique sauf demande de l\'utilisateur.'
          : "Son : décris ambiances, bruitages ET les répliques entre guillemets, avec qui parle et sur quel ton.",
    );
  }
  return [
    `Tu es un expert en prompts pour la génération de vidéo par IA. Modèle cible : ${m.label}.`,
    `Règles du modèle : ${m.guide}`,
    `Cahier des charges : ${spec.join(' ')}`,
    `Écris le prompt en anglais (vocabulaire de caméra, lumière et action plus fiable), sauf si les consignes de l'utilisateur demandent une autre langue.${m.maxChars ? ` Reste sous ${m.maxChars} caractères.` : ''}`,
    m.negative
      ? 'negative_prompt : courte liste de défauts précis à éviter pour CE clip (pas de liste générique).'
      : 'Ce modèle n\'a pas de champ de prompt négatif : laisse negative_prompt vide.',
    "À chaque message, réponds UNIQUEMENT avec un objet JSON valide, sans texte autour : {\"prompt\": \"…\", \"negative_prompt\": \"…\", \"notes\": \"une phrase en français expliquant tes choix (découpage, références, points à surveiller)\"}. Dans le champ prompt, les retours à la ligne s'écrivent \\n.",
    "Quand l'utilisateur demande une modification (plus lent, caméra plus stable, ajoute un plan…), reprends le DERNIER prompt et applique seulement la modification demandée, en gardant le reste.",
    extra ? `Consignes supplémentaires de l'utilisateur : ${extra}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Raccourcis d'affinage proposés sous un prompt vidéo. */
export const VIDEO_REFINE_PRESETS = [
  'Caméra plus stable',
  'Mouvement plus lent et doux',
  'Plus dynamique',
  'Ajoute un plan de coupe',
  'Un plan de moins',
  'Plus de précisions sur le son',
  'Verrouille mieux les personnages',
  'Action plus simple et lisible',
];
