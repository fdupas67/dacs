/**
 * Storyboard : à partir d'une bibliothèque de référence partagée (Personnages / Lieux / Objets,
 * réutilisable depuis la Galerie ou le disque) et d'un prompt libre décrivant la planche entière
 * (nombre de cases, action, plans), compose automatiquement le prompt final (convention
 * « Image N = Catégorie : Nom », dans l'ordre joint) et génère la planche en un seul appel au
 * fournisseur d'images actif (Images → Fournisseur). Le résultat est ajouté à la Galerie, prêt à
 * être repris dans l'Album BD.
 */
import { useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Lightbox } from '../components/ui';
import { GalleryPanel } from '../components/gallery/GalleryPanel';
import { RefImagesPicker } from '../components/RefImagesPicker';
import { guardStorage } from '../lib/storageMeter';
import { ALL, UNFILED } from '../lib/galleryModel';
import { useT } from '../i18n';
import { uid } from '../lib/util';
import { prepareImageParams } from '../providers/images/sizes';
import { imageAdapterOf } from '../providers/registry';
import type { GalleryImage, ImageParams, RefCategory, RefImage } from '../providers/types';
import { describeError, useStore } from '../store/store';

const CATEGORY_LABEL: Record<RefCategory, string> = { personnage: 'Personnage', lieu: 'Lieu', objet: 'Objet' };

/** Compose le prompt final (références numérotées en tête) et la liste d'ids à joindre, dans l'ordre Personnages → Lieux → Objets. */
function composeStoryboardPrompt(t: (fr: string, vars?: Record<string, string | number>) => string, refImages: Record<string, RefImage>, sb: { personnageIds: string[]; lieuIds: string[]; objetIds: string[]; prompt: string }) {
  const sections: { cat: RefCategory; ids: string[] }[] = [
    { cat: 'personnage', ids: sb.personnageIds },
    { cat: 'lieu', ids: sb.lieuIds },
    { cat: 'objet', ids: sb.objetIds },
  ];
  const lines: string[] = [];
  const refImageIds: string[] = [];
  const personNames: string[] = [];
  const placeNames: string[] = [];
  let n = 1;
  for (const { cat, ids } of sections) {
    for (const id of ids) {
      const r = refImages[id];
      if (!r) continue;
      // Même mot et même numérotation que les vignettes à l'écran (badge « Réf. N »), pour que
      // Franck n'ait jamais à deviner une correspondance entre ce qu'il voit et ce que le modèle reçoit.
      lines.push(`${t('Réf. {n}', { n })} = ${t(CATEGORY_LABEL[cat])} : ${r.name}`);
      refImageIds.push(id);
      if (cat === 'personnage') personNames.push(r.name);
      if (cat === 'lieu') placeNames.push(r.name);
      n++;
    }
  }
  if (!lines.length) return { prompt: sb.prompt, refImageIds: [] };
  // Sans cette consigne explicite, un modèle « reasoning » (Nano Banana Pro) traite volontiers les
  // références comme de simples inspirations plutôt que comme une identité à reproduire à l'identique
  // sur plusieurs cases : on le dit noir sur blanc, comme dans le test manuel qui avait bien fonctionné.
  let lock = '';
  if (personNames.length) lock += t("Garde les visages, coiffures et tenues de {names} strictement identiques dans toutes les cases où ils apparaissent.", { names: personNames.join(', ') }) + ' ';
  if (placeNames.length) lock += t('Garde les décors ({names}) fidèles à leurs images de référence correspondantes, sans les mélanger.', { names: placeNames.join(', ') });
  const header = `${t('Images de référence')} : ${lines.join(', ')}.\n${lock.trim()}\n\n`;
  return { prompt: header + sb.prompt, refImageIds };
}

export function StoryboardView() {
  const t = useT();
  const s = useStore();
  const providers = s.settings.providers.filter((p) => p.kind === 'image' && p.enabled);
  const provider = providers.find((p) => p.id === s.settings.imageProvider) || providers[0];
  const ip = s.settings.imageDefaults;
  const sb = s.settings.storyboard;
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [lastBatch, setLastBatch] = useState<string[]>([]);
  const [zoom, setZoom] = useState<string | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  const totalRefs = sb.personnageIds.length + sb.lieuIds.length + sb.objetIds.length;
  const setPrompt = (v: string) => s.updateSettings((st) => void (st.storyboard.prompt = v));
  const setPersonnages = (ids: string[]) => s.updateSettings((st) => void (st.storyboard.personnageIds = ids));
  const setLieux = (ids: string[]) => s.updateSettings((st) => void (st.storyboard.lieuIds = ids));
  const setObjets = (ids: string[]) => s.updateSettings((st) => void (st.storyboard.objetIds = ids));

  if (!providers.length) {
    return (
      <div className="main-col">
        <header className="header bordered">
          {!s.sidebarOpen && (
            <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
              <Icon name="sidebar" />
            </button>
          )}
          <span className="header-title">{t('Storyboard')}</span>
        </header>
        <div className="empty-state">
          <div className="big">🎬</div>
          <h3>{t('Aucun modèle d\'image configuré')}</h3>
          <p>{t('Le Storyboard génère une planche complète en un seul appel au panneau Images : ajoutez-y d\'abord un fournisseur d\'images (Google Gemini Image / Nano Banana Pro recommandé pour les références multiples).')}</p>
          <button className="btn primary" onClick={() => s.setView('settings', 'providers')}>
            <Icon name="plug" size={16} /> {t('Ajouter un fournisseur d\'images')}
          </button>
        </div>
      </div>
    );
  }

  async function generate() {
    if (!provider || !sb.prompt.trim()) return;
    if (!(await guardStorage(t('générer de nouvelles images')))) return;
    setRunning(true);
    setError('');
    ctrl.current = new AbortController();
    try {
      const { prompt, refImageIds } = composeStoryboardPrompt(t, useStore.getState().refImages, sb);
      const planche: ImageParams = { ...ip, prompt, refImageIds };
      const params = prepareImageParams(planche, provider, s.settings.comfyWorkflows, useStore.getState().refImages);
      const imgs = await imageAdapterOf(provider).generate(provider, params, ctrl.current.signal);
      if (!imgs.length) throw new Error(t("Le fournisseur n'a renvoyé aucune image."));
      if ((imgs as string[] & { notice?: string }).notice) s.toast((imgs as string[] & { notice?: string }).notice!, 'info');
      setLastBatch(imgs);
      const gv = useStore.getState().galleryView;
      const folderId = gv !== ALL && gv !== UNFILED ? gv : null;
      s.addImages(imgs.map((d) => ({ id: uid(), dataUrl: d, prompt, params: { ...params, workflow: undefined, refImages: undefined, mask: undefined }, providerId: provider.id, providerName: provider.name, createdAt: Date.now(), folderId })));
      s.toast(t('Planche générée et ajoutée à la Galerie.'), 'success');
    } catch (e: any) {
      setError(describeError(e, provider));
    } finally {
      setRunning(false);
    }
  }

  // Actions de la galerie intégrée : une image glissée directement sur un sélecteur (Personnages,
  // Lieux ou Objets) rejoint cette catégorie précise ; le bouton rapide « référence » l'ajoute par
  // défaut aux Personnages (cas le plus courant), à corriger en la glissant si besoin.
  const asReference = (g: GalleryImage, dataUrl: string) => {
    const id = s.addRefImage(dataUrl, g.name || g.prompt.slice(0, 30), 'personnage');
    setPersonnages([...sb.personnageIds, id]);
    s.toast(t('Ajoutée aux Personnages (glissez-la vers Lieux ou Objets pour un autre rôle).'), 'success');
  };
  const reuse = (g: GalleryImage) => {
    setPrompt(g.prompt);
    s.toast(t('Texte de la planche rechargé'), 'success');
  };
  const sendToChat = (g: GalleryImage, dataUrl: string) => {
    const id = s.newConversation();
    s.updateConversation(id, (c) => (c.title = g.prompt.slice(0, 50) || 'Image'));
    window.setTimeout(() => {
      s.updateConversation(id, (c) => c.messages.push({ id: uid(), role: 'user', content: t('Décris cette image.'), createdAt: Date.now(), attachments: [{ id: uid(), kind: 'image', name: 'image.png', mime: 'image/png', size: dataUrl.length, dataUrl }] }));
    }, 0);
    s.toast(t('Image envoyée dans une nouvelle conversation (utilisez un modèle vision et "Régénérer")'), 'info');
  };

  return (
    <div className="main-col">
      <header className="header bordered">
        {!s.sidebarOpen && (
          <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
            <Icon name="sidebar" />
          </button>
        )}
        <Icon name="grid" />
        <span className="header-title">{t('Storyboard')}</span>
        <span className="header-spacer" />
        {totalRefs > 0 && <span className="muted small">{t('{n} image(s) de référence', { n: totalRefs })}</span>}
      </header>
      <div className="image-view">
        <div className="image-form">
          <div className="field">
            <label>{t('Fournisseur (réglages du panneau Images)')}</label>
            <div className="row small" style={{ gap: 8, alignItems: 'center' }}>
              <span className="muted">{provider ? `${provider.name} — ${ip.model}` : t('Aucun')}</span>
              <button className="btn small ghost" onClick={() => s.setView('image')}>
                <Icon name="settings" size={13} /> {t('Changer')}
              </button>
            </div>
            <div className="hint">{t('La taille, la qualité et le prompt négatif sont ceux réglés dans le panneau Images.')}</div>
          </div>

          <RefImagesPicker ids={sb.personnageIds} onChange={setPersonnages} max={6} category="personnage" indexOffset={0} galleryDrop hint={t('Visages et tenues à garder identiques sur toute la planche (portrait neutre, character sheet…). Numérotées Réf. 1, 2…')} />
          <RefImagesPicker ids={sb.lieuIds} onChange={setLieux} max={4} category="lieu" indexOffset={sb.personnageIds.length} galleryDrop hint={t('Décors à garder identiques (chambre, cour, extérieur…), sans personnage dedans de préférence. La numérotation continue après les Personnages.')} />
          <RefImagesPicker ids={sb.objetIds} onChange={setObjets} max={4} category="objet" indexOffset={sb.personnageIds.length + sb.lieuIds.length} galleryDrop hint={t('Objets ou accessoires importés à garder identiques (optionnel). La numérotation continue après les Lieux.')} />

          <div className="field">
            <label>{t('Description de la planche')}</label>
            <textarea
              className="textarea"
              rows={8}
              value={sb.prompt}
              placeholder={t('Ex. : planche en 6 cases (grille 2x3), style verrouillé, sans dialogue. Case 1 : … Case 2 : … Décrivez le nombre de cases, l\'action et le plan de chacune : les références ci-dessus seront présentées automatiquement au modèle.')}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && generate()}
            />
            <div className="hint">{t('Convention ajoutée automatiquement en tête du prompt : « Image 1 = Personnage : … », etc., dans l\'ordre Personnages → Lieux → Objets.')}</div>
          </div>

          <div className="row">
            {running ? (
              <button className="btn block" onClick={() => ctrl.current?.abort()}>
                <Icon name="stop" size={14} /> {t('Annuler')}
              </button>
            ) : (
              <button className="btn primary block" disabled={!sb.prompt.trim()} onClick={generate}>
                <Icon name="wand" size={16} /> {t('Générer la planche')}
              </button>
            )}
            <button
              className="btn"
              title={t('Réinitialiser (vide le texte et les références choisies ; la bibliothèque reste disponible)')}
              onClick={() => s.updateSettings((st) => void (st.storyboard = { personnageIds: [], lieuIds: [], objetIds: [], prompt: '' }))}
            >
              <Icon name="reset" size={14} />
            </button>
          </div>
          {error && (
            <div className="error-box" style={{ marginTop: 12 }}>
              <Icon name="alert" size={18} />
              <div>{error}</div>
            </div>
          )}
        </div>

        <div className="image-results">
          {running && (
            <div className="row" style={{ marginBottom: 16 }}>
              <Icon name="loader" className="spin" /> <span>{t('Génération en cours…')}</span>
            </div>
          )}
          {lastBatch.length > 0 && !running && (
            <>
              <div className="section-title">{t('Dernière planche générée')}</div>
              <div className="gen-images" style={{ marginBottom: 20 }}>
                {lastBatch.map((src, i) => (
                  <img key={i} src={src} alt="" onClick={() => setZoom(src)} />
                ))}
              </div>
            </>
          )}
          <div className="section-title">{t('Galerie')}</div>
          <div className="hint" style={{ marginBottom: 10 }}>{t('Glissez une vignette vers Personnages, Lieux ou Objets pour la rajouter à la bibliothèque de référence.')}</div>
          <GalleryPanel actions={{ asReference, reuse, sendToChat }} dragToRefs />
        </div>
      </div>
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}
