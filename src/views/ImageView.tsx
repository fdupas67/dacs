/**
 * Panneau Image : formulaire complet (fournisseur, modèle/checkpoint, prompt, prompt négatif,
 * ratio/taille, nombre, steps, CFG, seed, sampler, qualité/style) et galerie des images générées.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Lightbox, Slider } from '../components/ui';
import { useT } from '../i18n';
import { copyText, downloadDataUrl, uid } from '../lib/util';
import { RefImagesPicker } from '../components/RefImagesPicker';
import { FidelitySelect } from '../components/FidelitySelect';
import { describeTargets, resolveImageMaps, resolveTargets } from '../providers/images/comfyWorkflow';
import { isGptImage, prepareImageParams, sizeChoicesFor, sizeLabel } from '../providers/images/sizes';
import { imageAdapterOf } from '../providers/registry';
import type { GalleryImage, ImageParams } from '../providers/types';
import { DEFAULT_IMAGE } from '../store/defaults';
import { describeError, useStore } from '../store/store';

/** Qualités et fonds proposés pour GPT-Image (transmis tels quels à l'API). */
const GPT_QUALITIES = ['auto', 'low', 'medium', 'high', 'xhigh', 'max'];
const GPT_BACKGROUNDS = ['auto', 'transparent', 'opaque'];

export function ImageView() {
  const t = useT();
  const s = useStore();
  const providers = s.settings.providers.filter((p) => p.kind === 'image' && p.enabled);
  const provider = providers.find((p) => p.id === s.settings.imageProvider) || providers[0];
  const ip = s.settings.imageDefaults;
  const [samplers, setSamplers] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [lastBatch, setLastBatch] = useState<string[]>([]);
  const [zoom, setZoom] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const ctrl = useRef<AbortController | null>(null);

  const set = <K extends keyof ImageParams>(k: K, v: ImageParams[K]) => s.updateSettings((st) => void (st.imageDefaults[k] = v));
  const isSD = provider && (provider.adapter === 'a1111' || provider.adapter === 'comfyui' || provider.adapter === 'mock-image');
  const isOpenAI = provider?.adapter === 'openai-images';
  const isFlux = provider?.adapter === 'flux-bfl';
  const isComfy = provider?.adapter === 'comfyui';
  const currentWorkflow = isComfy ? s.settings.comfyWorkflows.find((w) => w.id === ip.workflowId) : undefined;

  /** Met à jour les références : dans le workflow choisi (mémorisées avec lui) ou dans le panneau. */
  const setRefs = (ids: string[]) =>
    s.updateSettings((st) => {
      if (currentWorkflow) {
        const w = st.comfyWorkflows.find((x) => x.id === currentWorkflow.id);
        if (w) w.refImageIds = ids;
      } else st.imageDefaults.refImageIds = ids;
    });
  /** Explication de l'usage des références selon la cible. */
  const refHint = (() => {
    if (!provider) return '';
    if (currentWorkflow) {
      const maps = resolveImageMaps(currentWorkflow);
      if (!maps.length) return t('Ce workflow n\'a pas de nœud « Load Image » : les références ne seront pas utilisées.');
      return t('Correspondance : {m}. Modifiable dans Réglages → Fournisseurs → ComfyUI → Workflows.', { m: maps.map((m) => (m.slot >= 0 ? `${t('Réf. {n}', { n: m.slot + 1 })} → ${t('nœud')} ${m.nodeId}` : `${t('nœud')} ${m.nodeId} : ${t('image du workflow')}`)).join(', ') });
    }
    switch (provider.adapter) {
      case 'openai-images':
        return ip.model === 'dall-e-3' ? t("DALL·E 3 n'accepte pas d'image de référence.") : t('Avec des références, GPT-Image passe en mode édition (/images/edits) : idéal pour garder un personnage d\'une scène à l\'autre.');
      case 'comfyui':
        return t('Workflow intégré : la 1re référence sert de point de départ (image → image).');
      case 'a1111':
        return t('Image → image (img2img) à partir des références, masque possible.');
      case 'flux-bfl':
        return t('Flux Kontext : édition de la référence ; autres modèles Flux : référence de style.');
      case 'imagen':
        return t("Imagen n'accepte pas d'image de référence.");
      default:
        return t('Le générateur démo superpose la référence (démonstration).');
    }
  })();

  // Chargement des modèles et échantillonneurs du fournisseur choisi
  useEffect(() => {
    if (!provider) return;
    if (!provider.models.length) s.refreshModels(provider.id, true).catch(() => {});
    const ad = imageAdapterOf(provider);
    if (ad.listSamplers) ad.listSamplers(provider).then(setSamplers).catch(() => setSamplers([]));
    else setSamplers([]);
    if (provider.id !== s.settings.imageProvider) s.updateSettings((st) => void (st.imageProvider = provider.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider?.id]);

  // Choix d'un modèle par défaut — seulement si le champ est vide ou contient le modèle d'un AUTRE fournisseur.
  // Un identifiant saisi à la main (ex. gpt-image-2.6-flare, absent de la liste) est conservé.
  useEffect(() => {
    if (!provider?.models.length || provider.models.some((m) => m.id === ip.model)) return;
    const fromOtherProvider = s.settings.providers.some((p) => p.id !== provider.id && p.kind === 'image' && p.models.some((m) => m.id === ip.model));
    if (!ip.model || fromOtherProvider) set('model', provider.models[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider?.models]);

  // Tailles valides pour le fournisseur / modèle sélectionné ; une taille non proposée est remplacée
  const sizes = sizeChoicesFor(provider, ip.model);
  const gptImage = isGptImage(provider, ip.model);
  useEffect(() => {
    const ok = sizes.options.includes(ip.size) || (ip.size === 'custom' && sizes.allowCustom);
    if (provider && !ok) set('size', sizes.options.includes('1024x1024') ? '1024x1024' : sizes.options[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider?.id, ip.model]);

  if (!providers.length) {
    return (
      <div className="main-col">
        <header className="header bordered">
          {!s.sidebarOpen && (
            <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
              <Icon name="sidebar" />
            </button>
          )}
          <span className="header-title">{t('Images')}</span>
        </header>
        <div className="empty-state">
          <div className="big">🎨</div>
          <h3>{t('Aucun modèle d\'image configuré')}</h3>
          <p>{t('Le panneau Image s\'active dès qu\'un fournisseur d\'images est ajouté et activé : OpenAI (GPT-Image / DALL·E), Stable Diffusion local (ComfyUI, Automatic1111), Flux, Google Imagen, ou le générateur démo.')}</p>
          <button className="btn primary" onClick={() => s.setView('settings', 'providers')}>
            <Icon name="plug" size={16} /> {t('Ajouter un fournisseur d\'images')}
          </button>
        </div>
      </div>
    );
  }

  async function generate() {
    if (!provider || !ip.prompt.trim()) return;
    setRunning(true);
    setError('');
    ctrl.current = new AbortController();
    try {
      // La taille choisie (préréglage, auto ou Custom) est convertie pour la requête
      const params = prepareImageParams(ip, provider, s.settings.comfyWorkflows, useStore.getState().refImages);
      const imgs = await imageAdapterOf(provider).generate(provider, params, ctrl.current.signal);
      if (!imgs.length) throw new Error(t("Le fournisseur n'a renvoyé aucune image."));
      if ((imgs as string[] & { notice?: string }).notice) s.toast((imgs as string[] & { notice?: string }).notice!, 'info');
      setLastBatch(imgs);
      s.addImages(imgs.map((d) => ({ id: uid(), dataUrl: d, prompt: ip.prompt, params: { ...params, workflow: undefined, refImages: undefined, mask: undefined }, providerId: provider.id, providerName: provider.name, createdAt: Date.now() })));
    } catch (e: any) {
      setError(describeError(e, provider));
    } finally {
      setRunning(false);
    }
  }

  const reuse = (g: GalleryImage) => {
    s.updateSettings((st) => {
      st.imageDefaults = { ...st.imageDefaults, ...g.params };
      if (st.providers.some((p) => p.id === g.providerId && p.enabled)) st.imageProvider = g.providerId;
    });
    s.toast(t('Prompt et réglages rechargés'), 'success');
  };

  const sendToChat = (g: GalleryImage) => {
    const id = s.newConversation();
    s.updateConversation(id, (c) => (c.title = g.prompt.slice(0, 50) || 'Image'));
    window.setTimeout(() => {
      // Ajoute l'image comme pièce jointe d'un message prêt à être complété
      s.updateConversation(id, (c) => c.messages.push({ id: uid(), role: 'user', content: t('Décris cette image.'), createdAt: Date.now(), attachments: [{ id: uid(), kind: 'image', name: 'image.png', mime: 'image/png', size: g.dataUrl.length, dataUrl: g.dataUrl }] }));
    }, 0);
    s.toast(t('Image envoyée dans une nouvelle conversation (utilisez un modèle vision et "Régénérer")'), 'info');
  };

  const gallery = s.gallery.filter((g) => !filter || g.prompt.toLowerCase().includes(filter.toLowerCase()) || g.providerName.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="main-col">
      <header className="header bordered">
        {!s.sidebarOpen && (
          <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
            <Icon name="sidebar" />
          </button>
        )}
        <Icon name="image" />
        <span className="header-title">{t('Génération d\'images')}</span>
        <span className="header-spacer" />
        <span className="muted small">{t('{n} image(s) dans la galerie', { n: s.gallery.length })}</span>
      </header>
      <div className="image-view">
        <div className="image-form">
          <div className="field">
            <label>{t('Fournisseur')}</label>
            <select className="select" value={provider?.id} onChange={(e) => s.updateSettings((st) => void (st.imageProvider = e.target.value))}>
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
                <button className="btn small ghost" onClick={() => s.setView('settings', 'providers')}>
                  <Icon name="settings" size={13} /> {t('Gérer les workflows')}
                </button>
              </label>
              <select className="select" data-field="workflow" aria-label={t('Workflow')} value={currentWorkflow ? ip.workflowId : ''} onChange={(e) => set('workflowId', e.target.value)}>
                <option value="">{t('Workflow intégré (texte → image avec un checkpoint)')}</option>
                {s.settings.comfyWorkflows.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <div className="hint">
                {currentWorkflow
                  ? t('Le prompt est injecté dans : {target}. Graine neuve à chaque génération ; le modèle utilisé est celui du workflow.', { target: describeTargets(resolveTargets(currentWorkflow)) })
                  : s.settings.comfyWorkflows.length
                    ? t('Choisissez un de vos workflows, ou le workflow intégré simple.')
                    : t('Importez vos propres workflows (JSON « Save (API Format) ») dans Réglages → Fournisseurs → ComfyUI.')}
              </div>
            </div>
          )}
          {(!isComfy || !currentWorkflow) && (
          <div className="field">
            <label>
              {isComfy ? t('Checkpoint (workflow intégré)') : isSD ? t('Modèle / checkpoint') : t('Modèle')}
              <button className="icon-btn sm" title={t('Rafraîchir')} onClick={() => provider && s.refreshModels(provider.id).catch(() => {})}>
                <Icon name="refresh" size={13} />
              </button>
            </label>
            <div className="row">
              <select className="select" value={ip.model} onChange={(e) => set('model', e.target.value)}>
                {!provider?.models.some((m) => m.id === ip.model) && <option value={ip.model}>{ip.model || t('(par défaut)')}</option>}
                {provider?.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            {isComfy ? (
              <div className="hint">{t("Seuls les checkpoints d'image du dossier models/checkpoints sont listés (sans VAE, CLIP, LoRA, upscalers, modèles audio ni fichiers partiels).")}</div>
            ) : (
              <input className="input mono" style={{ marginTop: 4 }} placeholder={t('…ou saisir un identifiant de modèle')} value={ip.model} onChange={(e) => set('model', e.target.value)} />
            )}
          </div>
          )}
          <div className="field">
            <label>{t('Prompt')}</label>
            <textarea
              className="textarea"
              rows={4}
              value={ip.prompt}
              placeholder={t('Ex. : un phare au coucher du soleil, style aquarelle, lumière dorée')}
              onChange={(e) => set('prompt', e.target.value)}
              onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && generate()}
            />
          </div>
          <div className="field">
            <label>{t('Prompt négatif')}</label>
            <textarea className="textarea" rows={2} style={{ minHeight: 50 }} value={ip.negativePrompt} placeholder={t('Ex. : flou, texte, filigrane, mains déformées')} onChange={(e) => set('negativePrompt', e.target.value)} />
            {isOpenAI && <div className="hint">{t('OpenAI n\'a pas de prompt négatif natif : il est ajouté au prompt comme consigne.')}</div>}
          </div>
          {/* Images de référence : celles du workflow ComfyUI choisi (mémorisées avec lui), sinon celles du panneau */}
          <RefImagesPicker
            ids={currentWorkflow ? currentWorkflow.refImageIds || [] : ip.refImageIds || []}
            onChange={setRefs}
            max={provider?.adapter === 'openai-images' && ip.model === 'dall-e-2' ? 1 : 8}
            maskId={isOpenAI || provider?.adapter === 'a1111' ? ip.maskId : undefined}
            onMaskChange={isOpenAI || provider?.adapter === 'a1111' ? (id) => set('maskId', id) : undefined}
            hint={refHint}
          />
          {gptImage && <FidelitySelect model={ip.model} value={ip.inputFidelity} onChange={(v) => set('inputFidelity', v)} />}
          <div className="field">
            <label>{t('Taille / ratio')}</label>
            {/* Liste propre au fournisseur / modèle sélectionné (GPT-Image : tailles acceptées par l'API OpenAI) */}
            <select
              className="select"
              aria-label={t('Taille / ratio')}
              data-field="size"
              value={ip.size}
              onChange={(e) => {
                const v = e.target.value;
                s.updateSettings((st) => {
                  st.imageDefaults.size = v;
                  // Un préréglage remplit aussi largeur/hauteur (point de départ si l'on passe ensuite en Custom)
                  if (/^\d+x\d+$/.test(v)) [st.imageDefaults.width, st.imageDefaults.height] = v.split('x').map(Number);
                });
              }}
            >
              {sizes.options.map((o) => (
                <option key={o} value={o}>
                  {sizeLabel(o)}
                </option>
              ))}
              {sizes.allowCustom && <option value="custom">{t(sizeLabel('custom'))}</option>}
            </select>
            {ip.size === 'custom' && (
              <div className="row" style={{ marginTop: 8 }}>
                <label className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span className="hint">{gptImage ? 'custom_width' : t('Largeur')}</span>
                  <input className="input" type="number" step={16} min={64} max={8192} value={ip.width} onChange={(e) => set('width', Number(e.target.value))} aria-label={t('Largeur')} />
                </label>
                <span className="muted" style={{ marginTop: 18 }}>×</span>
                <label className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span className="hint">{gptImage ? 'custom_height' : t('Hauteur')}</span>
                  <input className="input" type="number" step={16} min={64} max={8192} value={ip.height} onChange={(e) => set('height', Number(e.target.value))} aria-label={t('Hauteur')} />
                </label>
              </div>
            )}
            <div className="hint">
              {gptImage
                ? t("Tailles GPT-Image jusqu'à la 4K ; Custom est envoyé au format LARGEURxHAUTEUR. Les grandes tailles dépendent du modèle : si l'API refuse, son message s'affiche ci-dessous.")
                : isOpenAI
                  ? t('Tailles fixes imposées par ce modèle DALL·E.')
                  : provider?.adapter === 'imagen'
                    ? t('Imagen utilise le rapport largeur/hauteur le plus proche (1:1, 4:3, 3:4, 16:9, 9:16).')
                    : t('« auto » = 1024 × 1024 pour ce fournisseur. Les très grandes tailles demandent beaucoup de mémoire.')}
            </div>
          </div>
          <div className="field">
            <label>{t('Nombre d\'images')}</label>
            <Slider value={ip.count} min={1} max={isOpenAI && ip.model === 'dall-e-3' ? 1 : 8} step={1} onChange={(v) => set('count', v)} />
          </div>
          {(isSD || isFlux) && (
            <>
              <div className="field">
                <label>{t('Étapes (steps)')}</label>
                <Slider value={ip.steps} min={1} max={150} step={1} onChange={(v) => set('steps', v)} />
              </div>
              <div className="field">
                <label>{t('CFG / guidance')}</label>
                <Slider value={ip.cfg} min={1} max={30} step={0.5} onChange={(v) => set('cfg', v)} />
                <div className="hint">{t('Fidélité au prompt : bas = libre, haut = strict.')}</div>
              </div>
            </>
          )}
          {isSD && !currentWorkflow && (
            <div className="field">
              <label>{t('Échantillonneur (sampler)')}</label>
              {samplers.length ? (
                <select className="select" value={ip.sampler} onChange={(e) => set('sampler', e.target.value)}>
                  {!samplers.includes(ip.sampler) && <option value={ip.sampler}>{ip.sampler}</option>}
                  {samplers.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              ) : (
                <input className="input" value={ip.sampler} onChange={(e) => set('sampler', e.target.value)} />
              )}
            </div>
          )}
          <div className="field">
            <label>{t('Graine (seed)')}</label>
            <div className="row">
              <input className="input" type="number" placeholder={t('aléatoire')} value={ip.seed ?? ''} onChange={(e) => set('seed', e.target.value === '' ? null : Number(e.target.value))} />
              <button className="btn small" onClick={() => set('seed', Math.floor(Math.random() * 2 ** 31))} title={t('Tirer une graine')}>
                🎲
              </button>
              <button className="btn small" onClick={() => set('seed', null)} title={t('Aléatoire')}>
                <Icon name="x" size={14} />
              </button>
            </div>
          </div>
          {/* Contrôles propres à GPT-Image : affichés seulement quand un modèle GPT-Image est sélectionné */}
          {gptImage && (
            <div className="grid-2">
              <div className="field">
                <label>{t('Qualité')} (quality)</label>
                <select className="select" data-field="quality" aria-label="quality" value={ip.quality} onChange={(e) => set('quality', e.target.value)}>
                  {!GPT_QUALITIES.includes(ip.quality) && <option value={ip.quality}>{ip.quality}</option>}
                  {GPT_QUALITIES.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>{t('Fond')} (background)</label>
                <select className="select" data-field="background" aria-label="background" value={ip.background} onChange={(e) => set('background', e.target.value)}>
                  {GPT_BACKGROUNDS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          {isOpenAI && ip.model === 'dall-e-3' && (
            <div className="grid-2">
              <div className="field">
                <label>{t('Qualité')}</label>
                <select className="select" value={['high', 'xhigh', 'max'].includes(ip.quality) ? 'high' : 'auto'} onChange={(e) => set('quality', e.target.value)}>
                  <option value="auto">standard</option>
                  <option value="high">hd</option>
                </select>
              </div>
              <div className="field">
                <label>{t('Style (DALL·E 3)')}</label>
                <select className="select" value={ip.style} onChange={(e) => set('style', e.target.value)}>
                  <option value="vivid">vivid</option>
                  <option value="natural">natural</option>
                </select>
              </div>
            </div>
          )}
          <div className="row">
            {running ? (
              <button className="btn block" onClick={() => ctrl.current?.abort()}>
                <Icon name="stop" size={14} /> {t('Annuler')}
              </button>
            ) : (
              <button className="btn primary block" disabled={!ip.prompt.trim()} onClick={generate}>
                <Icon name="wand" size={16} /> {t('Générer')}
              </button>
            )}
            <button className="btn" title={t('Réinitialiser les options')} onClick={() => s.updateSettings((st) => void (st.imageDefaults = { ...DEFAULT_IMAGE, model: st.imageDefaults.model }))}>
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
              <div className="section-title">{t('Dernier résultat')}</div>
              <div className="gen-images" style={{ marginBottom: 20 }}>
                {lastBatch.map((src, i) => (
                  <img key={i} src={src} alt="" onClick={() => setZoom(src)} />
                ))}
              </div>
            </>
          )}
          <div className="section-title">{t('Galerie')}</div>
          <div className="row" style={{ marginBottom: 12 }}>
            <div className="search-box grow" style={{ margin: 0 }}>
              <Icon name="search" size={15} />
              <input className="input" placeholder={t('Filtrer par prompt ou fournisseur…')} value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
            {s.gallery.length > 0 && (
              <button
                className="btn danger"
                onClick={async () => {
                  if (await s.confirm(t('Supprimer toutes les images de la galerie ?'), true)) s.gallery.forEach((g) => s.removeImage(g.id));
                }}
              >
                <Icon name="trash" size={14} /> <span className="hide-mobile">{t('Tout effacer')}</span>
              </button>
            )}
          </div>
          {!gallery.length ? (
            <div className="empty-state">
              <div className="big">🖼️</div>
              {t('Les images générées apparaîtront ici.')}
            </div>
          ) : (
            <div className="gallery">
              {gallery.map((g) => (
                <div key={g.id} className="gallery-item">
                  <img src={g.dataUrl} alt={g.prompt} loading="lazy" onClick={() => setZoom(g.dataUrl)} />
                  <div className="cap-text" title={g.prompt}>
                    {g.prompt}
                  </div>
                  <div className="g-actions">
                    <span className="muted small ellipsis grow" title={`${g.providerName} · ${g.params.model} · ${g.params.width}×${g.params.height} · seed ${g.params.seed ?? '?'}`}>
                      {g.providerName}
                    </span>
                    <button
                      className="icon-btn sm"
                      title={t('Utiliser comme image de référence (cohérence de personnage)')}
                      onClick={() => {
                        const cur = (currentWorkflow ? currentWorkflow.refImageIds : ip.refImageIds) || [];
                        setRefs([...cur, s.addRefImage(g.dataUrl, `galerie-${g.prompt.slice(0, 30)}`)]);
                        s.toast(t('Image ajoutée aux références'), 'success');
                      }}
                    >
                      <Icon name="user" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Réutiliser le prompt et les réglages')} onClick={() => reuse(g)}>
                      <Icon name="refresh" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Copier le prompt')} onClick={() => copyText(g.prompt).then(() => s.toast(t('Prompt copié'), 'success'))}>
                      <Icon name="copy" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Utiliser dans le chat')} onClick={() => sendToChat(g)}>
                      <Icon name="chat" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Télécharger')} onClick={() => downloadDataUrl(`image-${g.id}.png`, g.dataUrl)}>
                      <Icon name="download" size={14} />
                    </button>
                    <button className="icon-btn sm" title={t('Supprimer')} onClick={() => s.removeImage(g.id)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}
