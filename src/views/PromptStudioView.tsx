/**
 * Studio de prompts : relie le chat et la génération d'images.
 *  1. L'utilisateur décrit son idée ; un modèle de chat (local ou API) écrit un prompt image optimisé
 *     pour la cible choisie (GPT-Image, workflow ComfyUI, Flux…), avec un prompt négatif si pertinent.
 *  2. « Générer l'image » envoie ce prompt au fournisseur image sélectionné et affiche le résultat.
 *  3. Boucle d'itération : demander au chat d'affiner (plus cinématographique, cadrage plus large…), régénérer.
 *  4. Les paires prompt + image (avec la graine) peuvent être sauvegardées et réutilisées.
 * Tous les réglages et la session en cours sont persistés.
 */
import { useMemo, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { RefImagesPicker } from '../components/RefImagesPicker';
import { FidelitySelect } from '../components/FidelitySelect';
import { CATEGORY_COLOR, ModelPicker } from '../components/ModelPicker';
import { Lightbox, Segmented, Slider, Switch } from '../components/ui';
import { GalleryThumb } from '../components/gallery/GalleryThumb';
import { GalleryPanel } from '../components/gallery/GalleryPanel';
import { projectOf } from '../lib/projects';
import { fullDataUrl, fullObjectUrl } from '../lib/thumbs';
import { guardStorage } from '../lib/storageMeter';
import { useT } from '../i18n';
import { detectStyle, parseStudioReply, REFINE_PRESETS, STYLE_LABELS, styleHasNegative, studioSystemPrompt, type PromptStyle } from '../lib/promptStudio';
import {
  clampVideoDuration,
  VIDEO_AUDIO_LABELS,
  VIDEO_INPUT_LABELS,
  VIDEO_MODEL_ORDER,
  VIDEO_MODELS,
  VIDEO_RATIOS,
  VIDEO_REFINE_PRESETS,
  videoHasNegative,
  videoSystemPrompt,
  type VideoAudioMode,
  type VideoInputMode,
  type VideoModelId,
} from '../lib/videoPromptStudio';
import { copyText, downloadDataUrl, uid } from '../lib/util';
import { prepareImageParams, sizeChoicesFor, sizeLabel } from '../providers/images/sizes';
import { imageAdapterOf } from '../providers/registry';
import type { Attachment, GalleryImage, Message } from '../providers/types';
import { callModel } from '../store/engine';
import { DEFAULT_PROMPT_STUDIO, type PromptStudioSettings, type StudioVersion } from '../store/defaults';
import { describeError, resolveModel, useStore } from '../store/store';

export function PromptStudioView() {
  const t = useT();
  const s = useStore();
  const settings = s.settings;
  const ps = settings.promptStudio;
  const setPS = (patch: Partial<PromptStudioSettings>) => s.updateSettings((st) => void Object.assign(st.promptStudio, patch));
  const [picker, setPicker] = useState(false);
  const [writing, setWriting] = useState(false);
  const [live, setLive] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [instruction, setInstruction] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);
  const ctrl = useRef<AbortController | null>(null);

  // Modèle de chat qui écrit les prompts
  const chatRef = ps.chatModel || settings.defaultModel;
  const { provider: chatProvider, model: chatModel } = resolveModel(settings, chatRef);

  // Cible image : fournisseur, workflow ComfyUI ou modèle
  const imageProviders = settings.providers.filter((p) => p.kind === 'image' && p.enabled);
  const target = imageProviders.find((p) => p.id === (ps.providerId || settings.imageProvider)) || imageProviders[0];
  const isComfy = target?.adapter === 'comfyui';
  const workflow = isComfy ? settings.comfyWorkflows.find((w) => w.id === ps.workflowId) : undefined;
  const autoStyle = detectStyle(target, ps.model, workflow);
  const style: PromptStyle = ps.style === 'auto' ? autoStyle : ps.style;
  const isVideo = ps.mode === 'video';
  const vSpec = VIDEO_MODELS[ps.videoModel] || VIDEO_MODELS.happywan;
  /** Le prompt négatif est-il utile pour la cible courante ? */
  const hasNeg = isVideo ? videoHasNegative(vSpec.id) : styleHasNegative(style);
  const targetLabel = isVideo
    ? vSpec.label
    : target
      ? `${target.name}${workflow ? ` — workflow « ${workflow.name} »` : ps.model ? ` — ${ps.model}` : ''}`
      : t('aucun fournisseur');
  const sizes = sizeChoicesFor(target, ps.model);

  const current: StudioVersion | undefined = ps.versions[ps.versions.length - 1];
  const galleryById = useMemo(() => new Map(s.gallery.map((g) => [g.id, g])), [s.gallery]);
  const saved = s.gallery.filter((g) => g.saved && projectOf(g.projectId) === s.settings.activeProjectId);

  /** Modifie la version courante (prompt édité à la main). */
  const editCurrent = (patch: Partial<StudioVersion>) =>
    s.updateSettings((st) => {
      const v = st.promptStudio.versions;
      if (v.length) v[v.length - 1] = { ...v[v.length - 1], ...patch };
    });

  /** Demande au modèle de chat un prompt (idée initiale) ou un affinage du dernier prompt. */
  async function writePrompt(refine?: string) {
    if (!chatProvider || !chatModel) return setError(t('Choisissez un modèle de chat pour écrire les prompts.'));
    const idea = ps.idea.trim();
    // Images à analyser (facultatif) : lues dans la bibliothèque, envoyées avec le dernier message
    const library = useStore.getState().refImages;
    const attachments: Attachment[] = (ps.inspireImageIds || [])
      .map((id) => library[id])
      .filter((r) => !!r && !!r.dataUrl)
      .map((r) => ({ id: r.id, kind: 'image' as const, name: r.name || 'image', mime: /^data:([^;,]+)/.exec(r.dataUrl)?.[1] || 'image/png', size: r.dataUrl.length, dataUrl: r.dataUrl }));
    if (!refine && !idea && !attachments.length) return setError(t('Décrivez d\'abord votre idée, ou ajoutez une image à analyser.'));
    if (attachments.length && !chatModel.capabilities.vision) return setError(t("Ce modèle de chat ne sait pas analyser les images : choisissez un modèle « vision » ou retirez l'image."));
    setError('');
    setWriting(true);
    setLive('');
    ctrl.current = new AbortController();
    const withImages = attachments.length > 0;
    const startText = withImages
      ? isVideo
        ? `Image(s) jointe(s) : point de départ du clip. ${idea ? `Suggestion de l'utilisateur, à développer et à compléter (pas à recopier) : ${idea}` : "Aucune suggestion : propose toi-même une animation ou un changement pertinent, cohérent avec l'image."}`
        : `Image(s) jointe(s) : référence. ${idea ? `Suggestion de l'utilisateur, à développer et à compléter (pas à recopier) : ${idea}` : "Aucune suggestion : décris fidèlement l'image sous forme de prompt, de façon à pouvoir la recréer ou la décliner."}`
      : `${isVideo ? 'Scène / clip à écrire' : 'Idée'} : ${idea}`;
    const userText = refine
      ? `Modification demandée : ${refine}\n\nDernier prompt (éventuellement modifié à la main) :\n${current?.prompt || ''}\n\nPrompt négatif actuel : ${current?.negative || '(aucun)'}`
      : startText;
    const imageRule = withImages
      ? "Une ou plusieurs images sont jointes au message de l'utilisateur : regarde-les attentivement (sujets, positions, décor, style, lumière, couleurs) et base le prompt sur ce que tu y vois. Si l'utilisateur donne une suggestion, développe-la de façon complète en restant fidèle à l'image ; sinon propose toi-même une idée pertinente. Ne redécris pas inutilement ce qui doit rester identique ; précise ce qui change ou bouge."
      : '';
    const extra = [ps.extraInstructions, imageRule].filter(Boolean).join('\n');
    // Nouvelle idée : la conversation repart de zéro ; affinage : on garde l'historique
    const turns = refine ? ps.turns : [];
    const messages: Message[] = [...turns, { role: 'user' as const, content: userText }].map((m, i, all) => ({
      id: 'st' + i,
      role: m.role,
      content: m.content,
      createdAt: Date.now(),
      // Les images accompagnent le dernier message de l'utilisateur
      ...(withImages && i === all.length - 1 ? { attachments } : {}),
    }));
    try {
      const r = await callModel({
        provider: chatProvider,
        model: chatModel,
        messages,
        tools: [],
        signal: ctrl.current.signal,
        params: {
          ...settings.defaultParams,
          systemPrompt: isVideo
            ? videoSystemPrompt(
                { model: vSpec.id, duration: ps.videoDuration, shots: ps.videoShots, ratio: ps.videoRatio, audio: ps.videoAudio, input: ps.videoInput, refs: ps.videoRefs },
                extra,
              )
            : studioSystemPrompt(style, targetLabel, extra),
          temperature: ps.temperature,
          max_tokens: isVideo ? 3000 : 1500,
          responseFormat: chatModel.capabilities.json ? 'json' : 'text',
          toolsEnabled: false,
          think: false,
          stream: true,
          memoryMessages: 0,
        },
        onDelta: (d) => d.content && setLive((x) => x + d.content),
      });
      const res = parseStudioReply(r.content);
      if (!res.prompt) throw new Error(t('Le modèle n\'a pas renvoyé de prompt exploitable.'));
      const version: StudioVersion = { id: uid(), instruction: refine || t('Idée initiale'), prompt: res.prompt, negative: hasNeg ? res.negative : '', notes: res.notes, imageIds: [], seed: null, at: Date.now() };
      s.updateSettings((st) => {
        st.promptStudio.turns = [...turns, { role: 'user', content: userText }, { role: 'assistant', content: JSON.stringify({ prompt: res.prompt, negative_prompt: res.negative }) }];
        st.promptStudio.versions = refine ? [...st.promptStudio.versions, version] : [version];
      });
      setInstruction('');
      if (ps.autoGenerate && !isVideo) setTimeout(() => generate(), 0);
    } catch (e: any) {
      if (e?.kind !== 'aborted') setError(describeError(e, chatProvider));
    } finally {
      setWriting(false);
      setLive('');
    }
  }

  /** Envoie le prompt courant au fournisseur image cible et range les images (avec leur graine). */
  async function generate() {
    const st = useStore.getState().settings;
    const cur = st.promptStudio.versions[st.promptStudio.versions.length - 1];
    if (!target || !cur?.prompt.trim()) return;
    setError('');
    if (!(await guardStorage(t('générer de nouvelles images')))) return;
    setGenerating(true);
    ctrl.current = new AbortController();
    // Graine explicite pour pouvoir la retenir avec l'image (aléatoire ou fixe)
    const seed = st.promptStudio.seedMode === 'fixed' ? st.promptStudio.seed : Math.floor(Math.random() * 2 ** 31);
    try {
      const params = prepareImageParams(
        {
          ...st.imageDefaults,
          prompt: cur.prompt,
          negativePrompt: cur.negative,
          size: st.promptStudio.size,
          width: st.promptStudio.width,
          height: st.promptStudio.height,
          count: st.promptStudio.count,
          seed,
          model: st.promptStudio.model || (isComfy ? st.imageDefaults.model : ''),
          workflowId: isComfy ? st.promptStudio.workflowId : '',
          refImageIds: st.promptStudio.refImageIds || [],
          // Pas de masque dans le Studio (l'inpainting se fait depuis le panneau Image)
          maskId: '',
        },
        target,
        st.comfyWorkflows,
        useStore.getState().refImages,
      );
      const imgs = await imageAdapterOf(target).generate(target, params, ctrl.current.signal);
      if (!imgs.length) throw new Error(t("Le fournisseur n'a renvoyé aucune image."));
      if ((imgs as string[] & { notice?: string }).notice) s.toast((imgs as string[] & { notice?: string }).notice!, 'info');
      const items: GalleryImage[] = imgs.map((d) => ({
        id: uid(),
        dataUrl: d,
        prompt: cur.prompt,
        params: { ...params, workflow: undefined, refImages: undefined, mask: undefined },
        providerId: target.id,
        providerName: target.name,
        createdAt: Date.now(),
        source: 'studio',
        idea: st.promptStudio.idea,
        seed: target.adapter === 'openai-images' ? null : seed,
        workflowName: params.workflow?.name,
      }));
      s.addImages(items);
      s.updateSettings((x) => {
        const v = x.promptStudio.versions;
        const i = v.findIndex((y) => y.id === cur.id);
        if (i >= 0) v[i] = { ...v[i], imageIds: [...items.map((g) => g.id), ...v[i].imageIds], seed: items[0].seed ?? null };
      });
    } catch (e: any) {
      if (e?.kind !== 'aborted') setError(describeError(e, target));
    } finally {
      setGenerating(false);
    }
  }

  /** Zoom sur l'image complète (relue à la demande). */
  async function openZoom(ref: string) {
    const u = await fullObjectUrl(ref);
    if (u) setZoom(u);
  }

  /** Réutilise une paire sauvegardée : nouveau point de départ avec son prompt, son négatif et sa graine. */
  function reusePair(g: GalleryImage) {
    s.updateSettings((st) => {
      const p = st.promptStudio;
      p.idea = g.idea || p.idea;
      p.versions = [...p.versions, { id: uid(), instruction: t('Paire réutilisée'), prompt: g.prompt, negative: g.params?.negativePrompt || '', notes: '', imageIds: [g.id], seed: g.seed ?? null, at: Date.now() }];
      p.turns = [{ role: 'user', content: `Idée : ${p.idea}` }, { role: 'assistant', content: JSON.stringify({ prompt: g.prompt, negative_prompt: g.params?.negativePrompt || '' }) }];
      if (g.seed !== null && g.seed !== undefined) {
        p.seedMode = 'fixed';
        p.seed = g.seed;
      }
      if (st.providers.some((x) => x.id === g.providerId && x.enabled)) p.providerId = g.providerId;
    });
    s.toast(t('Paire chargée dans le Studio (graine fixée).'), 'success');
  }

  /** Glisser-déposer / bouton « référence » depuis la galerie : ajoute à la liste « Images de référence » du Studio (ou du workflow ComfyUI choisi). */
  function addGalleryAsReference(g: GalleryImage, dataUrl: string) {
    const id = s.addRefImage(dataUrl, `galerie-${g.prompt.slice(0, 30)}`);
    s.updateSettings((st) => {
      if (workflow) {
        const w = st.comfyWorkflows.find((x) => x.id === workflow.id);
        if (w) w.refImageIds = [...(w.refImageIds || []), id];
      } else st.promptStudio.refImageIds = [...(st.promptStudio.refImageIds || []), id];
    });
    s.toast(t('Image ajoutée aux références'), 'success');
  }
  function sendGalleryToChat(g: GalleryImage, dataUrl: string) {
    const id = s.newConversation();
    s.updateConversation(id, (c) => (c.title = g.prompt.slice(0, 50) || 'Image'));
    window.setTimeout(() => {
      s.updateConversation(id, (c) => c.messages.push({ id: uid(), role: 'user', content: t('Décris cette image.'), createdAt: Date.now(), attachments: [{ id: uid(), kind: 'image', name: 'image.png', mime: 'image/png', size: dataUrl.length, dataUrl }] }));
    }, 0);
    s.toast(t('Image envoyée dans une nouvelle conversation (utilisez un modèle vision et "Régénérer")'), 'info');
  }

  /** Envoie le prompt courant au panneau Image classique. */
  function toImagePanel() {
    if (!current) return;
    s.updateSettings((st) => {
      st.imageDefaults.prompt = current.prompt;
      st.imageDefaults.negativePrompt = current.negative;
      if (target) st.imageProvider = target.id;
      if (current.seed !== null) st.imageDefaults.seed = current.seed;
    });
    s.setView('image');
  }

  /** Envoie le prompt courant (et le cahier des charges) au panneau Vidéo. */
  function toVideoPanel() {
    if (!current) return;
    s.updateSettings((st) => {
      const v = st.videoDefaults;
      v.prompt = current.prompt;
      v.negativePrompt = current.negative;
      v.duration = Math.min(45, Math.max(2, clampVideoDuration(vSpec.id, ps.videoDuration)));
      v.audio = ps.videoAudio !== 'none';
      if (['16:9', '9:16', '4:3', '3:4', '1:1'].includes(ps.videoRatio)) v.ratio = ps.videoRatio as typeof v.ratio;
      v.refImageIds = [...(ps.refImageIds || [])];
    });
    s.toast(t('Prompt envoyé au panneau Vidéo'), 'success');
    s.setView('video');
  }

  /** Remplit « Rôle des références » depuis les noms (et catégories) des images actuellement choisies — n'écrase le texte que si on clique, jamais tout seul. */
  function autofillVideoRefs() {
    const ids = ps.refImageIds || [];
    const CATEGORY_LABEL: Record<string, string> = { personnage: t('Personnage'), lieu: t('Lieu'), objet: t('Objet') };
    const lines = ids
      .map((id, i) => {
        const r = s.refImages[id];
        if (!r) return null;
        const cat = r.category ? ` (${CATEGORY_LABEL[r.category]})` : '';
        return `@Image${i + 1} = ${r.name}${cat}`;
      })
      .filter((x): x is string => !!x);
    if (!lines.length) return s.toast(t('Ajoutez d\'abord des images de référence.'), 'info');
    setPS({ videoRefs: lines.join(' ; ') });
    s.toast(t('Rôle des références rempli depuis les références.'), 'success');
  }

  /** Change de volet (image / vidéo) : chaque volet garde sa session, mise de côté puis restaurée au retour. */
  function switchMode(m: 'image' | 'video') {
    if (m === ps.mode || busy) return;
    const other = ps.modeStash;
    setPS({
      mode: m,
      idea: other?.idea ?? '',
      turns: other?.turns ?? [],
      versions: other?.versions ?? [],
      modeStash: { idea: ps.idea, turns: ps.turns, versions: ps.versions },
    });
    setError('');
    setInstruction('');
  }

  const busy = writing || generating;
  const thumbs = (ids: string[]) => ids.map((id) => galleryById.get(id)).filter(Boolean) as GalleryImage[];

  return (
    <div className="main-col">
      <header className="header bordered">
        {!s.sidebarOpen && (
          <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
            <Icon name="sidebar" />
          </button>
        )}
        <Icon name="wand" />
        <span className="header-title">{t('Studio de prompts')}</span>
        <span className="header-spacer" />
        <button
          className="btn small ghost"
          disabled={busy}
          onClick={async () => {
            if (!ps.versions.length || (await s.confirm(t('Commencer une nouvelle session ? Les versions en cours seront effacées (les images restent dans la galerie).'))))
              setPS({ idea: '', turns: [], versions: [] });
          }}
        >
          <Icon name="plus" size={14} /> {t('Nouvelle session')}
        </button>
      </header>
      <div className="image-view">
        {/* Colonne de gauche : idée, modèle de chat, cible image, réglages */}
        <div className="image-form">
          <div className="field">
            <Segmented<'image' | 'video'>
              value={ps.mode}
              options={[
                { value: 'image', label: t('Image') },
                { value: 'video', label: t('Vidéo') },
              ]}
              onChange={switchMode}
            />
          </div>
          <div className="field">
            <label>{isVideo ? t('Votre scène') : t('Votre idée')}</label>
            <textarea
              className="textarea"
              rows={4}
              data-field="studio-idea"
              value={ps.idea}
              placeholder={isVideo ? t('Ex. : la robote arrose la graine pendant que la créature observe, plans courts, ambiance douce') : t('Ex. : un vieux phare breton sous l\'orage, ambiance mystérieuse')}
              onChange={(e) => setPS({ idea: e.target.value })}
              onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && writePrompt()}
            />
          </div>
          <div className="field">
            <label>{t('Image à analyser (facultatif)')}</label>
            <RefImagesPicker
              ids={ps.inspireImageIds || []}
              onChange={(ids) => setPS({ inspireImageIds: ids })}
              max={4}
              galleryDrop
              hint={t("Pour manquer moins d'idées : le modèle de chat regarde l'image et complète votre suggestion (ou propose lui-même une animation / un changement si l'idée est vide). Nécessite un modèle de chat « vision ».")}
            />
          </div>
          <button className="btn primary block" data-field="studio-write" disabled={busy || (!ps.idea.trim() && !(ps.inspireImageIds || []).length)} onClick={() => writePrompt()}>
            <Icon name={writing ? 'loader' : 'sparkle'} size={16} className={writing ? 'spin' : ''} /> {ps.versions.length ? t('Réécrire le prompt depuis l\'idée') : t('Écrire le prompt')}
          </button>

          <div className="section-title" style={{ marginTop: 20 }}>{t('Modèle de chat (rédacteur)')}</div>
          <button className="btn block" onClick={() => setPicker(true)} style={{ justifyContent: 'flex-start' }}>
            {chatProvider && <span className="status-dot" style={{ background: CATEGORY_COLOR[chatProvider.category] }} />}
            <span className="ellipsis">{chatModel ? `${chatModel.name} · ${chatProvider?.name}` : t('Choisir…')}</span>
            {!ps.chatModel && <span className="badge" style={{ marginLeft: 'auto' }}>{t('global')}</span>}
          </button>
          <div className="field" style={{ marginTop: 10 }}>
            <label>{t('Créativité (température)')}</label>
            <Slider value={ps.temperature} min={0} max={1.5} step={0.05} onChange={(v) => setPS({ temperature: v })} />
          </div>
          <div className="field">
            <label>{t('Consignes permanentes (optionnel)')}</label>
            <textarea className="textarea" rows={2} style={{ minHeight: 50 }} value={ps.extraInstructions} placeholder={t('Ex. : toujours en anglais, style aquarelle, pas de personnages')} onChange={(e) => setPS({ extraInstructions: e.target.value })} />
          </div>

          {isVideo ? (
            <>
              <div className="section-title">{t('Cible vidéo')}</div>
              <div className="field">
                <label>{t('Modèle de génération vidéo')}</label>
                <select
                  className="select"
                  data-field="studio-video-model"
                  value={vSpec.id}
                  onChange={(e) => {
                    const id = e.target.value as VideoModelId;
                    setPS({ videoModel: id, videoDuration: VIDEO_MODELS[id].defaultDuration });
                  }}
                >
                  {VIDEO_MODEL_ORDER.map((id) => (
                    <option key={id} value={id}>
                      {VIDEO_MODELS[id].label}
                    </option>
                  ))}
                </select>
                <div className="hint">{t('Durée max. indicative : {n} s. Ajustez selon la version réellement utilisée.', { n: vSpec.maxDuration })}</div>
              </div>
              <div className="field">
                <label>{t('Entrée du modèle')}</label>
                <select className="select" value={ps.videoInput} onChange={(e) => setPS({ videoInput: e.target.value as VideoInputMode })}>
                  {(Object.keys(VIDEO_INPUT_LABELS) as VideoInputMode[]).map((k) => (
                    <option key={k} value={k}>
                      {t(VIDEO_INPUT_LABELS[k])}
                    </option>
                  ))}
                </select>
              </div>
              {ps.videoInput === 'refs' && (
                <div className="field">
                  <div className="row" style={{ alignItems: 'baseline', gap: 8 }}>
                    <label className="grow">{t('Rôle des références (dans l\'ordre)')}</label>
                    <button className="btn small ghost" type="button" onClick={autofillVideoRefs}>
                      <Icon name="sparkle" size={13} /> {t('Auto-remplir')}
                    </button>
                  </div>
                  <textarea
                    className="textarea"
                    rows={3}
                    style={{ minHeight: 60 }}
                    data-field="studio-video-refs"
                    value={ps.videoRefs}
                    placeholder={t('Ex. : @Image1 = la robote Jardinière (identité) ; @Image2 = le décor ; @Image5 = dernière image de la séquence précédente')}
                    onChange={(e) => setPS({ videoRefs: e.target.value })}
                  />
                  <div className="hint">{t('Syntaxe de citation : {s}', { s: vSpec.refSyntax })}</div>
                </div>
              )}
              <div className="grid-2">
                <div className="field">
                  <label>{t('Durée (secondes)')}</label>
                  <input
                    className="input"
                    type="number"
                    min={vSpec.minDuration}
                    max={vSpec.maxDuration}
                    value={ps.videoDuration}
                    onChange={(e) => setPS({ videoDuration: Number(e.target.value) || vSpec.defaultDuration })}
                    onBlur={() => setPS({ videoDuration: clampVideoDuration(vSpec.id, ps.videoDuration) })}
                  />
                </div>
                <div className="field">
                  <label>{t('Nombre de plans')}</label>
                  <select className="select" value={ps.videoShots} onChange={(e) => setPS({ videoShots: Number(e.target.value) })}>
                    <option value={0}>{t('Au choix du modèle')}</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label>{t('Format')}</label>
                  <select className="select" value={ps.videoRatio} onChange={(e) => setPS({ videoRatio: e.target.value })}>
                    {VIDEO_RATIOS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>{t('Son')}</label>
                  <select className="select" value={ps.videoAudio} onChange={(e) => setPS({ videoAudio: e.target.value as VideoAudioMode })}>
                    {(Object.keys(VIDEO_AUDIO_LABELS) as VideoAudioMode[]).map((k) => (
                      <option key={k} value={k}>
                        {t(VIDEO_AUDIO_LABELS[k])}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="hint">
                {hasNeg ? t('Ce modèle accepte un prompt négatif : il sera proposé avec le prompt.') : t('Ce modèle intègre ses contraintes dans le prompt (pas de prompt négatif séparé).')}
              </div>
            </>
          ) : (
            <>
          <div className="section-title">{t('Cible image')}</div>
          {!imageProviders.length ? (
            <div className="hint">
              {t("Aucun fournisseur d'images actif.")}{' '}
              <a href="#" onClick={(e) => (e.preventDefault(), s.setView('settings', 'providers'))}>
                {t('En ajouter un')}
              </a>
            </div>
          ) : (
            <>
              <div className="field">
                <label>{t('Fournisseur')}</label>
                <select className="select" data-field="studio-provider" value={target?.id} onChange={(e) => setPS({ providerId: e.target.value, workflowId: '', model: '' })}>
                  {imageProviders.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              {isComfy ? (
                <div className="field">
                  <label>{t('Workflow')}</label>
                  <select className="select" data-field="studio-workflow" value={workflow ? ps.workflowId : ''} onChange={(e) => setPS({ workflowId: e.target.value })}>
                    <option value="">{t('Workflow intégré (texte → image avec un checkpoint)')}</option>
                    {settings.comfyWorkflows
                      .filter((w) => (w.kind || 'image') === 'image')
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                  </select>
                  {!workflow && (
                    <select className="select" style={{ marginTop: 4 }} value={ps.model || settings.imageDefaults.model} onChange={(e) => setPS({ model: e.target.value })}>
                      <option value="">{t('— checkpoint —')}</option>
                      {target?.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : (
                target?.models.length ? (
                  <div className="field">
                    <label>{t('Modèle')}</label>
                    <select className="select" data-field="studio-model" value={ps.model} onChange={(e) => setPS({ model: e.target.value })}>
                      <option value="">{t('(par défaut)')}</option>
                      {target.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null
              )}
              {/* Images de référence : celles du workflow ComfyUI choisi, sinon celles du Studio */}
              <RefImagesPicker
                ids={workflow ? workflow.refImageIds || [] : ps.refImageIds || []}
                onChange={(ids) =>
                  s.updateSettings((st) => {
                    if (workflow) {
                      const w = st.comfyWorkflows.find((x) => x.id === workflow.id);
                      if (w) w.refImageIds = ids;
                    } else st.promptStudio.refImageIds = ids;
                  })
                }
                max={target?.adapter === 'openai-images' && ps.model === 'dall-e-2' ? 1 : 8}
                galleryDrop
                numbered={isVideo}
                hint={t('Cohérence de personnage : ajoutez l\'image du personnage puis décrivez chaque nouvelle scène ; pour une character sheet, demandez « plusieurs vues du même personnage ».')}
              />
              {target?.adapter === 'openai-images' && ps.model !== 'dall-e-2' && ps.model !== 'dall-e-3' && (
                <FidelitySelect model={ps.model || settings.imageDefaults.model} value={settings.imageDefaults.inputFidelity} onChange={(v) => s.updateSettings((st) => void (st.imageDefaults.inputFidelity = v))} />
              )}
              <div className="field">
                <label>{t('Style de prompt')}</label>
                <select className="select" data-field="studio-style" value={ps.style} onChange={(e) => setPS({ style: e.target.value as PromptStudioSettings['style'] })}>
                  <option value="auto">
                    {t('Automatique')} — {t(STYLE_LABELS[autoStyle])}
                  </option>
                  {(Object.keys(STYLE_LABELS) as PromptStyle[]).map((k) => (
                    <option key={k} value={k}>
                      {t(STYLE_LABELS[k])}
                    </option>
                  ))}
                </select>
                <div className="hint">{t('Le prompt est rédigé selon les conventions du modèle cible (langage naturel, mots-clés pondérés, prompt négatif ou non).')}</div>
              </div>
              <div className="field">
                <label>{t('Taille')}</label>
                <select
                  className="select"
                  value={sizes.options.includes(ps.size) || (ps.size === 'custom' && sizes.allowCustom) ? ps.size : sizes.options[0]}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPS(/^\d+x\d+$/.test(v) ? { size: v, width: Number(v.split('x')[0]), height: Number(v.split('x')[1]) } : { size: v });
                  }}
                >
                  {sizes.options.map((o) => (
                    <option key={o} value={o}>
                      {sizeLabel(o)}
                    </option>
                  ))}
                  {sizes.allowCustom && <option value="custom">{t(sizeLabel('custom'))}</option>}
                </select>
                {ps.size === 'custom' && (
                  <div className="row" style={{ marginTop: 6 }}>
                    <input className="input" type="number" min={64} step={16} value={ps.width} onChange={(e) => setPS({ width: Number(e.target.value) })} aria-label={t('Largeur')} />
                    <span className="muted">×</span>
                    <input className="input" type="number" min={64} step={16} value={ps.height} onChange={(e) => setPS({ height: Number(e.target.value) })} aria-label={t('Hauteur')} />
                  </div>
                )}
              </div>
              <div className="grid-2">
                <div className="field">
                  <label>{t("Nombre d'images")}</label>
                  <input className="input" type="number" min={1} max={8} value={ps.count} onChange={(e) => setPS({ count: Math.max(1, Math.min(8, Number(e.target.value) || 1)) })} />
                </div>
                <div className="field">
                  <label>{t('Graine')}</label>
                  <div className="row">
                    <select className="select" value={ps.seedMode} onChange={(e) => setPS({ seedMode: e.target.value as 'random' | 'fixed' })}>
                      <option value="random">{t('aléatoire')}</option>
                      <option value="fixed">{t('fixe')}</option>
                    </select>
                  </div>
                  {ps.seedMode === 'fixed' && <input className="input" style={{ marginTop: 4 }} type="number" value={ps.seed} onChange={(e) => setPS({ seed: Number(e.target.value) })} aria-label={t('Graine')} />}
                </div>
              </div>
              <Switch checked={ps.autoGenerate} onChange={(v) => setPS({ autoGenerate: v })} label={t("Générer l'image automatiquement après chaque prompt")} />
            </>
          )}
            </>
          )}
          <button className="btn small ghost" style={{ marginTop: 12 }} onClick={() => setPS({ ...DEFAULT_PROMPT_STUDIO, mode: ps.mode, modeStash: ps.modeStash, inspireImageIds: ps.inspireImageIds, idea: ps.idea, turns: ps.turns, versions: ps.versions })}>
            <Icon name="reset" size={13} /> {t('Réglages par défaut')}
          </button>
        </div>

        {/* Colonne de droite : prompt produit, génération, affinage, historique, paires sauvegardées */}
        <div className="image-results">
          {error && (
            <div className="error-box" style={{ marginBottom: 12 }}>
              <Icon name="alert" size={18} />
              <div>{error}</div>
            </div>
          )}
          {writing && (
            <div className="card">
              <div className="row small">
                <Icon name="loader" className="spin" size={14} /> {t('Le modèle rédige le prompt…')}
                <button className="btn small ghost" style={{ marginLeft: 'auto' }} onClick={() => ctrl.current?.abort()}>
                  {t('Arrêter')}
                </button>
              </div>
              {live && <pre className="mono small" style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0' }}>{live}</pre>}
            </div>
          )}

          {!current && !writing ? (
            <div className="empty-state">
              <div className="big">🪄</div>
              <p>
                {isVideo
                  ? t('Décrivez votre scène à gauche : le modèle de chat écrit un prompt vidéo adapté au modèle choisi (plans chronométrés, références, son), prêt à copier ou à envoyer au panneau Vidéo.')
                  : t("Décrivez votre idée à gauche : le modèle de chat la transforme en prompt adapté à la cible, puis « Générer l'image » l'envoie au fournisseur choisi.")}
              </p>
            </div>
          ) : (
            current && (
              <>
                <div className="section-title">
                  {isVideo ? t('Prompt vidéo') : t('Prompt')} — {t('version {n}', { n: ps.versions.length })} · {isVideo ? vSpec.label : t(STYLE_LABELS[style])}
                </div>
                <div className="field">
                  <textarea className="textarea" rows={isVideo ? 14 : 5} data-field="studio-prompt" value={current.prompt} onChange={(e) => editCurrent({ prompt: e.target.value })} />
                </div>
                {(hasNeg || current.negative) && (
                  <div className="field">
                    <label>{t('Prompt négatif')}</label>
                    <textarea className="textarea" rows={2} style={{ minHeight: 50 }} data-field="studio-negative" value={current.negative} onChange={(e) => editCurrent({ negative: e.target.value })} />
                  </div>
                )}
                {current.notes && <div className="hint" style={{ marginBottom: 10 }}>💡 {current.notes}</div>}
                <div className="row wrap" style={{ marginBottom: 14 }}>
                  {isVideo ? (
                    <button className="btn primary" data-field="studio-send-video" disabled={busy || !current.prompt.trim()} onClick={toVideoPanel}>
                      <Icon name="video" size={16} /> {t('Envoyer au panneau Vidéo')}
                    </button>
                  ) : generating ? (
                    <button className="btn" onClick={() => ctrl.current?.abort()}>
                      <Icon name="stop" size={14} /> {t('Annuler')}
                    </button>
                  ) : (
                    <button className="btn primary" data-field="studio-generate" disabled={busy || !target || !current.prompt.trim()} onClick={generate}>
                      <Icon name="image" size={16} /> {t("Générer l'image")}
                    </button>
                  )}
                  <button className="btn" onClick={() => copyText(isVideo && current.negative ? `${current.prompt}\n\nNegative: ${current.negative}` : current.prompt).then(() => s.toast(t('Prompt copié'), 'success'))}>
                    <Icon name="copy" size={14} /> {t('Copier')}
                  </button>
                  {!isVideo && (
                    <button className="btn" onClick={toImagePanel}>
                      <Icon name="sliders" size={14} /> {t('Ouvrir dans le panneau Image')}
                    </button>
                  )}
                  <span className="muted small">→ {targetLabel}</span>
                </div>
                {generating && !isVideo && (
                  <div className="row small" style={{ marginBottom: 12 }}>
                    <Icon name="loader" className="spin" size={14} /> {t('Génération en cours…')}
                  </div>
                )}

                {!isVideo && current.imageIds.length > 0 && (
                  <div className="gen-images" style={{ marginBottom: 16 }} data-field="studio-results">
                    {thumbs(current.imageIds).map((g) => (
                      <div key={g.id} className="gallery-item">
                        <GalleryThumb src={g.dataUrl} alt={g.prompt} onClick={() => openZoom(g.dataUrl)} />
                        <div className="g-actions">
                          <span className="muted small ellipsis grow">
                            {t('graine')} {g.seed ?? '—'}
                          </span>
                          <button
                            className="icon-btn sm"
                            data-field="studio-use-ref"
                            title={t('Utiliser comme image de référence (cohérence de personnage)')}
                            onClick={async () => {
                              const full = await fullDataUrl(g.dataUrl);
                              if (!full) return s.toast(t('Fichier de cette image introuvable.'), 'error');
                              const id = s.addRefImage(full, `studio-${g.prompt.slice(0, 30)}`);
                              s.updateSettings((st) => {
                                if (workflow) {
                                  const w = st.comfyWorkflows.find((x) => x.id === workflow.id);
                                  if (w) w.refImageIds = [...(w.refImageIds || []), id];
                                } else st.promptStudio.refImageIds = [...(st.promptStudio.refImageIds || []), id];
                              });
                              s.toast(t('Image ajoutée aux références'), 'success');
                            }}
                          >
                            <Icon name="user" size={14} />
                          </button>
                          <button className={`btn small ${g.saved ? 'primary' : ''}`} data-field="studio-save" title={t('Sauvegarder la paire prompt + image')} onClick={() => s.updateImage(g.id, { saved: !g.saved })}>
                            {g.saved ? '★' : '☆'} {g.saved ? t('Sauvegardée') : t('Sauvegarder')}
                          </button>
                          <button className="icon-btn sm" title={t('Télécharger')} onClick={async () => {
                              const full = await fullDataUrl(g.dataUrl);
                              if (full) downloadDataUrl(`studio-${g.id}.png`, full);
                            }}>
                            <Icon name="download" size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="section-title">{t('Affiner le prompt')}</div>
                <div className="row wrap" style={{ gap: 6, marginBottom: 8 }}>
                  {(isVideo ? VIDEO_REFINE_PRESETS : REFINE_PRESETS).map((r) => (
                    <button key={r} className="tag-chip" disabled={busy} onClick={() => writePrompt(t(r))}>
                      {t(r)}
                    </button>
                  ))}
                </div>
                <div className="row">
                  <input
                    className="input"
                    data-field="studio-refine"
                    value={instruction}
                    placeholder={isVideo ? t('Ex. : caméra plus lente, ajoute un plan de coupe sur les mains') : t('Ex. : ajoute un bateau au loin, cadrage plus large')}
                    onChange={(e) => setInstruction(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && instruction.trim() && !busy && writePrompt(instruction.trim())}
                  />
                  <button className="btn" data-field="studio-refine-send" disabled={busy || !instruction.trim()} onClick={() => writePrompt(instruction.trim())}>
                    <Icon name="send" size={14} /> {t('Affiner')}
                  </button>
                </div>

                {ps.versions.length > 1 && (
                  <>
                    <div className="section-title" style={{ marginTop: 22 }}>{t('Historique des versions')}</div>
                    {[...ps.versions].reverse().slice(1).map((v, i) => (
                      <div key={v.id} className="card" style={{ padding: '10px 12px' }}>
                        <div className="row">
                          <strong className="small">
                            v{ps.versions.length - 1 - i} · {v.instruction}
                          </strong>
                          <span className="grow" />
                          <button
                            className="btn small"
                            disabled={busy}
                            onClick={() => s.updateSettings((st) => void (st.promptStudio.versions = [...st.promptStudio.versions, { ...v, id: uid(), instruction: t('Retour à la v{n}', { n: ps.versions.length - 1 - i }), imageIds: [], at: Date.now() }]))}
                          >
                            <Icon name="reset" size={13} /> {t('Revenir à cette version')}
                          </button>
                        </div>
                        <div className="hint" style={{ marginTop: 4 }}>{v.prompt}</div>
                        {v.imageIds.length > 0 && (
                          <div className="row wrap" style={{ marginTop: 6, gap: 6 }}>
                            {thumbs(v.imageIds).map((g) => (
                              <GalleryThumb key={g.id} src={g.dataUrl} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 6, cursor: 'zoom-in' }} onClick={() => openZoom(g.dataUrl)} />
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </>
                )}
              </>
            )
          )}

          {!isVideo && (
            <>
          <div className="section-title" style={{ marginTop: 26 }}>
            {t('Paires sauvegardées')} ({saved.length})
          </div>
          {!saved.length ? (
            <div className="hint">{t('Cliquez sur « ☆ Sauvegarder » sous une image pour garder la paire prompt + image (avec sa graine).')}</div>
          ) : (
            <div className="gallery" data-field="studio-saved">
              {saved.map((g) => (
                <div key={g.id} className="gallery-item">
                  <GalleryThumb src={g.dataUrl} alt={g.prompt} onClick={() => openZoom(g.dataUrl)} />
                  <div className="cap-text" title={g.prompt}>
                    {g.prompt}
                  </div>
                  <div className="hint" style={{ padding: '0 10px' }}>
                    {g.providerName}
                    {g.workflowName ? ` · ${g.workflowName}` : ''} · {t('graine')} {g.seed ?? '—'}
                  </div>
                  <div className="g-actions">
                    <button className="btn small" onClick={() => reusePair(g)}>
                      <Icon name="refresh" size={13} /> {t('Réutiliser')}
                    </button>
                    <span className="grow" />
                    <button className="icon-btn sm" title={t('Copier le prompt')} onClick={() => copyText(g.prompt).then(() => s.toast(t('Prompt copié'), 'success'))}>
                      <Icon name="copy" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Retirer des paires sauvegardées')} onClick={() => s.updateImage(g.id, { saved: false })}>
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
            </>
          )}

          <div className="section-title" style={{ marginTop: 26 }}>{t('Galerie')}</div>
          <GalleryPanel actions={{ asReference: addGalleryAsReference, reuse: reusePair, sendToChat: sendGalleryToChat }} dragToRefs />
        </div>
      </div>
      {picker && <ModelPicker value={chatRef} title={t('Modèle qui rédige les prompts')} onSelect={(r) => setPS({ chatModel: r })} onClose={() => setPicker(false)} />}
      {zoom && <Lightbox src={zoom} onClose={() => (zoom.startsWith('blob:') && URL.revokeObjectURL(zoom), setZoom(null))} />}
    </div>
  );
}
