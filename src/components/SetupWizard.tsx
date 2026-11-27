/**
 * Assistant de configuration pas à pas : Ollama (modèles locaux), ComfyUI (images locales),
 * clés API, puis récapitulatif de l'état de chaque fournisseur. Ouvert au premier lancement et
 * relançable depuis les Réglages. Chaque étape peut être passée ; rien n'est appelé sur le réseau
 * en dehors des tests de fournisseurs décrits à l'écran.
 */
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';
import { PRESETS, presetOf } from '../providers/presets';
import { chatAdapterOf, imageAdapterOf, providerFromPreset } from '../providers/registry';
import type { ModelInfo, ProviderConfig } from '../providers/types';
import { describeError, useStore } from '../store/store';
import { CATEGORY_LABEL } from './ModelPicker';
import { ComfyHelp, HelpButton, KeyHelp, OllamaHelp, providerStatus, STATUS_LABEL, StatusPill } from './SetupHelp';
import { Icon } from './Icon';

type ApplyRef = MutableRefObject<(() => void) | null>;

const STEPS = [
  { id: 'ollama', label: 'Ollama', icon: 'server' },
  { id: 'comfy', label: 'ComfyUI', icon: 'image' },
  { id: 'keys', label: 'Clés API', icon: 'plug' },
  { id: 'summary', label: 'Récapitulatif', icon: 'check' },
] as const;

const cleanUrl = (u: string) => u.trim().replace(/\/+$/, '');

/** Fournisseur du préréglage donné (le crée s'il n'existe pas encore). */
function ensureProvider(preset: string, over: Partial<ProviderConfig> = {}): string {
  const s = useStore.getState();
  const found = s.settings.providers.find((p) => p.preset === preset);
  if (found) return found.id;
  const p = providerFromPreset(preset, over);
  s.addProvider(p);
  return p.id;
}

/** Le modèle par défaut est-il un modèle de démonstration (ou introuvable) ? */
function defaultIsDemo(): boolean {
  const s = useStore.getState().settings;
  const pid = s.defaultModel.split('::')[0];
  const p = s.providers.find((x) => x.id === pid);
  return !p || p.category === 'demo' || !p.enabled;
}

// ——— Étape 1 : Ollama ———

function OllamaStep({ applyRef }: { applyRef: ApplyRef }) {
  const t = useT();
  const s = useStore();
  const prov = s.settings.providers.find((p) => p.preset === 'ollama');
  const [url, setUrl] = useState(prov?.baseUrl || 'http://localhost:11434');
  const [phase, setPhase] = useState<'idle' | 'testing' | 'ok' | 'ko'>('idle');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [error, setError] = useState('');
  const [testedUrl, setTestedUrl] = useState('');
  const [checked, setChecked] = useState<string[]>([]);

  const run = async (raw: string) => {
    const u = cleanUrl(raw);
    if (!u) return;
    setPhase('testing');
    setError('');
    const tmp: ProviderConfig = { ...(prov || providerFromPreset('ollama')), baseUrl: u };
    try {
      const list = await chatAdapterOf(tmp).listModels(tmp);
      setModels(list);
      // Coche les modèles déjà choisis, sinon tous
      const prev = prov?.selectedModels?.length ? prov.selectedModels.filter((id) => list.some((m) => m.id === id)) : [];
      setChecked(prev.length ? prev : list.map((m) => m.id));
      setTestedUrl(u);
      setPhase('ok');
    } catch (e: any) {
      setError(describeError(e, tmp));
      setTestedUrl(u);
      setPhase('ko');
    }
  };

  useEffect(() => {
    run(url);
    // Essai automatique une seule fois à l'ouverture de l'étape
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  applyRef.current = () => {
    const u = cleanUrl(url);
    if (!u) return;
    const id = ensureProvider('ollama', { baseUrl: u });
    if (phase === 'ok' && testedUrl === u) {
      const all = models.map((m) => m.id);
      const none = checked.length === 0;
      s.updateProvider(id, {
        baseUrl: u,
        enabled: !none,
        models,
        lastRefresh: Date.now(),
        selectedModels: none || checked.length === all.length ? undefined : [...checked],
      });
      s.updateProvider(id, { lastTest: { ok: true, message: t('{n} modèle(s) installé(s)', { n: models.length }), at: Date.now() } });
      // Modèle par défaut : le premier modèle coché qui tourne vraiment en local (pas « :cloud »)
      const first = checked.find((x) => !/[:-]cloud$/i.test(x)) || checked[0];
      if (!none && defaultIsDemo()) s.updateSettings((st) => void (st.defaultModel = `${id}::${first}`));
    } else {
      s.updateProvider(id, { baseUrl: u });
      if (phase === 'ko' && testedUrl === u) s.updateProvider(id, { lastTest: { ok: false, message: error, at: Date.now() } });
    }
  };

  const toggle = (id: string) => setChecked((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  return (
    <div data-step="ollama">
      <h3 className="wizard-h">{t('Modèles locaux gratuits avec Ollama')}</h3>
      <p className="hint">{t('Ollama fait tourner des modèles de langage sur votre ordinateur, sans clé ni abonnement. DACS teste automatiquement l’adresse habituelle.')}</p>
      <div className="field">
        <label>
          {t('Adresse d’Ollama')}{' '}
          <HelpButton title={t('Aide — Ollama')}>
            <OllamaHelp url={url} />
          </HelpButton>
        </label>
        <div className="row">
          <input className="input mono" data-field="wizard-ollama-url" aria-label={t('Adresse d’Ollama')} value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run(url)} />
          <button className="btn" onClick={() => run(url)} disabled={phase === 'testing'} data-action="wizard-ollama-test">
            <Icon name={phase === 'testing' ? 'loader' : 'plug'} size={14} className={phase === 'testing' ? 'spin' : ''} /> {t('Tester')}
          </button>
        </div>
      </div>
      {phase === 'testing' && <div className="wizard-result">{t('Test de {u}…', { u: cleanUrl(url) })}</div>}
      {phase === 'ok' && (
        <>
          <div className="wizard-result ok">
            <Icon name="check" size={16} /> {t('Ollama répond : {n} modèle(s) installé(s). Cochez ceux à utiliser dans DACS.', { n: models.length })}
          </div>
          {models.length ? (
            <>
              <div className="row" style={{ margin: '10px 0 6px' }}>
                <strong className="grow">{t('{a} / {b} modèle(s) coché(s)', { a: checked.length, b: models.length })}</strong>
                <button className="btn small ghost" onClick={() => setChecked(models.map((m) => m.id))}>
                  {t('Tout cocher')}
                </button>
                <button className="btn small ghost" onClick={() => setChecked([])}>
                  {t('Tout décocher')}
                </button>
              </div>
              <div className="wizard-models">
                {models.map((m) => (
                  <label key={m.id} className={`wizard-model ${checked.includes(m.id) ? 'on' : ''}`}>
                    <input type="checkbox" checked={checked.includes(m.id)} onChange={() => toggle(m.id)} />
                    <span className="grow" style={{ minWidth: 0 }}>
                      <span className="mono ellipsis" style={{ display: 'block' }}>{m.id}</span>
                      {m.details && <span className="hint">{m.details}</span>}
                    </span>
                  </label>
                ))}
              </div>
              {checked.length === 0 && <p className="hint" style={{ color: 'var(--warn)' }}>{t('Aucun modèle coché : Ollama sera désactivé.')}</p>}
            </>
          ) : (
            <p className="hint">
              {t('Aucun modèle installé pour l’instant. Téléchargez-en un, par exemple :')} <code>ollama pull llama3.2</code> {t('puis cliquez sur « Tester ».')}
            </p>
          )}
        </>
      )}
      {phase === 'ko' && (
        <>
          <div className="wizard-result ko">
            <Icon name="alert" size={16} /> <span>{error}</span>
          </div>
          <OllamaHelp url={url} />
        </>
      )}
    </div>
  );
}

// ——— Étape 2 : ComfyUI ———

function ComfyStep({ applyRef }: { applyRef: ApplyRef }) {
  const t = useT();
  const s = useStore();
  const prov = s.settings.providers.find((p) => p.preset === 'comfyui');
  const [url, setUrl] = useState(prov?.baseUrl || 'http://127.0.0.1:8188');
  const [phase, setPhase] = useState<'idle' | 'testing' | 'ok' | 'ko'>('idle');
  const [trying, setTrying] = useState('');
  const [message, setMessage] = useState('');
  const [testedUrl, setTestedUrl] = useState('');
  const runId = useRef(0);

  const testOne = async (u: string) => {
    const tmp: ProviderConfig = { ...(prov || providerFromPreset('comfyui')), baseUrl: u };
    return imageAdapterOf(tmp).test(tmp);
  };

  /** Essaie une ou plusieurs adresses dans l'ordre ; garde la première qui répond. */
  const run = async (candidates: string[]) => {
    const my = ++runId.current;
    setPhase('testing');
    let lastErr = '';
    for (const c of candidates) {
      const u = cleanUrl(c);
      if (!u) continue;
      setTrying(u);
      try {
        const msg = await testOne(u);
        if (my !== runId.current) return;
        setUrl(u);
        setTestedUrl(u);
        setMessage(msg);
        setPhase('ok');
        return;
      } catch (e: any) {
        lastErr = describeError(e, { ...(prov || providerFromPreset('comfyui')), baseUrl: u });
      }
    }
    if (my !== runId.current) return;
    setTestedUrl(cleanUrl(candidates[candidates.length - 1] || ''));
    setMessage(lastErr);
    setPhase('ko');
  };

  useEffect(() => {
    run([...new Set([prov?.baseUrl, 'http://127.0.0.1:8188', 'http://127.0.0.1:8000'].filter(Boolean) as string[])]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  applyRef.current = () => {
    const u = cleanUrl(url);
    if (!u) return;
    if (phase === 'ok' && testedUrl === u) {
      const id = ensureProvider('comfyui', { baseUrl: u });
      s.updateProvider(id, { baseUrl: u, enabled: true });
      s.updateProvider(id, { lastTest: { ok: true, message, at: Date.now() } });
      const now = useStore.getState().settings;
      const cur = now.providers.find((p) => p.id === now.imageProvider);
      if (!cur || cur.category === 'demo' || !cur.enabled) s.updateSettings((st) => void (st.imageProvider = id));
      s.refreshModels(id, true).catch(() => {});
    } else if (prov) {
      // Pas de réponse : on garde l'adresse saisie sur la carte existante, sans en créer une nouvelle
      s.updateProvider(prov.id, { baseUrl: u });
      if (phase === 'ko' && testedUrl === u) s.updateProvider(prov.id, { lastTest: { ok: false, message, at: Date.now() } });
    }
  };

  return (
    <div data-step="comfy">
      <h3 className="wizard-h">{t('Images locales avec ComfyUI')}</h3>
      <p className="hint">{t('ComfyUI génère des images sur votre ordinateur. DACS essaie automatiquement http://127.0.0.1:8188 puis http://127.0.0.1:8000 (ComfyUI Desktop).')}</p>
      <div className="field">
        <label>
          {t('Adresse de ComfyUI')}{' '}
          <HelpButton title={t('Aide — ComfyUI')}>
            <ComfyHelp />
          </HelpButton>
        </label>
        <div className="row">
          <input className="input mono" data-field="wizard-comfy-url" aria-label={t('Adresse de ComfyUI')} value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run([url])} />
          <button className="btn" onClick={() => run([url])} disabled={phase === 'testing'} data-action="wizard-comfy-test">
            <Icon name={phase === 'testing' ? 'loader' : 'plug'} size={14} className={phase === 'testing' ? 'spin' : ''} /> {t('Tester')}
          </button>
        </div>
      </div>
      {phase === 'testing' && <div className="wizard-result">{t('Essai de {u}…', { u: trying })}</div>}
      {phase === 'ok' && (
        <>
          <div className="wizard-result ok">
            <Icon name="check" size={16} /> {message} — {cleanUrl(url)}
          </div>
          <p className="hint">
            <Icon name="info" size={13} /> {t('Prochaine étape après l’assistant : importez vos workflows au format API (ComfyUI : Workflow → Export (API)) dans Réglages → Fournisseurs → ComfyUI → Workflows.')}
          </p>
        </>
      )}
      {phase === 'ko' && (
        <>
          <div className="wizard-result ko">
            <Icon name="alert" size={16} /> <span>{message}</span>
          </div>
          <ComfyHelp />
        </>
      )}
      {phase !== 'ok' && <p className="hint">{t('Pas de ComfyUI ? Cliquez sur « Passer » : vous pourrez l’ajouter plus tard.')}</p>}
    </div>
  );
}

// ——— Étape 3 : clés API ———

function KeyRow({ presetKey, provider }: { presetKey: string; provider?: ProviderConfig }) {
  const t = useT();
  const s = useStore();
  const pr = presetOf(presetKey);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!pr) return null;
  const p = provider;
  const st = p ? providerStatus(p) : 'unset';

  const onChange = (v: string) => {
    const key = v.trim();
    if (p) s.updateProvider(p.id, { apiKey: key });
    else if (key) s.addProvider(providerFromPreset(presetKey, { apiKey: key }));
  };

  return (
    <div className="wizard-key" data-key-row={presetKey}>
      <div className="row wrap" style={{ gap: 8 }}>
        <span className={`status-dot ${st}`} title={t(STATUS_LABEL[st])} />
        <strong className="grow">
          {p?.name || pr.name} <span className="badge">{t(CATEGORY_LABEL[pr.category])}</span> {pr.kind === 'image' && <span className="badge accent">{t('Images')}</span>}
        </strong>
        {pr.keyUrl && (
          <a className="small" href={pr.keyUrl} target="_blank" rel="noreferrer">
            {t('Où obtenir une clé ?')} ↗
          </a>
        )}
        <HelpButton title={t('Aide — clé {name}', { name: pr.name })}>
          <KeyHelp preset={presetKey} />
        </HelpButton>
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <input
          className="input mono"
          type={show ? 'text' : 'password'}
          autoComplete="off"
          spellCheck={false}
          placeholder={presetKey === 'anthropic' ? 'sk-ant-…' : 'sk-…'}
          value={p?.apiKey || ''}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t('Clé API {name}', { name: pr.name })}
          data-field={`wizard-key-${presetKey}`}
        />
        <button className="btn" onClick={() => setShow(!show)} title={show ? t('Masquer') : t('Afficher')} aria-label={show ? t('Masquer la clé') : t('Afficher la clé')}>
          <Icon name={show ? 'eyeOff' : 'eye'} size={15} />
        </button>
        <button
          className="btn"
          disabled={!p?.apiKey || busy}
          onClick={async () => {
            setBusy(true);
            await s.testProvider(p!.id);
            setBusy(false);
          }}
          data-action={`wizard-key-test-${presetKey}`}
        >
          <Icon name={busy ? 'loader' : 'plug'} size={14} className={busy ? 'spin' : ''} /> {t('Tester la clé')}
        </button>
      </div>
      {p?.lastTest && (st === 'ok' || st === 'ko') && (
        <div className={`wizard-result ${st}`} style={{ marginTop: 6 }}>
          <Icon name={st === 'ok' ? 'check' : 'alert'} size={15} /> <span>{p.lastTest.message}</span>
        </div>
      )}
      {p?.apiKey && st === 'untested' && <div className="hint" style={{ color: 'var(--warn)', marginTop: 4 }}>{t('Clé enregistrée, pas encore testée.')}</div>}
    </div>
  );
}

function KeysStep() {
  const t = useT();
  const s = useStore();
  const [extra, setExtra] = useState<string[]>([]);
  const providers = s.settings.providers;
  // OpenAI et Anthropic toujours proposés, puis les autres fournisseurs à clé déjà configurés
  const base = ['openai', 'anthropic'];
  // (les lignes ajoutées pendant l'étape gardent leur place : la saisie ne perd pas le focus)
  const configured = providers.filter((p) => presetOf(p.preset)?.needsKey && !base.includes(p.preset) && !extra.includes(p.preset));
  const shownPresets = new Set([...base, ...configured.map((p) => p.preset), ...extra]);
  const addable = PRESETS.filter((p) => p.needsKey && !shownPresets.has(p.key));

  return (
    <div data-step="keys">
      <h3 className="wizard-h">{t('Clés API des fournisseurs en ligne')}</h3>
      <p className="hint">{t('Optionnel : collez la clé des services que vous utilisez (OpenAI, Anthropic…), puis testez-la. Vous pouvez passer cette étape et utiliser seulement vos modèles locaux.')}</p>
      <div className="wizard-note">
        <Icon name="eyeOff" size={15} /> {t('Vos clés restent dans votre navigateur (localStorage) et ne sont envoyées qu’aux fournisseurs correspondants.')}
      </div>
      {base.map((k) => (
        <KeyRow key={k} presetKey={k} provider={providers.find((p) => p.preset === k)} />
      ))}
      {configured.map((p) => (
        <KeyRow key={p.id} presetKey={p.preset} provider={p} />
      ))}
      {extra.map((k) => (
          <KeyRow key={k} presetKey={k} provider={providers.find((p) => p.preset === k)} />
        ))}
      {addable.length > 0 && (
        <div className="field" style={{ marginTop: 12 }}>
          <label>{t('Ajouter la clé d’un autre fournisseur')}</label>
          <select className="select" value="" onChange={(e) => e.target.value && setExtra((x) => [...x, e.target.value])} data-field="wizard-key-add">
            <option value="">{t('— Choisir un fournisseur —')}</option>
            {addable.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

// ——— Étape 4 : récapitulatif ———

function SummaryStep() {
  const t = useT();
  const s = useStore();
  const [busyAll, setBusyAll] = useState(false);
  const providers = s.settings.providers;
  return (
    <div data-step="summary">
      <h3 className="wizard-h">{t('Récapitulatif')}</h3>
      <div className="row wrap wizard-legend">
        <span>
          <span className="status-dot ok" /> {t('testé OK')}
        </span>
        <span>
          <span className="status-dot untested" /> {t('configuré, non testé')}
        </span>
        <span>
          <span className="status-dot ko" /> {t('échec')}
        </span>
        <span>
          <span className="status-dot unset" /> {t('non configuré')}
        </span>
        <span className="grow" />
        <button
          className="btn small"
          disabled={busyAll}
          onClick={async () => {
            setBusyAll(true);
            await Promise.all(providers.filter((p) => p.enabled).map((p) => s.testProvider(p.id)));
            setBusyAll(false);
          }}
        >
          <Icon name={busyAll ? 'loader' : 'refresh'} size={14} className={busyAll ? 'spin' : ''} /> {t('Tout re-tester')}
        </button>
      </div>
      <div className="table-scroll">
        <table className="model-table wizard-table">
          <thead>
            <tr>
              <th>{t('État')}</th>
              <th>{t('Fournisseur')}</th>
              <th>{t('Détail')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {providers.map((p) => (
              <SummaryRow key={p.id} p={p} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">{t('Vous pourrez relancer cet assistant à tout moment : Réglages → « Assistant de configuration ». Les mêmes pastilles d’état restent visibles dans Réglages → Fournisseurs.')}</p>
    </div>
  );
}

function SummaryRow({ p }: { p: ProviderConfig }) {
  const t = useT();
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const st = providerStatus(p);
  return (
    <tr data-summary-row={p.preset} data-status={st}>
      <td style={{ whiteSpace: 'nowrap' }}>
        <span className={`status-chip ${st}`}>
          <span className={`status-dot ${st}`} /> {t(STATUS_LABEL[st])}
        </span>
      </td>
      <td>
        <strong>{p.name}</strong> {p.kind === 'image' && <span className="badge accent">{t('Images')}</span>} {!p.enabled && <span className="badge">{t('désactivé')}</span>}
      </td>
      <td className="small" style={{ maxWidth: 340 }}>
        <span className="wizard-detail">{p.lastTest ? p.lastTest.message : p.category === 'demo' ? t('Mode démo : fonctionne sans serveur ni clé') : st === 'unset' ? t('Clé API manquante') : t('Jamais testé')}</span>
      </td>
      <td>
        <button
          className="btn small"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await s.testProvider(p.id);
            setBusy(false);
          }}
        >
          <Icon name={busy ? 'loader' : 'refresh'} size={13} className={busy ? 'spin' : ''} /> {t('Re-tester')}
        </button>
      </td>
    </tr>
  );
}

// ——— Assistant ———

export function SetupWizard() {
  const t = useT();
  const s = useStore();
  const [step, setStep] = useState(0);
  const applyRef = useRef<(() => void) | null>(null);
  const cur = STEPS[step];

  const close = () => {
    s.updateSettings((st) => void (st.setupWizardDone = true));
    s.set({ wizardOpen: false });
  };
  const go = (i: number) => {
    applyRef.current = null;
    setStep(Math.max(0, Math.min(STEPS.length - 1, i)));
  };
  const next = () => {
    applyRef.current?.();
    go(step + 1);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelectorAll('.modal-backdrop')[1] && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div className="modal-backdrop wizard-backdrop">
      <div className="modal wide wizard" role="dialog" aria-modal="true" aria-label={t('Assistant de configuration')}>
        <div className="modal-head">
          <img src="./logo.png" srcSet="./logo.png 1x, ./logo@2x.png 2x" alt="" height={26} style={{ height: 26, width: 'auto' }} />
          <div className="grow ellipsis">{t('Assistant de configuration')}</div>
          <button className="icon-btn" onClick={close} aria-label={t('Fermer')} title={t('Fermer')}>
            <Icon name="x" />
          </button>
        </div>
        <ol className="wizard-steps">
          {STEPS.map((x, i) => (
            <li key={x.id} className={i === step ? 'on' : i < step ? 'done' : ''}>
              <button type="button" onClick={() => go(i)}>
                <span className="wizard-num">{i < step ? <Icon name="check" size={12} /> : i + 1}</span>
                <span className="wizard-label">{t(x.label)}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="modal-body wizard-body">
          {step === 0 && (
            <p className="wizard-welcome">
              {t('Bienvenue dans DACS ! Branchons vos modèles en quelques étapes. Chaque étape peut être passée, et rien n’est obligatoire : le mode démo fonctionne sans rien configurer.')}
            </p>
          )}
          {cur.id === 'ollama' && <OllamaStep applyRef={applyRef} />}
          {cur.id === 'comfy' && <ComfyStep applyRef={applyRef} />}
          {cur.id === 'keys' && <KeysStep />}
          {cur.id === 'summary' && <SummaryStep />}
        </div>
        <div className="modal-foot wizard-foot">
          {step > 0 && (
            <button className="btn" onClick={() => go(step - 1)}>
              <Icon name="chevronRight" size={14} style={{ transform: 'rotate(180deg)' }} /> {t('Précédent')}
            </button>
          )}
          <span className="grow" />
          {cur.id !== 'summary' ? (
            <>
              <button className="btn ghost" onClick={() => go(step + 1)} data-action="wizard-skip">
                {t('Passer')}
              </button>
              <button className="btn primary" onClick={next} data-action="wizard-next">
                {t('Suivant')} <Icon name="chevronRight" size={14} />
              </button>
            </>
          ) : (
            <button className="btn primary" onClick={close} data-action="wizard-finish">
              <Icon name="check" size={14} /> {t('Terminer')}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
