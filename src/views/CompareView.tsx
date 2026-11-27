/**
 * Comparaison : envoie le même prompt à 2–4 modèles en parallèle et affiche côte à côte
 * réponses, temps de première réponse, durée, tokens/s, tokens et coût.
 */
import { useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Markdown } from '../components/Markdown';
import { CATEGORY_COLOR, ModelPicker } from '../components/ModelPicker';
import { Slider } from '../components/ui';
import { useT } from '../i18n';
import { costOf, estimateTokens, formatCost, formatTokens } from '../lib/tokens';
import { uid } from '../lib/util';
import { callModel } from '../store/engine';
import { describeError, resolveModel, useStore } from '../store/store';

interface Col {
  ref: string;
  text: string;
  reasoning: string;
  running: boolean;
  error?: string;
  ttft?: number;
  duration?: number;
  usage?: { input: number; output: number; estimated: boolean };
  cost?: number;
}

export function CompareView() {
  const t = useT();
  const s = useStore();
  const settings = s.settings;
  const [refs, setRefs] = useState<string[]>(() => [settings.defaultModel].filter(Boolean));
  const [cols, setCols] = useState<Record<string, Col>>({});
  const [prompt, setPrompt] = useState('');
  const [system, setSystem] = useState(settings.defaultParams.systemPrompt);
  const [temperature, setTemperature] = useState(settings.defaultParams.temperature);
  const [maxTokens, setMaxTokens] = useState(Math.min(settings.defaultParams.max_tokens, 2048));
  const [picker, setPicker] = useState(false);
  const ctrls = useRef<AbortController[]>([]);
  const running = Object.values(cols).some((c) => c.running);

  const patch = (ref: string, p: Partial<Col>) => setCols((c) => ({ ...c, [ref]: { ...c[ref], ...p } }));

  async function runOne(ref: string) {
    const { provider, model } = resolveModel(settings, ref);
    setCols((c) => ({ ...c, [ref]: { ref, text: '', reasoning: '', running: true } }));
    if (!provider || !model) return patch(ref, { running: false, error: t('Modèle introuvable') });
    const ctrl = new AbortController();
    ctrls.current.push(ctrl);
    const params = { ...settings.defaultParams, systemPrompt: system, temperature, max_tokens: maxTokens, toolsEnabled: false };
    const t0 = performance.now();
    let first = 0;
    try {
      const r = await callModel({
        provider,
        model,
        params,
        messages: [{ id: 'c', role: 'user', content: prompt, createdAt: Date.now() }],
        tools: [],
        signal: ctrl.signal,
        onDelta: (d) => {
          if (!first) first = performance.now() - t0;
          setCols((c) => ({ ...c, [ref]: { ...c[ref], text: c[ref].text + (d.content || ''), reasoning: c[ref].reasoning + (d.reasoning || ''), ttft: first } }));
        },
      });
      const estimated = !r.usage || (!r.usage.input && !r.usage.output);
      const usage = estimated ? { input: estimateTokens(system + prompt), output: estimateTokens(r.content), estimated: true } : { ...r.usage!, estimated: false };
      patch(ref, { running: false, text: r.content, reasoning: r.reasoning || '', duration: performance.now() - t0, usage, cost: costOf(model, usage.input, usage.output) });
    } catch (e: any) {
      patch(ref, { running: false, error: describeError(e, provider), duration: performance.now() - t0 });
    }
  }

  function runAll() {
    if (!prompt.trim() || !refs.length) return;
    ctrls.current = [];
    refs.forEach(runOne);
  }

  function toConversation(ref: string) {
    const c = cols[ref];
    s.newConversation({
      title: prompt.slice(0, 50),
      model: ref,
      params: { ...structuredClone(settings.defaultParams), systemPrompt: system, temperature, max_tokens: maxTokens },
      messages: [
        { id: uid(), role: 'user', content: prompt, createdAt: Date.now() },
        { id: uid(), role: 'assistant', content: c.text, reasoning: c.reasoning || undefined, createdAt: Date.now(), model: ref, usage: c.usage, cost: c.cost, durationMs: c.duration },
      ],
    });
  }

  const n = Math.max(1, refs.length);

  return (
    <div className="main-col">
      <header className="header bordered">
        {!s.sidebarOpen && (
          <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
            <Icon name="sidebar" />
          </button>
        )}
        <Icon name="columns" />
        <span className="header-title">{t('Comparer des modèles')}</span>
      </header>
      <div style={{ padding: '12px 16px 0', flexShrink: 0 }}>
        <div className="row wrap" style={{ marginBottom: 10 }}>
          {refs.map((ref) => {
            const { provider, model } = resolveModel(settings, ref);
            return (
              <span key={ref} className="badge" style={{ fontSize: '0.82em', padding: '3px 6px 3px 10px' }}>
                {provider && <span className="status-dot" style={{ background: CATEGORY_COLOR[provider.category] }} />}
                {model?.name || ref} <span className="muted">· {provider?.name}</span>
                <button className="icon-btn sm" style={{ width: 20, height: 20 }} onClick={() => setRefs(refs.filter((r) => r !== ref))} aria-label={t('Retirer')}>
                  <Icon name="x" size={12} />
                </button>
              </span>
            );
          })}
          {refs.length < 4 && (
            <button className="btn small" onClick={() => setPicker(true)}>
              <Icon name="plus" size={14} /> {t('Ajouter un modèle')} ({refs.length}/4)
            </button>
          )}
        </div>
        <details style={{ marginBottom: 8 }}>
          <summary className="muted small" style={{ cursor: 'pointer' }}>
            {t('Instructions et paramètres communs')} (T° {temperature}, max {maxTokens})
          </summary>
          <div className="grid-2" style={{ marginTop: 8 }}>
            <div className="field">
              <label>{t('Prompt système')}</label>
              <textarea className="textarea" rows={2} style={{ minHeight: 50 }} value={system} onChange={(e) => setSystem(e.target.value)} />
            </div>
            <div>
              <div className="field">
                <label>{t('Température')}</label>
                <Slider value={temperature} min={0} max={2} step={0.05} onChange={setTemperature} />
              </div>
              <div className="field">
                <label>{t('Tokens max (réponse)')}</label>
                <Slider value={maxTokens} min={16} max={32768} step={16} onChange={setMaxTokens} />
              </div>
            </div>
          </div>
        </details>
        <div className="composer" style={{ maxWidth: 'none' }}>
          <textarea
            value={prompt}
            rows={2}
            placeholder={t('Le même message sera envoyé à chaque modèle… (Ctrl+Entrée)')}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && runAll()}
          />
          <div className="composer-bar">
            <span className="composer-info">≈ {formatTokens(estimateTokens(system + prompt))} {t('tokens')}</span>
            {running ? (
              <button className="send-btn stop" onClick={() => ctrls.current.forEach((c) => c.abort())} title={t('Tout arrêter')}>
                <Icon name="stop" size={16} />
              </button>
            ) : (
              <button className="send-btn" onClick={runAll} disabled={!prompt.trim() || !refs.length} title={t('Lancer la comparaison')}>
                <Icon name="send" />
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="compare-grid" style={{ gridTemplateColumns: window.innerWidth < 760 ? '1fr' : `repeat(${n}, minmax(0, 1fr))` }}>
        {refs.map((ref) => {
          const c = cols[ref];
          const { model } = resolveModel(settings, ref);
          return (
            <div key={ref} className="compare-col">
              <div className="compare-col-head">
                <strong className="ellipsis grow small">{model?.name || ref}</strong>
                {c?.text && !c.running && (
                  <button className="btn small ghost" onClick={() => toConversation(ref)} title={t('Continuer en conversation')}>
                    <Icon name="chat" size={14} />
                  </button>
                )}
                <button className="icon-btn sm" disabled={!prompt.trim() || c?.running} onClick={() => runOne(ref)} title={t('Relancer ce modèle')}>
                  <Icon name="refresh" size={14} />
                </button>
              </div>
              <div className="compare-col-body">
                {!c && <div className="muted small">{t('En attente du prompt…')}</div>}
                {c?.reasoning && (
                  <details className="reasoning">
                    <summary>
                      <Icon name="brain" size={14} /> {t('Raisonnement')}
                    </summary>
                    <div className="content">{c.reasoning}</div>
                  </details>
                )}
                {c?.text && <Markdown text={c.text} />}
                {c?.running && !c.text && (
                  <div className="typing">
                    <span />
                    <span />
                    <span />
                  </div>
                )}
                {c?.error && <div className="error-box">{c.error}</div>}
              </div>
              {c && !c.running && (c.duration || c.usage) && (
                <div className="compare-col-foot">
                  {c.ttft !== undefined && <span title={t('Temps avant le premier token')}>⏱ {(c.ttft / 1000).toFixed(2)} s</span>}
                  {c.duration !== undefined && <span>Σ {(c.duration / 1000).toFixed(1)} s</span>}
                  {c.usage && (
                    <span>
                      {c.usage.estimated ? '≈' : ''}
                      {c.usage.input}↑ {c.usage.output}↓
                    </span>
                  )}
                  {c.usage && c.duration && <span>{Math.round(c.usage.output / (c.duration / 1000))} tok/s</span>}
                  <span>{formatCost(c.cost)}</span>
                </div>
              )}
            </div>
          );
        })}
        {!refs.length && <div className="empty-state">{t('Ajoutez 2 à 4 modèles pour les comparer.')}</div>}
      </div>
      {picker && <ModelPicker value="" title={t('Ajouter un modèle à comparer')} onSelect={(r) => !refs.includes(r) && setRefs([...refs, r])} onClose={() => setPicker(false)} />}
    </div>
  );
}
