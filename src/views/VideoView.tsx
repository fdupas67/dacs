/**
 * Panneau Vidéo : formulaire complet (fournisseur, références, prompt,
 * prompt négatif, résolution, ratio, durée, audio, Prompt Extend, graine) et galerie.
 * Une génération produit UNE vidéo AUTONOME (addVideo), rangée dans le dossier ouvert de la galerie
 * comme une vignette à part entière, avec sa 1re image comme poster. Aucune image n'y est rattachée.
 * Structure et classes reprises de ImageView pour rester cohérent visuellement.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { MusicButton } from '../components/MusicButton';
import { Slider, Switch } from '../components/ui';
import { GalleryPanel } from '../components/gallery/GalleryPanel';
import { RefImagesPicker } from '../components/RefImagesPicker';
import { QuickPrompts } from '../components/QuickPrompts';
import { projectOf } from '../lib/projects';
import { MentionTextarea, type MentionItem } from '../components/MentionTextarea';
import { useT } from '../i18n';
import { addVideo, videoBlob } from '../lib/galleryOps';
import { GALLERY_VIDEO_MIME } from '../components/gallery/dnd';
import { ALL, UNFILED } from '../lib/galleryModel';
import { firstFrame } from '../lib/videoFrame';
import { guardStorage } from '../lib/storageMeter';
import { fullDataUrl } from '../lib/thumbs';
import { uid } from '../lib/util';
import { videoAdapterOf } from '../providers/registry';
import type { GalleryImage, VideoParams } from '../providers/types';
import { MAX_VIDEO_REFS, prepareVideoParams } from '../providers/video/params';
import { detectAudioInputs, detectMediaSlots, detectVideoInputs, resolveImageMaps } from '../providers/images/comfyWorkflow';
import { MediaSlots, slotKey, type SlotMedia } from '../components/video/MediaSlots';
import { DEFAULT_VIDEO } from '../store/defaults';
import { describeError, useStore } from '../store/store';

const RESOLUTIONS: VideoParams['resolution'][] = ['480P', '720P', '1080P'];
const RATIOS: VideoParams['ratio'][] = ['16:9', '9:16', '4:3', '3:4', '1:1', 'adaptive'];
const MAX_PROMPT = 20000;

export function VideoView() {
  const t = useT();
  const s = useStore();
  const providers = s.settings.providers.filter((p) => p.kind === 'video' && p.enabled);
  const provider = providers.find((p) => p.id === s.settings.videoProvider) || providers[0];
  const vp = s.settings.videoDefaults;
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [lastUrl, setLastUrl] = useState<string | null>(null);
  // Entrées ponctuelles ComfyUI (jamais conservées) : vidéo source à éditer et piste audio
  const [srcVideo, setSrcVideo] = useState<{ file: File; url: string } | null>(null);
  const [srcAudio, setSrcAudio] = useState<{ file: File; url: string } | null>(null);
  // Entrées média par slot (mode ComfyUI) : assignations non persistées, réinitialisées au changement de workflow
  const [slotMedia, setSlotMedia] = useState<Record<string, SlotMedia>>({});
  const ctrl = useRef<AbortController | null>(null);

  const set = <K extends keyof VideoParams>(k: K, v: VideoParams[K]) => s.updateSettings((st) => void (st.videoDefaults[k] = v));
  const setRefs = (ids: string[]) => set('refImageIds', ids.slice(0, MAX_VIDEO_REFS));
  // ComfyUI (Wan 3.0) : le workflow importé choisi pilote la génération
  const isComfy = provider?.adapter === 'comfyui-video';
  const videoWorkflows = s.settings.comfyWorkflows.filter((w) => w.kind === 'video');
  const currentWorkflow = isComfy ? s.settings.comfyWorkflows.find((w) => w.id === vp.workflowId) : undefined;
  const needsWorkflow = isComfy && !currentWorkflow;
  // Le workflow courant accepte-t-il une vidéo source / un audio en entrée ? (nœuds Load Video / Load Audio)
  const hasVideoIn = !!currentWorkflow && detectVideoInputs(currentWorkflow.graph).length > 0;
  const hasAudioIn = !!currentWorkflow && detectAudioInputs(currentWorkflow.graph).length > 0;
  // Slots d'entrée du workflow (Load Image/Video/Audio réellement câblés). Si présents → UI par slots.
  const slots = useMemo(() => (currentWorkflow ? detectMediaSlots(currentWorkflow.graph) : []), [currentWorkflow]);
  const useSlots = isComfy && !!currentWorkflow && slots.length > 0;
  const setSlot = (key: string, media: SlotMedia | null) =>
    setSlotMedia((cur) => {
      const next = { ...cur };
      if (media) next[key] = media;
      else delete next[key];
      return next;
    });
  const pickMedia = (kind: 'video' | 'audio', setter: (v: { file: File; url: string } | null) => void, current: { url: string } | null) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith(kind + '/')) {
      s.toast(kind === 'video' ? t('Choisissez un fichier vidéo.') : t('Choisissez un fichier audio.'), 'info');
      return;
    }
    setter({ file, url: URL.createObjectURL(file) });
  };
  const clearMedia = (setter: (v: { file: File; url: string } | null) => void, _current: { url: string } | null) => setter(null);
  const [dragVideo, setDragVideo] = useState(false);
  const videoDropAccepts = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files') || Array.from(e.dataTransfer.types).includes(GALLERY_VIDEO_MIME);
  async function dropSourceVideo(e: React.DragEvent) {
    e.preventDefault();
    setDragVideo(false);
    const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith('video/'));
    if (f) {
      setSrcVideo({ file: f, url: URL.createObjectURL(f) });
      return;
    }
    const gid = e.dataTransfer.getData(GALLERY_VIDEO_MIME);
    if (!gid) return;
    const blob = await videoBlob(gid);
    if (!blob) {
      s.toast(t('Fichier de cette vidéo introuvable.'), 'error');
      return;
    }
    const rec = useStore.getState().videos.find((v) => v.id === gid);
    const base = (rec?.name || rec?.prompt || 'galerie').slice(0, 40).replace(/[^\p{L}\p{N} ._-]/gu, '') || 'galerie';
    const name = /\.(mp4|webm|mov|mkv)$/i.test(base) ? base : `${base}.mp4`;
    const file = new File([blob], name, { type: blob.type || 'video/mp4' });
    setSrcVideo({ file, url: URL.createObjectURL(file) });
  }
  /** ComfyUI : quelle référence remplace quel « Load Image » du workflow (affiché sous les références). */
  const comfyRefHint = (() => {
    if (!currentWorkflow) return '';
    const maps = resolveImageMaps(currentWorkflow).filter((m) => m.slot >= 0);
    if (!maps.length) return t("Ce workflow n'a pas de nœud « Load Image » : les références ne seront pas utilisées.");
    const title = (id: string) => (currentWorkflow.graph[id] as { _meta?: { title?: string } })?._meta?.title || `${t('nœud')} ${id}`;
    return t('Les références remplacent les images du workflow : {m}. Les « Load Image » non couverts gardent leur image.', {
      m: maps.map((m) => `@image${m.slot + 1} → ${title(m.nodeId)}`).join(', '),
    });
  })();
  // Références citables dans le prompt (« @image1 »…) ; vidéos et audio s'ajouteront à cette liste
  const refImages = s.refImages;
  // Mentions @image du prompt : en mode slots, les slots image remplis ; sinon les références @imageN
  const mentions: MentionItem[] = useSlots
    ? slots
        .filter((sl) => sl.kind === 'image' && slotMedia[slotKey(sl)])
        .map((sl) => ({ type: 'image' as const, index: sl.index, label: `image${sl.index}`, thumb: slotMedia[slotKey(sl)].dataUrl }))
    : (vp.refImageIds || [])
        .filter((id) => refImages[id])
        .map((id, i) => ({ type: 'image' as const, index: i + 1, label: `image${i + 1}`, thumb: refImages[id].dataUrl }));

  // Fournisseur choisi mémorisé ; modèles chargés au besoin
  useEffect(() => {
    if (!provider) return;
    if (!provider.models.length) s.refreshModels(provider.id, true).catch(() => {});
    if (provider.id !== s.settings.videoProvider) s.updateSettings((st) => void (st.videoProvider = provider.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider?.id]);
  // Libère l'aperçu (objectURL) de la vidéo/audio au remplacement et au démontage
  useEffect(() => () => void (srcVideo && URL.revokeObjectURL(srcVideo.url)), [srcVideo]);
  useEffect(() => () => void (srcAudio && URL.revokeObjectURL(srcAudio.url)), [srcAudio]);
  // Changement de workflow : les slots changent, on repart d'emplacements vides
  useEffect(() => setSlotMedia({}), [vp.workflowId]);

  // Libère l'adresse de la dernière vidéo affichée
  useEffect(() => () => void (lastUrl && URL.revokeObjectURL(lastUrl)), [lastUrl]);

  const header = (
    <header className="header bordered">
      {!s.sidebarOpen && (
        <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
          <Icon name="sidebar" />
        </button>
      )}
      <Icon name="video" />
      <span className="header-title">{t('Génération de vidéos')}</span>
      <span className="header-spacer" />
      {providers.length > 0 && <span className="muted small">{t('{n} vidéo(s) dans la galerie', { n: s.videos.filter((v) => projectOf(v.projectId) === s.settings.activeProjectId).length })}</span>}
      <MusicButton />
    </header>
  );

  if (!providers.length) {
    return (
      <div className="main-col">
        {header}
        <div className="empty-state">
          <div className="big">🎬</div>
          <h3>{t('Aucun fournisseur vidéo configuré')}</h3>
          <p>{t('Le panneau Vidéo s’activera dès qu’un fournisseur de vidéos sera ajouté et activé dans les réglages.')}</p>
          <button className="btn primary" onClick={() => s.setView('settings', 'providers')}>
            <Icon name="plug" size={16} /> {t('Ouvrir Réglages → Fournisseurs')}
          </button>
        </div>
      </div>
    );
  }

  async function generate() {
    if (!provider || !vp.prompt.trim()) return;
    // Stockage presque plein (95 %) : confirmation avant d'ajouter une vidéo
    if (!(await guardStorage(t('générer une nouvelle vidéo')))) return;
    setRunning(true);
    setError('');
    ctrl.current = new AbortController();
    try {
      // sourceImageId n'est plus utilisé : la vidéo ne dépend d'aucune image de la galerie
      // Mode slots : on envoie les assignations (slots remplis) ; l'adaptateur délie les slots vides.
      const slotAssignments = useSlots
        ? slots
            .map((sl) => {
              const m = slotMedia[slotKey(sl)];
              return m ? { consumerNodeId: sl.consumerNodeId, consumerField: sl.consumerField, kind: sl.kind, dataUrl: m.dataUrl, blob: m.blob, name: m.name } : null;
            })
            .filter((x): x is NonNullable<typeof x> => !!x)
        : undefined;
      const params = await prepareVideoParams(
        {
          ...vp,
          sourceImageId: '',
          ...(useSlots
            ? { refImageIds: [], slotAssignments }
            : {
                ...(srcVideo ? { sourceVideoBlob: srcVideo.file, sourceVideoName: srcVideo.file.name } : {}),
                ...(srcAudio ? { audioBlob: srcAudio.file, audioName: srcAudio.file.name } : {}),
              }),
        },
        s.gallery,
        s.settings.comfyWorkflows,
        useStore.getState().refImages,
        fullDataUrl,
      );
      const res = await videoAdapterOf(provider).generate(provider, params, ctrl.current.signal);
      // Poster : 1re image (t = 0) de la vidéo ; une vidéo illisible est quand même enregistrée, sans poster
      const poster = await firstFrame(res.blob).then((f) => f.dataUrl).catch(() => undefined);
      const gv = useStore.getState().galleryView;
      await addVideo(
        res.blob,
        {
          model: `${provider.name} / ${vp.resolution}`,
          providerName: provider.name,
          prompt: vp.prompt,
          seed: vp.seed,
          duration: res.durationSec,
          width: res.width,
          height: res.height,
          settings: { resolution: vp.resolution, ratio: vp.ratio, audio: vp.audio },
          poster,
        },
        gv !== ALL && gv !== UNFILED ? gv : null,
      );
      setLastUrl(URL.createObjectURL(res.blob));
      s.toast(t('Vidéo enregistrée dans la galerie.'), 'success');
    } catch (e: any) {
      setError(describeError(e, provider));
    } finally {
      setRunning(false);
    }
  }

  // Actions de la galerie (mêmes boutons que le panneau Image)
  const asReference = (g: GalleryImage, dataUrl: string) => {
    if ((vp.refImageIds || []).length >= MAX_VIDEO_REFS) return s.toast(t('{n} images de référence au maximum.', { n: MAX_VIDEO_REFS }), 'info');
    setRefs([...(vp.refImageIds || []), s.addRefImage(dataUrl, `galerie-${g.prompt.slice(0, 30)}`)]);
    s.toast(t('Image ajoutée aux références'), 'success');
  };
  /** Recharger : le prompt de l'image devient celui de la vidéo. */
  const reuse = (g: GalleryImage) => {
    set('prompt', g.prompt);
    s.toast(t('Prompt rechargé'), 'success');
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
      {header}
      <div className="image-view">
        <div className="image-form">
          <div className="field">
            <label>{t('Fournisseur')}</label>
            <select className="select" data-field="video-provider" value={provider?.id} onChange={(e) => s.updateSettings((st) => void (st.videoProvider = e.target.value))}>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          {isComfy && (
            <div className="field">
              <label>
                {t('Workflow')}
                <button className="btn small ghost" onClick={() => s.setView('settings', 'providers')} data-action="manage-workflows">
                  <Icon name="settings" size={13} /> {t('Gérer les workflows')}
                </button>
              </label>
              <select className="select" data-field="video-workflow" aria-label={t('Workflow')} value={currentWorkflow ? vp.workflowId : ''} onChange={(e) => set('workflowId', e.target.value)}>
                <option value="">{t('— Choisir un workflow —')}</option>
                {videoWorkflows.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <div className="hint">
                {videoWorkflows.length
                  ? t('Choisissez votre workflow vidéo (Wan, LTX, MiniMax…) : le prompt, la durée et la graine remplacent %prompt%, %duration% et %seed% ou vont dans son nœud vidéo principal ; le format va à son nœud SaveVideo.')
                  : t('Importez votre workflow vidéo au format API (« Save (API Format) ») dans Réglages → Fournisseurs, sur la carte du fournisseur vidéo ComfyUI.')}
              </div>
            </div>
          )}

          {useSlots ? (
            <MediaSlots slots={slots} values={slotMedia} onChange={setSlot} />
          ) : (
          <>
          <RefImagesPicker
            ids={vp.refImageIds || []}
            onChange={setRefs}
            max={MAX_VIDEO_REFS}
            numbered
            galleryDrop
            hint={t('La 1re référence = @image1, la 2e = @image2, etc. — citez-les dans le prompt.') + ' ' + t('Glissez ici des images de la galerie ou de l’ordinateur ; faites glisser les vignettes pour changer leur ordre.') + (comfyRefHint ? ' ' + comfyRefHint : '')}
          />

          {hasVideoIn && (
            <div
              className="field"
              style={{ outline: dragVideo ? '2px dashed var(--accent)' : undefined, outlineOffset: 4, borderRadius: 8 }}
              onDragOver={(e) => videoDropAccepts(e) && (e.preventDefault(), setDragVideo(true))}
              onDragLeave={() => setDragVideo(false)}
              onDrop={(e) => videoDropAccepts(e) && void dropSourceVideo(e)}
            >
              <label>{t('Vidéo source (à éditer)')}</label>
              {srcVideo ? (
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <video src={srcVideo.url} style={{ maxHeight: 120, maxWidth: '100%', borderRadius: 8 }} controls muted />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis small">{srcVideo.file.name}</div>
                    <button className="btn small" onClick={() => clearMedia(setSrcVideo, srcVideo)}>
                      <Icon name="trash" size={13} /> {t('Retirer')}
                    </button>
                  </div>
                </div>
              ) : (
                <label className="btn small" style={{ cursor: 'pointer' }}>
                  <Icon name="video" size={14} /> {t('Choisir une vidéo…')}
                  <input type="file" accept="video/*" style={{ display: 'none' }} onChange={pickMedia('video', setSrcVideo, srcVideo)} />
                </label>
              )}
              <div className="hint">{t('Choisissez un fichier, ou glissez ici une vidéo de la galerie ou de l\'ordinateur. Envoyée au nœud « Load Video » du workflow. Upload ponctuel, non conservé.')}</div>
            </div>
          )}

          {hasAudioIn && (
            <div className="field">
              <label>{t('Piste audio (lip-sync)')}</label>
              {srcAudio ? (
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <audio src={srcAudio.url} controls style={{ maxWidth: '100%' }} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis small">{srcAudio.file.name}</div>
                    <button className="btn small" onClick={() => clearMedia(setSrcAudio, srcAudio)}>
                      <Icon name="trash" size={13} /> {t('Retirer')}
                    </button>
                  </div>
                </div>
              ) : (
                <label className="btn small" style={{ cursor: 'pointer' }}>
                  <Icon name="volume" size={14} /> {t('Choisir un audio…')}
                  <input type="file" accept="audio/*" style={{ display: 'none' }} onChange={pickMedia('audio', setSrcAudio, srcAudio)} />
                </label>
              )}
              <div className="hint">{t('Envoyée au nœud « Load Audio » du workflow (lip-sync, modèles audio). Upload ponctuel, non conservé.')}</div>
            </div>
          )}
          </>
          )}

          <div className="field">
            <label>{t('Prompt')}</label>
            <QuickPrompts target="video" current={vp.prompt} onPick={(c) => set('prompt', c)} />
            <MentionTextarea
              className="textarea"
              rows={4}
              maxLength={MAX_PROMPT}
              data-field="video-prompt"
              aria-label={t('Prompt')}
              value={vp.prompt}
              items={mentions}
              placeholder={t('Ex. : la caméra avance lentement vers le phare, les vagues se brisent, lumière dorée')}
              onValueChange={(v) => set('prompt', v)}
              onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && generate()}
            />
            <div className="hint">
              {mentions.length > 0 && t('Tapez « @ » pour insérer une référence.') + ' '}
              {t('Citez les références avec @image1, @image2… — {n} / 20 000 caractères.', { n: vp.prompt.length.toLocaleString(s.settings.behavior.language === 'en' ? 'en-US' : 'fr-FR') })}
            </div>
          </div>
          <div className="field">
            <label>{t('Prompt négatif')}</label>
            <textarea className="textarea" rows={2} style={{ minHeight: 50 }} value={vp.negativePrompt} placeholder={t('Ex. : flou, saccades, texte, filigrane')} onChange={(e) => set('negativePrompt', e.target.value)} />
          </div>

          <div className="grid-2">
            <div className="field">
              <label>{t('Résolution')}</label>
              <select className="select" data-field="resolution" aria-label={t('Résolution')} value={vp.resolution} onChange={(e) => set('resolution', e.target.value as VideoParams['resolution'])}>
                {RESOLUTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>{t('Ratio')}</label>
              <select className="select" data-field="ratio" aria-label={t('Ratio')} value={vp.ratio} onChange={(e) => set('ratio', e.target.value as VideoParams['ratio'])}>
                {RATIOS.map((r) => (
                  <option key={r} value={r}>
                    {r === 'adaptive' ? t('Adaptatif') : r}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label>{t('Format')}</label>
            <select className="select" data-field="video-format" aria-label={t('Format')} value={vp.format || 'mp4'} onChange={(e) => set('format', e.target.value as VideoParams['format'])}>
              <option value="mp4">MP4</option>
              <option value="webm">WebM</option>
            </select>
            {provider?.adapter === 'mock-video' ? (
              <div className="hint">{t('Le générateur démo produit toujours une vidéo WebM, quel que soit ce choix.')}</div>
            ) : isComfy ? (
              <div className="hint">{t('Écrit dans le champ « format » du nœud SaveVideo du workflow.')}</div>
            ) : null}
          </div>
          <div className="field">
            <label>{t('Durée (secondes)')}</label>
            <Slider value={vp.duration} min={2} max={45} step={1} onChange={(v) => set('duration', v)} />
            {provider?.adapter === 'mock-video' && <div className="hint">{t('Le générateur démo enregistre toujours environ 3 secondes.')}</div>}
          </div>
          <div className="field">
            <Switch checked={vp.audio} onChange={(v) => set('audio', v)} label={t('Audio')} />
          </div>
          <div className="field">
            <Switch checked={vp.promptExtend} onChange={(v) => set('promptExtend', v)} label={t('Prompt Extend')} />
            <div className="hint">{t('Laisse le modèle enrichir automatiquement le prompt.')}</div>
          </div>
          <div className="field">
            <label>{t('Graine (seed)')}</label>
            <div className="row">
              <input className="input" type="number" placeholder={t('aléatoire')} value={vp.seed ?? ''} onChange={(e) => set('seed', e.target.value === '' ? null : Number(e.target.value))} aria-label={t('Graine (seed)')} />
              <button className="btn small" onClick={() => set('seed', Math.floor(Math.random() * 2 ** 31))} title={t('Tirer une graine')}>
                🎲
              </button>
              <button className="btn small" onClick={() => set('seed', null)} title={t('Aléatoire')}>
                <Icon name="x" size={14} />
              </button>
            </div>
          </div>

          <div className="row">
            {running ? (
              <button className="btn block" onClick={() => ctrl.current?.abort()} data-action="video-cancel">
                <Icon name="stop" size={14} /> {t('Annuler')}
              </button>
            ) : (
              <button className="btn primary block" disabled={!vp.prompt.trim() || needsWorkflow} onClick={generate} data-action="video-generate">
                <Icon name="wand" size={16} /> {t('Générer')}
              </button>
            )}
            <button className="btn" title={t('Réinitialiser les options')} onClick={() => s.updateSettings((st) => void (st.videoDefaults = { ...DEFAULT_VIDEO, sourceImageId: st.videoDefaults.sourceImageId, workflowId: st.videoDefaults.workflowId }))}>
              <Icon name="reset" size={14} />
            </button>
          </div>
          {needsWorkflow && (
            <div className="hint warn-text" style={{ marginTop: 6 }} data-field="video-needs-workflow">
              {videoWorkflows.length ? t('Choisissez votre workflow vidéo ci-dessus pour pouvoir générer.') : t('Importez d’abord votre workflow vidéo (Réglages → Fournisseurs), puis choisissez-le ci-dessus.')}
            </div>
          )}
          <div className="hint" style={{ marginTop: 6 }} data-field="video-target">
            {t('La vidéo se range dans la galerie, dans le dossier ouvert, comme une vignette à part entière (sa 1re image sert d’aperçu).')}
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
              <Icon name="loader" className="spin" /> <span>{t('Génération de la vidéo en cours…')}</span>
            </div>
          )}
          {lastUrl && !running && (
            <>
              <div className="section-title">{t('Dernière vidéo')}</div>
              <video className="video-last" src={lastUrl} controls playsInline data-field="last-video" />
            </>
          )}
          <div className="section-title">{t('Galerie')}</div>
          <GalleryPanel actions={{ asReference, reuse, sendToChat }} dragToRefs />
        </div>
      </div>
    </div>
  );
}
