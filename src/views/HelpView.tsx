/**
 * Aide de DACS (#/aide) : recherche, 12 articles en 3 rubriques, article sélectionné à droite.
 * Les textes sont en français (clés de traduction) et passent par useT() ; l'anglais est dans
 * src/i18n/en.ts. L'aide suit la langue de l'interface (Réglages → Comportement).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { useT } from '../i18n';
import { startOnboardingTour } from '../help/OnboardingTour';
import { modKey } from '../lib/util';
import { useStore } from '../store/store';

type Block = { p: string } | { list: string[] } | { keys: [string, string][] };
interface Article {
  id: string;
  section: 'start' | 'features' | 'practice';
  icon: string;
  title: string;
  body: Block[];
}

const SECTIONS: { id: Article['section']; label: string }[] = [
  { id: 'start', label: 'Prise en main' },
  { id: 'features', label: 'Fonctionnalités' },
  { id: 'practice', label: 'Pratique' },
];

const ARTICLES: Article[] = [
  {
    id: 'bienvenue',
    section: 'start',
    icon: 'sparkle',
    title: 'Bienvenue dans DACS',
    body: [
      { p: 'DACS (Digital AI Chat Studio) réunit dans une seule interface vos modèles d’IA locaux et vos fournisseurs en ligne, pour discuter, générer des images et organiser vos projets.' },
      { p: 'Tout reste dans votre navigateur : conversations, images, réglages et clés API ne sont envoyés qu’au fournisseur que vous choisissez, jamais à un serveur intermédiaire.' },
      { p: 'Sans rien configurer, le mode démo permet déjà d’essayer l’interface. Branchez ensuite Ollama ou une clé API pour utiliser de vrais modèles.' },
    ],
  },
  {
    id: 'brancher',
    section: 'start',
    icon: 'plug',
    title: 'Brancher un modèle',
    body: [
      { p: 'L’assistant de configuration (Réglages → Assistant de configuration) vous guide pas à pas : Ollama, ComfyUI pour les images, puis vos clés API.' },
      { list: ['Ollama : installez-le, puis indiquez son adresse (par défaut http://localhost:11434) et cochez les modèles à utiliser.', 'Fournisseurs en ligne (OpenAI, Anthropic, Gemini…) : collez votre clé dans Réglages → Fournisseurs, puis cliquez sur « Tester ».', 'Images : ComfyUI, Automatic1111, GPT-Image ou Flux s’ajoutent au même endroit.'] },
      { p: 'Un voyant indique l’état de chaque fournisseur. Vos clés restent enregistrées uniquement dans ce navigateur.' },
    ],
  },
  {
    id: 'premiere-conversation',
    section: 'start',
    icon: 'chat',
    title: 'Votre première conversation',
    body: [
      { p: 'Cliquez sur « Nouvelle conversation », écrivez votre message en bas puis envoyez-le avec Entrée (Maj+Entrée pour aller à la ligne, réglable dans Comportement).' },
      { list: ['Pendant la réponse, le bouton carré ou la touche Échap arrête la génération.', 'Sous chaque message : copier, modifier et renvoyer, régénérer ou exporter.', 'Le trombone ajoute des fichiers (PDF, Word, texte, images pour les modèles qui voient).'] },
      { p: 'Les conversations s’enregistrent automatiquement et se rangent dans la barre latérale, où vous pouvez les épingler, les classer en dossiers et les rechercher.' },
    ],
  },
  {
    id: 'modele-parametres',
    section: 'start',
    icon: 'sliders',
    title: 'Choisir un modèle et ses paramètres',
    body: [
      { p: 'Le nom du modèle, en haut de la conversation, ouvre le sélecteur : modèles locaux, gratuits en ligne et payants y sont regroupés, avec leurs capacités.' },
      { p: 'Le panneau des paramètres (icône de réglages en haut à droite) ajuste la créativité (température), la longueur maximale des réponses, le prompt système et la mémoire de la conversation.' },
      { p: 'Le plafond de tokens s’adapte automatiquement au fournisseur choisi ; une valeur trop haute est ramenée à la limite autorisée.' },
    ],
  },
  {
    id: 'skills',
    section: 'features',
    icon: 'skill',
    title: 'Skills : des experts réutilisables',
    body: [
      { p: 'Un skill est un rôle d’expert enregistré (scénariste, relecteur de code, traducteur…) : ses instructions configurent l’assistant pour une tâche précise.' },
      { list: ['Activez un skill avec le sélecteur « Skill » à côté du modèle, ou tapez « / » dans la saisie.', 'Créez, modifiez et rangez vos skills par domaine dans la vue Skills.', 'Importez ou exportez des fichiers SKILL.md et des archives .zip, avec leurs fichiers de référence.', 'Chaque skill a une version et un historique des changements.'] },
    ],
  },
  {
    id: 'images',
    section: 'features',
    icon: 'image',
    title: 'Générer des images',
    body: [
      { p: 'Le panneau Image réunit le prompt, le prompt négatif, la taille, le nombre d’images, la graine (seed) et les réglages propres à chaque moteur.' },
      { p: 'Les images de référence gardent un personnage ou un style d’une image à l’autre. Sous chaque image, des actions permettent de la réutiliser comme référence, de reprendre ses réglages, de l’envoyer dans le chat ou de la télécharger.' },
    ],
  },
  {
    id: 'galerie',
    section: 'features',
    icon: 'folder',
    title: 'Organiser la galerie',
    body: [
      { p: 'La galerie est un vrai outil de projet : dossiers et sous-dossiers, noms de scènes, tags, ordre storyboard par glisser-déposer et recherche dans tous les dossiers.' },
      { list: ['Sélectionnez plusieurs images (case, Ctrl+clic, Maj+clic) pour les déplacer, les taguer, les exporter ou les supprimer ensemble.', 'Une image peut recevoir des vidéos : un badge ▶ les signale et ouvre le lecteur.', 'Exportez tout, un dossier ou la sélection dans une archive .zip, réimportable sans perte.'] },
    ],
  },
  {
    id: 'studio',
    section: 'features',
    icon: 'wand',
    title: 'Le Studio de prompts',
    body: [
      { p: 'Décrivez une idée en quelques mots : un modèle de chat rédige un prompt d’image détaillé, que vous affinez version après version.' },
      { p: 'Chaque version peut générer ses images ; les paires prompt + image réussies se sauvegardent avec leur graine pour être retrouvées plus tard.' },
    ],
  },
  {
    id: 'comparer',
    section: 'features',
    icon: 'columns',
    title: 'Comparer des modèles',
    body: [
      { p: 'La vue « Comparer des modèles » envoie le même message à plusieurs modèles en même temps et affiche leurs réponses côte à côte.' },
      { p: 'C’est le moyen le plus simple de choisir le bon modèle pour une tâche : qualité, style, vitesse et coût se comparent d’un coup d’œil.' },
    ],
  },
  {
    id: 'apparence',
    section: 'practice',
    icon: 'palette',
    title: 'Thèmes et apparence',
    body: [
      { p: 'Dans Réglages → Apparence, choisissez un thème décoratif, le mode clair, sombre ou système, la taille du texte et la largeur du fil de discussion.' },
      { p: 'L’interrupteur « Décorations » coupe les ornements pour un affichage plus sobre. Les animations s’arrêtent si votre appareil demande de réduire les mouvements.' },
    ],
  },
  {
    id: 'donnees',
    section: 'practice',
    icon: 'database',
    title: 'Sauvegarder vos données',
    body: [
      { p: 'Le navigateur garde vos données séparément pour chaque adresse : ouvrez toujours DACS à la même adresse (même port) pour retrouver vos conversations et vos images.' },
      { list: ['Réglages → Données : exportez la configuration (sans les clés API par défaut) ou une sauvegarde complète en .zip.', 'Galerie : « Exporter » crée une archive de vos images, vidéos et dossiers.', 'L’indicateur de stockage prévient avant que l’espace ne manque.'] },
    ],
  },
  {
    id: 'raccourcis',
    section: 'practice',
    icon: 'keyboard',
    title: 'Raccourcis et astuces',
    body: [
      { keys: [
        [`${modKey}+⇧+O`, 'Nouvelle conversation'],
        [`${modKey}+K`, 'Rechercher dans les conversations'],
        [`${modKey}+M`, 'Changer de modèle'],
        [`${modKey}+B`, 'Afficher / masquer la barre latérale'],
        [`${modKey}+,`, 'Ouvrir les réglages'],
        ['Échap', 'Arrêter la génération / fermer'],
        ['/', 'Skills et prompts dans la saisie'],
      ] },
      { p: 'La liste complète des raccourcis se trouve dans Réglages → Avancé.' },
    ],
  },
];

/** Texte comparable : minuscules, sans accents. */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function HelpView() {
  const t = useT();
  const s = useStore();
  const [q, setQ] = useState('');
  /** Article demandé par l'adresse (#/aide/<article>, ex. depuis une infobulle « En savoir plus »). */
  const fromHash = () => {
    const id = location.hash.match(/^#\/aide\/([\w-]+)/)?.[1];
    return id && ARTICLES.some((a) => a.id === id) ? id : null;
  };
  const [current, setCurrent] = useState(() => fromHash() || ARTICLES[0].id);
  useEffect(() => {
    const on = () => {
      const id = fromHash();
      if (id) {
        setCurrent(id);
        setQ('');
      }
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const listRef = useRef<HTMLDivElement>(null);

  // Texte de chaque article dans la langue affichée (la recherche porte sur le titre et le contenu)
  const searchable = useMemo(
    () =>
      ARTICLES.map((a) => ({
        a,
        text: norm(
          [
            t(a.title),
            ...a.body.flatMap((b) => ('p' in b ? [t(b.p)] : 'list' in b ? b.list.map((x) => t(x)) : b.keys.map(([k, l]) => `${k} ${t(l)}`))),
          ].join(' '),
        ),
      })),
    [t],
  );
  const words = norm(q).split(/\s+/).filter(Boolean);
  const shown = searchable.filter(({ text }) => words.every((w) => text.includes(w))).map(({ a }) => a);
  const article = shown.find((a) => a.id === current) || shown[0] || null;

  /** Flèches haut / bas dans la liste. */
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const i = shown.findIndex((a) => a.id === article?.id);
    const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (!next) return;
    setCurrent(next.id);
    listRef.current?.querySelector<HTMLButtonElement>(`[data-article="${next.id}"]`)?.focus();
  };

  return (
    <div className="main-col">
      <header className="header bordered">
        {!s.sidebarOpen && (
          <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
            <Icon name="sidebar" />
          </button>
        )}
        <Icon name="help" />
        <span className="header-title">{t('Aide')}</span>
      </header>
      <div className="help-layout">
        <aside className="help-list" aria-label={t('Articles d’aide')}>
          <div className="search-box" style={{ margin: '10px 12px 8px' }}>
            <Icon name="search" size={15} />
            <input className="input" type="search" placeholder={t('Rechercher dans l’aide…')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Rechercher dans l’aide')} data-field="help-search" />
          </div>
          {q.trim() && (
            <div className="hint" role="status" style={{ padding: '0 14px 6px' }}>
              {t('{n} article(s) trouvé(s)', { n: shown.length })}
            </div>
          )}
          <div className="help-groups" ref={listRef} onKeyDown={onListKey}>
            {SECTIONS.map((sec) => {
              const items = shown.filter((a) => a.section === sec.id);
              if (!items.length) return null;
              return (
                <div key={sec.id} className="help-group" role="group" aria-labelledby={`help-sec-${sec.id}`}>
                  <div className="help-group-title" id={`help-sec-${sec.id}`}>
                    {t(sec.label)}
                  </div>
                  {items.map((a) => (
                    <button key={a.id} type="button" className={`help-item ${article?.id === a.id ? 'on' : ''}`} aria-current={article?.id === a.id ? 'page' : undefined} onClick={() => setCurrent(a.id)} data-article={a.id}>
                      <Icon name={a.icon} size={16} />
                      <span className="grow">{t(a.title)}</span>
                    </button>
                  ))}
                </div>
              );
            })}
            {!shown.length && <div className="hint" style={{ padding: '6px 14px' }}>{t('Aucun article ne correspond à cette recherche.')}</div>}
          </div>
          <div className="help-foot">
            <button type="button" className="btn small block" data-action="help-tour" aria-describedby="help-tour-hint" onClick={startOnboardingTour}>
              <Icon name="refresh" size={14} /> {t('Revoir la visite guidée')}
            </button>
            <div className="hint" id="help-tour-hint">
              {t('Un tour rapide de l’interface en 7 étapes')}
            </div>
          </div>
        </aside>
        <section className="help-article" aria-live="polite">
          {article ? (
            <article data-help-article={article.id}>
              <div className="help-article-section">{t(SECTIONS.find((x) => x.id === article.section)!.label)}</div>
              <h2>
                <Icon name={article.icon} size={22} /> {t(article.title)}
              </h2>
              {article.body.map((b, i) =>
                'p' in b ? (
                  <p key={i}>{t(b.p)}</p>
                ) : 'list' in b ? (
                  <ul key={i}>
                    {b.list.map((x) => (
                      <li key={x}>{t(x)}</li>
                    ))}
                  </ul>
                ) : (
                  <table key={i} className="help-keys">
                    <tbody>
                      {b.keys.map(([k, l]) => (
                        <tr key={k}>
                          <td>
                            <kbd className="kbd">{k === 'Échap' ? t('Échap') : k}</kbd>
                          </td>
                          <td>{t(l)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ),
              )}
            </article>
          ) : (
            <div className="hint">{t('Aucun article ne correspond à cette recherche.')}</div>
          )}
        </section>
      </div>
    </div>
  );
}
