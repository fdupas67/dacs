/**
 * Éditeur des paramètres de génération (utilisé par conversation et pour les valeurs par défaut).
 * Chaque paramètre a une case "envoyer" : décochée, il n'est pas transmis à l'API (valeur du serveur).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useT } from '../i18n';
import { maxTokensLimit } from '../lib/tokenLimits';
import { BUILTIN_TOOLS } from '../lib/tools';
import { presetOf } from '../providers/presets';
import type { GenParams, ModelInfo, ParamKey, ProviderConfig } from '../providers/types';
import { DEFAULT_PARAMS } from '../store/defaults';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { Segmented, Slider, Switch } from './ui';

interface Props {
  params: GenParams;
  onChange: (fn: (p: GenParams) => void) => void;
  model?: ModelInfo;
  provider?: ProviderConfig;
  compact?: boolean;
}

/** Le fournisseur courant ignore-t-il ce paramètre ? (indication visuelle seulement) */
function unsupported(provider: ProviderConfig | undefined, key: ParamKey): boolean {
  if (!provider) return false;
  if (provider.adapter === 'ollama' || provider.adapter === 'mock') return false;
  if (provider.adapter === 'anthropic') return ['frequency_penalty', 'presence_penalty', 'repeat_penalty', 'seed', 'num_ctx'].includes(key);
  if (provider.adapter === 'gemini') return ['repeat_penalty', 'num_ctx'].includes(key);
  const pr = presetOf(provider.preset);
  if (key === 'num_ctx') return true;
  if (pr?.unsupported?.includes(key)) return true;
  if ((key === 'top_k' || key === 'repeat_penalty') && !pr?.extraParams?.includes(key)) return true;
  return false;
}

function Param({ c, k, label, hint, children }: { c: { p: GenParams; onChange: Props['onChange']; provider?: ProviderConfig }; k: ParamKey; label: string; hint: string; children: ReactNode }) {
const t = useT();
const { p, onChange, provider } = c;
const flag = (key: ParamKey) => p.sendFlags?.[key] !== false;
  const off = !flag(k);
  const unsup = unsupported(provider, k);
  return (
    <div className="field">
      <div className="param-head">
        <label className="left" title={t('Envoyer ce paramètre à l\'API')}>
          <input type="checkbox" checked={!off} onChange={(e) => onChange((x) => void (x.sendFlags = { ...x.sendFlags, [k]: e.target.checked }))} />
          <span className="field-label" style={{ margin: 0 }}>
            {label}
          </span>
        </label>
        <span className="row" style={{ gap: 4 }}>
          {unsup && <span className="badge yellow" title={t('Ce fournisseur ignore ce paramètre ; il ne sera pas envoyé.')}>{t('non supporté')}</span>}
          <button className="icon-btn sm" title={t('Valeur par défaut')} onClick={() => onChange((x) => void ((x as any)[k] = (DEFAULT_PARAMS as any)[k]))}>
            <Icon name="reset" size={13} />
          </button>
        </span>
      </div>
      <div className={off ? 'param-disabled' : ''}>{children}</div>
      <div className="hint">{hint}</div>
    </div>
  );
}

export function ParamsPanel({ params: p, onChange, model, provider }: Props) {
  const t = useT();
  const prompts = useStore((s) => s.settings.prompts);
  const customTools = useStore((s) => s.settings.customTools);
  const [stopDraft, setStopDraft] = useState('');

  const set = <K extends keyof GenParams>(k: K, v: GenParams[K]) => onChange((x) => void (x[k] = v));
  const ctx = { p, onChange, provider };
  // Plafond de « Tokens max » selon le fournisseur / modèle ; une valeur au-delà est ramenée au plafond
  const tokLimit = maxTokensLimit(provider, model);
  useEffect(() => {
    if (p.max_tokens > tokLimit.limit) onChange((x) => void (x.max_tokens = tokLimit.limit));
  }, [tokLimit.limit, p.max_tokens, onChange]);

  return (
    <div>
      <div className="section-title">{t('Instructions')}</div>
      <div className="field">
        <div className="param-head">
          <span className="field-label">{t('Prompt système / instructions personnalisées')}</span>
          {prompts.some((x) => x.kind === 'persona') && (
            <select
              className="select"
              style={{ width: 'auto', padding: '2px 6px', fontSize: '0.8em' }}
              value=""
              onChange={(e) => {
                const persona = prompts.find((x) => x.id === e.target.value);
                if (persona)
                  onChange((x) => {
                    x.systemPrompt = persona.content;
                    if (persona.temperature !== undefined) x.temperature = persona.temperature;
                  });
              }}
            >
              <option value="">{t('Appliquer une persona…')}</option>
              {prompts
                .filter((x) => x.kind === 'persona')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.icon} {x.name}
                  </option>
                ))}
            </select>
          )}
        </div>
        <textarea className="textarea" rows={5} value={p.systemPrompt} placeholder={t('Ex. : Tu es un assistant concis qui répond en français.')} onChange={(e) => set('systemPrompt', e.target.value)} />
      </div>

      <div className="section-title">{t('Échantillonnage')}</div>
      <Param c={ctx} k="temperature" label={t('Température')} hint={t('Créativité : 0 = déterministe, 1 = équilibré, 2 = très créatif.')}>
        <Slider value={p.temperature} min={0} max={2} step={0.05} onChange={(v) => set('temperature', v)} />
      </Param>
      <Param c={ctx} k="top_p" label="Top P" hint={t('Échantillonnage nucléaire : ne garde que les tokens couvrant cette probabilité cumulée.')}>
        <Slider value={p.top_p} min={0} max={1} step={0.01} onChange={(v) => set('top_p', v)} />
      </Param>
      <Param c={ctx} k="top_k" label="Top K" hint={t('Ne garde que les K tokens les plus probables (0 = désactivé).')}>
        <Slider value={p.top_k} min={0} max={200} step={1} onChange={(v) => set('top_k', v)} />
      </Param>
      <Param c={ctx} k="max_tokens" label={t('Tokens max (réponse)')} hint={t('Longueur maximale de la réponse générée.')}>
        <Slider value={Math.min(p.max_tokens, tokLimit.limit)} min={16} max={tokLimit.limit} step={16} onChange={(v) => set('max_tokens', Math.min(v, tokLimit.limit))} />
        <div className="hint" data-token-limit={tokLimit.limit}>
          {t('Plafond actuel : {n} ({src})', { n: tokLimit.limit.toLocaleString('fr-FR'), src: tokLimit.source })}
        </div>
      </Param>

      <div className="section-title">{t('Pénalités')}</div>
      <Param c={ctx} k="frequency_penalty" label={t('Pénalité de fréquence')} hint={t('Réduit les répétitions de mots déjà fréquents (−2 à 2).')}>
        <Slider value={p.frequency_penalty} min={-2} max={2} step={0.05} onChange={(v) => set('frequency_penalty', v)} />
      </Param>
      <Param c={ctx} k="presence_penalty" label={t('Pénalité de présence')} hint={t('Encourage à aborder de nouveaux sujets (−2 à 2).')}>
        <Slider value={p.presence_penalty} min={-2} max={2} step={0.05} onChange={(v) => set('presence_penalty', v)} />
      </Param>
      <Param c={ctx} k="repeat_penalty" label={t('Pénalité de répétition')} hint={t('Style llama.cpp/Ollama : 1 = aucune, 1,1 = légère.')}>
        <Slider value={p.repeat_penalty} min={0.5} max={2} step={0.01} onChange={(v) => set('repeat_penalty', v)} />
      </Param>

      <div className="section-title">{t('Contrôle')}</div>
      <Param c={ctx} k="stop" label={t('Séquences d\'arrêt')} hint={t('La génération s\'arrête dès qu\'une de ces chaînes apparaît. Entrée pour ajouter.')}>
        <div className="row wrap" style={{ marginBottom: 6, gap: 4 }}>
          {p.stop.map((s, i) => (
            <span key={i} className="badge">
              <span className="mono">{JSON.stringify(s)}</span>
              <button className="remove-x" style={{ position: 'static', width: 16, height: 16, border: 'none' }} onClick={() => set('stop', p.stop.filter((_, j) => j !== i))}>
                <Icon name="x" size={10} />
              </button>
            </span>
          ))}
        </div>
        <input
          className="input mono"
          placeholder={t('Ex. : ###  ou  \\nUser:')}
          value={stopDraft}
          onChange={(e) => setStopDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && stopDraft) {
              e.preventDefault();
              set('stop', [...p.stop, stopDraft.replace(/\\n/g, '\n').replace(/\\t/g, '\t')]);
              setStopDraft('');
            }
          }}
        />
      </Param>
      <Param c={ctx} k="seed" label={t('Graine (seed)')} hint={t('Fixe la graine pour des réponses reproductibles. Vide = aléatoire.')}>
        <div className="row">
          <input className="input" type="number" placeholder={t('aléatoire')} value={p.seed ?? ''} onChange={(e) => set('seed', e.target.value === '' ? null : Number(e.target.value))} />
          <button className="btn small" title={t('Tirer une graine')} onClick={() => set('seed', Math.floor(Math.random() * 2 ** 31))}>
            🎲
          </button>
        </div>
      </Param>

      <div className="section-title">{t('Contexte et mémoire')}</div>
      <Param c={ctx} k="num_ctx" label={t('Taille de contexte (num_ctx)')} hint={t('Fenêtre de contexte demandée au modèle local (Ollama). Plus grand = plus de mémoire vive.') + (model?.contextLength ? ` ${t('Max du modèle')} : ${model.contextLength.toLocaleString()}.` : '')}>
        <Slider value={p.num_ctx} min={512} max={model?.contextLength && model.contextLength > 8192 ? Math.min(model.contextLength, 1048576) : 131072} step={512} onChange={(v) => set('num_ctx', v)} />
      </Param>
      <div className="field">
        <span className="field-label">{t('Messages gardés en mémoire')}</span>
        <Slider value={p.memoryMessages} min={0} max={100} step={1} onChange={(v) => set('memoryMessages', v)} />
        <div className="hint">{t('Nombre de derniers messages envoyés au modèle. 0 = tout l\'historique.')}</div>
      </div>
      <div className="field">
        <Switch checked={p.autoSummarize} onChange={(v) => set('autoSummarize', v)} label={t('Résumé automatique du contexte long')} />
        <div className="hint">{t('Quand l\'historique dépasse le seuil, les anciens messages sont résumés par le modèle et remplacés par ce résumé.')}</div>
        {p.autoSummarize && (
          <>
            <span className="field-label" style={{ marginTop: 6 }}>
              {t('Seuil de déclenchement (% du contexte)')}
            </span>
            <Slider value={p.summarizeThreshold} min={20} max={95} step={5} onChange={(v) => set('summarizeThreshold', v)} />
          </>
        )}
      </div>

      <div className="section-title">{t('Réponse')}</div>
      <div className="field">
        <span className="field-label">{t('Format de réponse')}</span>
        <Segmented value={p.responseFormat} onChange={(v) => set('responseFormat', v)} options={[{ value: 'text', label: t('Texte') }, { value: 'json', label: t('JSON') }]} />
        {p.responseFormat === 'json' && model && !model.capabilities.json && <div className="hint" style={{ color: 'var(--warn)' }}>{t('Ce modèle n\'annonce pas de mode JSON : la consigne sera ajoutée au prompt.')}</div>}
      </div>
      <div className="field">
        <Switch checked={p.stream} onChange={(v) => set('stream', v)} label={t('Streaming (affichage progressif)')} />
      </div>
      <div className="field">
        <Switch checked={p.think} onChange={(v) => set('think', v)} label={t('Raisonnement visible (modèles "thinking")')} />
        <div className="hint">{model?.capabilities.thinking ? t('Ce modèle sait raisonner : sa réflexion s\'affiche au-dessus de la réponse.') : t('Sans effet si le modèle ne gère pas le raisonnement.')}</div>
      </div>

      <div className="section-title">{t('Outils (function calling)')}</div>
      <div className="field">
        <Switch checked={p.toolsEnabled} onChange={(v) => set('toolsEnabled', v)} label={t('Activer les outils')} />
        {p.toolsEnabled && model && !model.capabilities.tools && <div className="hint" style={{ color: 'var(--warn)' }}>{t('Le modèle actuel n\'annonce pas le function calling : les outils ne seront pas envoyés.')}</div>}
      </div>
      {p.toolsEnabled && (
        <div className="field">
          {[...BUILTIN_TOOLS, ...customTools].map((tool) => (
            <label key={tool.id} className="row" style={{ alignItems: 'flex-start', gap: 8, padding: '4px 0', cursor: 'pointer' }}>
              <input
                type="checkbox"
                style={{ accentColor: 'var(--accent)', marginTop: 4 }}
                checked={p.enabledTools.includes(tool.id)}
                onChange={(e) => set('enabledTools', e.target.checked ? [...p.enabledTools, tool.id] : p.enabledTools.filter((x) => x !== tool.id))}
              />
              <span>
                <span className="mono small">{tool.name}</span> {tool.builtin ? <span className="badge">{t('intégré')}</span> : <span className="badge accent">{t('personnalisé')}</span>}
                <div className="hint">{tool.description}</div>
              </span>
            </label>
          ))}
          <button className="btn small" onClick={() => useStore.getState().setView('settings', 'tools')}>
            <Icon name="wrench" size={14} /> {t('Gérer les outils')}
          </button>
        </div>
      )}
    </div>
  );
}
