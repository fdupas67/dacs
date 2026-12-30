/**
 * Réglages > Fournisseurs : ajouter (catalogue de préréglages), éditer (nom, URL, clé, en-têtes,
 * modèles manuels), tester la connexion, rafraîchir les modèles, activer/désactiver, supprimer.
 */
import { useState } from 'react';
import { ComfyWorkflowsEditor } from '../../components/ComfyWorkflows';
import { Icon } from '../../components/Icon';
import { CapBadges, CATEGORY_COLOR, CATEGORY_LABEL } from '../../components/ModelPicker';
import { HeadersHelp, HelpButton, KeyHelp, providerStatus, StatusPill, STATUS_LABEL, UrlHelp } from '../../components/SetupHelp';
import { Modal, Switch } from '../../components/ui';
import { HelpTip } from '../../components/HelpTip';
import { useT } from '../../i18n';
import { formatPrice, formatTokens } from '../../lib/tokens';
import { PRESETS, presetOf } from '../../providers/presets';
import { providerFromPreset } from '../../providers/registry';
import type { ModelInfo, ProviderCategory, ProviderConfig } from '../../providers/types';
import { makeRef } from '../../providers/types';
import { useStore } from '../../store/store';

const CAT_ORDER: ProviderCategory[] = ['local', 'cloud-free', 'paid', 'demo'];

function ProviderCard({ p }: { p: ProviderConfig }) {
  const t = useT();
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [headers, setHeaders] = useState(JSON.stringify(p.extraHeaders, null, 2));
  const [headersErr, setHeadersErr] = useState('');
  const [newModel, setNewModel] = useState('');
  const [editModel, setEditModel] = useState<ModelInfo | null>(null);
  const [mq, setMq] = useState('');
  const pr = presetOf(p.preset);
  const up = (patch: Partial<ProviderConfig>) => s.updateProvider(p.id, patch);
  const status = providerStatus(p);
  const isDefaultImage = s.settings.imageProvider === p.id;
  const isDefaultVideo = p.kind === 'video' && s.settings.videoProvider === p.id;
  const models = p.models.filter((m) => !mq || m.id.toLowerCase().includes(mq.toLowerCase()));

  return (
    <div className="card" data-provider={p.preset}>
      <div className="card-head">
        {/* Pastille d'état (vert / orange / rouge) : un clic relance le test */}
        <StatusPill p={p} />
        <div className="card-title grow" style={{ cursor: 'pointer' }} onClick={() => setOpen(!open)}>
          <span className="ellipsis">{p.name}</span>
          <span className="badge" style={{ color: CATEGORY_COLOR[p.category] }}>{t(CATEGORY_LABEL[p.category])}</span>
          {p.kind === 'image' && <span className="badge accent">{t('Images')}</span>}
          {p.kind === 'video' && <span className="badge accent">{t('Vidéo')}</span>}
          {(isDefaultImage || isDefaultVideo) && <span className="badge green">{t('par défaut')}</span>}
          <span className="muted small hide-mobile">
            {p.models.length ? t('{n} modèle(s)', { n: p.models.length }) : ''}
          </span>
        </div>
        <Switch checked={p.enabled} onChange={(v) => up({ enabled: v })} label={<span className="hide-mobile small">{p.enabled ? t('Activé') : t('Désactivé')}</span>} />
        <button
          className="btn small"
          disabled={testing}
          onClick={async () => {
            setTesting(true);
            await s.testProvider(p.id);
            setTesting(false);
          }}
        >
          <Icon name={testing ? 'loader' : 'plug'} size={14} className={testing ? 'spin' : ''} /> {t('Tester')}
        </button>
        <button className="icon-btn" onClick={() => setOpen(!open)} aria-label={t('Détails')}>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} />
        </button>
      </div>
      {p.lastTest && (status === 'ok' || status === 'ko') && (
        <div className="hint" style={{ marginTop: 6, color: p.lastTest.ok ? 'var(--success)' : 'var(--danger)' }}>
          {p.lastTest.ok ? '✓' : '✗'} {p.lastTest.message} <span className="muted">· {new Date(p.lastTest.at).toLocaleTimeString()}</span>
        </div>
      )}
      {(status === 'untested' || status === 'unset') && p.category !== 'demo' && (
        <div className="hint" style={{ marginTop: 6, color: status === 'untested' ? 'var(--warn)' : undefined }}>
          {t(STATUS_LABEL[status])}
          {status === 'untested' && p.lastTest ? ` · ${t('modifié depuis le dernier test')}` : ''}
          {status === 'unset' ? ` · ${t('clé API manquante')}` : ''}
        </div>
      )}
      {open && (
        <div style={{ marginTop: 14 }}>
          {pr && <p className="hint" style={{ marginTop: 0 }}>{pr.description}</p>}
          <div className="grid-2">
            <div className="field">
              <label>{t('Nom affiché')}</label>
              <input className="input" value={p.name} onChange={(e) => up({ name: e.target.value })} />
            </div>
            <div className="field">
              <label>{t('Catégorie')}</label>
              <select className="select" value={p.category} onChange={(e) => up({ category: e.target.value as ProviderCategory })}>
                {CAT_ORDER.map((c) => (
                  <option key={c} value={c}>
                    {t(CATEGORY_LABEL[c])}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {/* URL et clé : pour tout fournisseur hors démo, et dès qu'une clé est requise */}
          {(p.category !== 'demo' || pr?.needsKey) && (
            <>
              <div className="field">
                <label>
                  <span className="label-tips">
                    {t('URL de base')}
                    <HelpButton title={t('Aide — adresse de {name}', { name: p.name })}>
                      <UrlHelp p={p} />
                    </HelpButton>
                    {p.preset === 'ollama' && <HelpTip fr="Adresse du serveur Ollama, par défaut http://localhost:11434. Si vous ouvrez DACS depuis un autre appareil, indiquez l’adresse de l’ordinateur où tourne Ollama." article="brancher" />}
                    {p.preset === 'comfyui' && <HelpTip fr="Adresse de ComfyUI, par défaut http://127.0.0.1:8188. Lancez ComfyUI avant de tester : ses checkpoints et vos workflows importés apparaîtront dans le panneau Image." article="images" />}
                  </span>
                </label>
                <div className="row">
                  <input className="input mono" value={p.baseUrl} onChange={(e) => up({ baseUrl: e.target.value.trim() })} />
                  {pr && pr.baseUrl !== p.baseUrl && (
                    <button className="btn small" onClick={() => up({ baseUrl: pr.baseUrl })} title={pr.baseUrl}>
                      <Icon name="reset" size={14} />
                    </button>
                  )}
                </div>
              </div>
              <div className="field">
                <label>
                  <span className="label-tips">
                    {t('Clé API')}
                    <HelpButton title={t('Aide — clé {name}', { name: p.name })}>
                      <KeyHelp preset={p.preset} />
                    </HelpButton>
                    <HelpTip fr="Votre clé API reste enregistrée uniquement dans ce navigateur et n’est envoyée qu’au fournisseur concerné. Elle n’est jamais incluse dans les exports, sauf si vous le choisissez." article="brancher" />
                  </span>{' '}
                  {pr?.needsKey ? <span className="badge red">{t('requise')}</span> : <span className="badge">{t('optionnelle')}</span>}
                  {pr?.keyUrl && (
                    <a href={pr.keyUrl} target="_blank" rel="noreferrer" className="small" style={{ fontWeight: 400 }}>
                      {t('Obtenir une clé')} ↗
                    </a>
                  )}
                </label>
                <div className="row">
                  <input className="input mono" type={showKey ? 'text' : 'password'} autoComplete="off" spellCheck={false} placeholder={pr?.needsKey ? 'sk-…' : t('(aucune)')} value={p.apiKey} onChange={(e) => up({ apiKey: e.target.value.trim() })} />
                  <button className="btn small" onClick={() => setShowKey(!showKey)} title={showKey ? t('Masquer') : t('Afficher')}>
                    <Icon name={showKey ? 'eyeOff' : 'eye'} size={14} />
                  </button>
                </div>
                <div className="hint">{t('Stockée uniquement dans ce navigateur (localStorage), jamais envoyée ailleurs qu\'au fournisseur.')}</div>
              </div>
              <div className="field">
                <label>
                  {t('En-têtes HTTP supplémentaires (JSON)')}{' '}
                  <HelpButton title={t('Aide — en-têtes HTTP')}>
                    <HeadersHelp />
                  </HelpButton>
                </label>
                <textarea
                  className="textarea mono"
                  rows={2}
                  style={{ minHeight: 50 }}
                  value={headers}
                  onChange={(e) => {
                    setHeaders(e.target.value);
                    try {
                      const v = JSON.parse(e.target.value || '{}');
                      up({ extraHeaders: v });
                      setHeadersErr('');
                    } catch {
                      setHeadersErr(t('JSON invalide'));
                    }
                  }}
                />
                {headersErr && <div className="hint" style={{ color: 'var(--danger)' }}>{headersErr}</div>}
              </div>
            </>
          )}
          {p.preset.startsWith('openrouter') && <Switch checked={!!p.freeOnly} onChange={(v) => up({ freeOnly: v })} label={t('Seulement les modèles gratuits (:free)')} />}
          {p.kind === 'image' && (
            <div style={{ margin: '10px 0' }}>
              <button className="btn small" disabled={isDefaultImage} onClick={() => s.updateSettings((st) => void (st.imageProvider = p.id))}>
                {t('Utiliser pour les images par défaut')}
              </button>
            </div>
          )}
          {p.kind === 'video' && (
            <div style={{ margin: '10px 0' }}>
              <button className="btn small" disabled={isDefaultVideo} onClick={() => s.updateSettings((st) => void (st.videoProvider = p.id))}>
                {t('Utiliser pour les vidéos par défaut')}
              </button>
            </div>
          )}
          {(p.preset === 'comfyui' || p.adapter === 'comfyui-video') && <ComfyWorkflowsEditor kind={p.adapter === 'comfyui-video' ? 'video' : 'image'} />}

          <div className="section-title" style={{ marginTop: 18 }}>
            {t('Modèles')}
          </div>
          <div className="row wrap">
            <button
              className="btn small"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                await s.refreshModels(p.id).catch(() => {});
                setRefreshing(false);
              }}
            >
              <Icon name={refreshing ? 'loader' : 'refresh'} size={14} className={refreshing ? 'spin' : ''} /> {p.preset === 'ollama' ? t('Détecter les modèles installés') : t('Rafraîchir la liste')}
            </button>
            <input className="input" style={{ maxWidth: 260 }} placeholder={t('Ajouter un modèle à la main (identifiant)')} value={newModel} onChange={(e) => setNewModel(e.target.value)} onKeyDown={(e) => {
                if (e.key === 'Enter' && newModel.trim()) {
                  up({ customModels: [...new Set([...p.customModels, newModel.trim()])] });
                  setNewModel('');
                }
              }} />
            <button className="btn small" disabled={!newModel.trim()} onClick={() => {
                up({ customModels: [...new Set([...p.customModels, newModel.trim()])] });
                setNewModel('');
              }}>
              <Icon name="plus" size={14} /> {t('Ajouter')}
            </button>
            {p.models.length > 8 && <input className="input" style={{ maxWidth: 200 }} placeholder={t('Filtrer…')} value={mq} onChange={(e) => setMq(e.target.value)} />}
          </div>
          {p.lastRefresh && <div className="hint" style={{ marginTop: 4 }}>{t('Dernière détection')} : {new Date(p.lastRefresh).toLocaleString()}</div>}
          {!!p.selectedModels?.length && (
            <div className="hint" style={{ marginTop: 4 }}>
              {t('{n} modèle(s) choisi(s) dans l’assistant de configuration : seuls ceux-là apparaissent dans le sélecteur.', { n: p.selectedModels.length })}{' '}
              <button className="btn small ghost" onClick={() => up({ selectedModels: undefined })}>
                {t('Afficher tous les modèles')}
              </button>
            </div>
          )}
          {p.customModels.length > 0 && (
            <div className="row wrap" style={{ marginTop: 8, gap: 4 }}>
              <span className="hint">{t('Ajoutés à la main')} :</span>
              {p.customModels.map((m) => (
                <span key={m} className="badge">
                  <span className="mono">{m}</span>
                  <button className="remove-x" style={{ position: 'static', width: 16, height: 16, border: 'none' }} onClick={() => up({ customModels: p.customModels.filter((x) => x !== m) })}>
                    <Icon name="x" size={10} />
                  </button>
                </span>
              ))}
            </div>
          )}
          {p.models.length > 0 && (
            <div className="table-scroll">
              <table className="model-table">
                <thead>
                  <tr>
                    <th>{t('Modèle')}</th>
                    <th>{t('Contexte')}</th>
                    <th>{t('Capacités')}</th>
                    <th>{t('Prix /M (entrée/sortie)')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {models.map((raw) => {
                    const o = s.settings.modelOverrides[makeRef(p.id, raw.id)];
                    const m = { ...raw, contextLength: o?.contextLength ?? raw.contextLength, pricing: o?.pricing ?? raw.pricing, capabilities: { ...raw.capabilities, ...(o?.capabilities || {}) } };
                    return (
                      <tr key={m.id}>
                        <td>
                          <div className="mono" style={{ wordBreak: 'break-all' }}>{o?.alias ? `${o.alias} ` : ''}{m.id}</div>
                          {m.details && <div className="hint">{m.details}</div>}
                        </td>
                        <td>{m.contextLength ? formatTokens(m.contextLength) : '—'}</td>
                        <td>
                          <CapBadges m={m as ModelInfo} />
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatPrice(m.pricing)}</td>
                        <td>
                          <button className="icon-btn sm" title={t('Modifier les informations du modèle')} onClick={() => setEditModel(m as ModelInfo)}>
                            <Icon name="edit" size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
            <button
              className="btn danger small"
              onClick={async () => {
                if (await s.confirm(t('Supprimer le fournisseur « {name} » ?', { name: p.name }), true)) s.removeProvider(p.id);
              }}
            >
              <Icon name="trash" size={14} /> {t('Supprimer ce fournisseur')}
            </button>
          </div>
        </div>
      )}
      {editModel && <ModelOverrideModal providerId={p.id} model={editModel} onClose={() => setEditModel(null)} />}
    </div>
  );
}

/** Surcharge des métadonnées d'un modèle (contexte, prix, capacités, alias). */
function ModelOverrideModal({ providerId, model, onClose }: { providerId: string; model: ModelInfo; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const ref = makeRef(providerId, model.id);
  const [alias, setAlias] = useState(s.settings.modelOverrides[ref]?.alias || '');
  const [ctx, setCtx] = useState(model.contextLength ?? 0);
  const [pin, setPin] = useState(model.pricing?.input ?? 0);
  const [pout, setPout] = useState(model.pricing?.output ?? 0);
  const [caps, setCaps] = useState<Record<string, boolean>>({ ...model.capabilities } as any);
  const save = () => {
    s.updateSettings((st) => {
      st.modelOverrides[ref] = { alias: alias || undefined, contextLength: ctx || undefined, pricing: { input: pin, output: pout }, capabilities: caps };
    });
    onClose();
  };
  return (
    <Modal
      title={`${t('Modèle')} : ${model.id}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={() => (s.updateSettings((st) => void delete st.modelOverrides[ref]), onClose())}>
            <Icon name="reset" size={14} /> {t('Valeurs détectées')}
          </button>
          <button className="btn primary" onClick={save}>
            {t('Enregistrer')}
          </button>
        </>
      }
    >
      <div className="field">
        <label>{t('Nom affiché (alias)')}</label>
        <input className="input" value={alias} placeholder={model.name} onChange={(e) => setAlias(e.target.value)} />
      </div>
      <div className="field">
        <label>{t('Taille de contexte (tokens)')}</label>
        <input className="input" type="number" value={ctx} onChange={(e) => setCtx(Number(e.target.value))} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label>{t('Prix entrée ($ / million de tokens)')}</label>
          <input className="input" type="number" step="0.01" value={pin} onChange={(e) => setPin(Number(e.target.value))} />
        </div>
        <div className="field">
          <label>{t('Prix sortie ($ / million de tokens)')}</label>
          <input className="input" type="number" step="0.01" value={pout} onChange={(e) => setPout(Number(e.target.value))} />
        </div>
      </div>
      <div className="field">
        <label>{t('Capacités')}</label>
        <div className="row wrap">
          {(['text', 'vision', 'image', 'audio', 'tools', 'json', 'thinking'] as const).map((k) => (
            <label key={k} className="row small" style={{ gap: 4 }}>
              <input type="checkbox" style={{ accentColor: 'var(--accent)' }} checked={!!caps[k]} onChange={(e) => setCaps({ ...caps, [k]: e.target.checked })} />
              {t({ text: 'texte', vision: 'vision', image: 'image', audio: 'audio', tools: 'outils', json: 'JSON', thinking: 'raisonnement' }[k])}
            </label>
          ))}
        </div>
        <div className="hint">{t('Les prix servent au calcul du coût estimé. Vérifiez les tarifs officiels du fournisseur.')}</div>
      </div>
    </Modal>
  );
}

export function ProvidersTab() {
  const t = useT();
  const s = useStore();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<'chat' | 'image' | 'video'>('chat');
  const providers = s.settings.providers;

  const add = (key: string) => {
    const pr = presetOf(key)!;
    // Pas de doublon : un préréglage déjà présent n'est pas ajouté une seconde fois
    // (seul « OpenAI-compatible (générique) » peut exister plusieurs fois, avec des URL différentes)
    const existing = providers.find((x) => x.preset === key && x.kind === pr.kind);
    if (existing && key !== 'openai-compat') {
      setAdding(false);
      s.toast(t('« {name} » est déjà configuré : modifiez sa carte ci-dessous.', { name: existing.name }), 'info');
      return;
    }
    const p = providerFromPreset(pr);
    s.addProvider(p);
    if (pr.kind === 'image' && !s.settings.imageProvider) s.updateSettings((st) => void (st.imageProvider = p.id));
    if (pr.kind === 'video' && !s.settings.videoProvider) s.updateSettings((st) => void (st.videoProvider = p.id));
    setAdding(false);
    s.toast(t('« {name} » ajouté. Renseignez la clé si nécessaire puis cliquez sur Tester.', { name: pr.name }), 'success');
  };

  const section = (k: 'chat' | 'image' | 'video') => (
    <>
      {CAT_ORDER.map((c) => {
        const list = providers.filter((p) => p.kind === k && p.category === c);
        if (!list.length) return null;
        return (
          <div key={c}>
            <div className="section-title">{t(CATEGORY_LABEL[c])}</div>
            {list.map((p) => (
              <ProviderCard key={p.id} p={p} />
            ))}
          </div>
        );
      })}
    </>
  );

  return (
    <div className="settings-inner">
      <h2>{t('Fournisseurs de modèles')}</h2>
      <p className="lead">{t('Branchez des modèles locaux (Ollama, LM Studio, llama.cpp), cloud gratuits (OpenRouter :free, Gemini, Groq, Mistral, Hugging Face) et payants (OpenAI, Anthropic, xAI, DeepSeek…). Les clés restent dans ce navigateur.')}</p>
      <div className="row wrap" style={{ marginBottom: 8 }}>
        <button className="btn primary" onClick={() => (setKind('chat'), setAdding(true))}>
          <Icon name="plus" size={16} /> {t('Ajouter un fournisseur de chat')}
        </button>
        <button className="btn" onClick={() => (setKind('image'), setAdding(true))}>
          <Icon name="image" size={16} /> {t('Ajouter un fournisseur d\'images')}
        </button>
        <button className="btn" onClick={() => (setKind('video'), setAdding(true))} data-action="add-video-provider">
          <Icon name="video" size={16} /> {t('Ajouter un fournisseur de vidéos')}
        </button>
        <button
          className="btn"
          onClick={async () => {
            for (const p of providers.filter((x) => x.enabled)) await s.testProvider(p.id);
          }}
        >
          <Icon name="plug" size={16} /> {t('Tout tester')}
        </button>
      </div>
      <h3 style={{ marginBottom: 0 }}>{t('Chat')}</h3>
      {section('chat')}
      <h3 style={{ marginBottom: 0, marginTop: 28 }}>{t('Images')}</h3>
      {providers.some((p) => p.kind === 'image') ? section('image') : <p className="hint">{t('Aucun fournisseur d\'images : le panneau Image est désactivé.')}</p>}
      <h3 style={{ marginBottom: 0, marginTop: 28 }}>{t('Vidéo')}</h3>
      {providers.some((p) => p.kind === 'video') ? section('video') : <p className="hint">{t('Aucun fournisseur de vidéos : le panneau Vidéo est désactivé.')}</p>}

      <div className="card" style={{ marginTop: 24, background: 'var(--info-bg)' }}>
        <div className="card-title">
          <Icon name="info" size={16} /> {t('Brancher Ollama')}
        </div>
        <ol className="small" style={{ margin: '8px 0 0', paddingLeft: 20 }}>
          <li>{t('Installez Ollama puis téléchargez un modèle : ')}<code>ollama pull llama3.2</code></li>
          <li>{t('Si le navigateur bloque la connexion (CORS), autorisez cette page : ')}<code>OLLAMA_ORIGINS=*</code> {t('(variable d\'environnement) puis redémarrez Ollama.')}</li>
          <li>{t('Cliquez sur « Tester » sur la carte Ollama : les modèles installés sont détectés automatiquement.')}</li>
        </ol>
      </div>

      {adding && (
        <Modal title={kind === 'chat' ? t('Ajouter un fournisseur de chat') : kind === 'video' ? t('Ajouter un fournisseur de vidéos') : t('Ajouter un fournisseur d\'images')} onClose={() => setAdding(false)} wide icon="plug">
          {CAT_ORDER.map((c) => {
            const list = PRESETS.filter((p) => p.kind === kind && p.category === c);
            if (!list.length) return null;
            return (
              <div key={c}>
                <div className="section-title">{t(CATEGORY_LABEL[c])}</div>
                <div className="preset-grid">
                  {list.map((pr) => (
                    <button key={pr.key} className="preset-card" data-preset={pr.key} onClick={() => add(pr.key)}>
                      <div className="pname">
                        <span className="status-dot" style={{ background: CATEGORY_COLOR[c] }} /> {pr.name}
                        {providers.some((p) => p.preset === pr.key) && <span className="badge">{t('déjà ajouté')}</span>}
                      </div>
                      <div className="pdesc">{pr.description}</div>
                      <div className="hint mono" style={{ marginTop: 4 }}>{pr.baseUrl !== 'mock://' ? pr.baseUrl : ''}</div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          <p className="hint" style={{ marginTop: 16 }}>{t('Astuce : « OpenAI-compatible (générique) » fonctionne avec la plupart des serveurs (vLLM, LocalAI, Jan, Together, Fireworks…) en changeant l\'URL.')}</p>
        </Modal>
      )}
    </div>
  );
}
