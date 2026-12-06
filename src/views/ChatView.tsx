/**
 * Vue Chat : en-tête (sélecteur de modèle par conversation, actions), fil de discussion avec
 * défilement automatique, écran d'accueil, zone de saisie et panneau des paramètres.
 */
import { ThemeEmpty } from '../components/ThemeEmpty';
import { APP_FULL_NAME, APP_NAME } from '../config/app-info';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Composer } from '../components/Composer';
import { conversationExportItems } from '../components/exportItems';
import { Icon } from '../components/Icon';
import { MusicButton } from '../components/MusicButton';
import { MessageItem } from '../components/MessageItem';
import { OllamaStatus } from '../components/OllamaStatus';
import { CATEGORY_COLOR, ModelPicker } from '../components/ModelPicker';
import { ParamsPanel } from '../components/ParamsPanel';
import { SkillPicker } from '../components/SkillPicker';
import { MenuButton, type MenuItem } from '../components/ui';
import { useT } from '../i18n';
import { schedulePreload } from '../lib/ollamaLoad';
import { maxTokensLimit } from '../lib/tokenLimits';
import { formatCost, formatTokens } from '../lib/tokens';
import { modKey } from '../lib/util';
import type { GenParams } from '../providers/types';
import { DEFAULT_PARAMS } from '../store/defaults';
import { effectiveModelRef, resolveModel, useStore } from '../store/store';

export function ChatView() {
  const t = useT();
  const s = useStore();
  const { settings, activeId } = s;
  const conv = activeId ? s.conversations[activeId] || null : null;
  const streaming = conv ? !!s.streaming[conv.id] : false;
  const ref = effectiveModelRef(settings, conv);
  const { provider, model } = resolveModel(settings, ref);
  const params: GenParams = conv?.params || settings.defaultParams;
  const [picker, setPicker] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const ensureConv = useCallback(() => {
    const st = useStore.getState();
    const id = st.activeId && st.conversations[st.activeId] ? st.activeId : st.newConversation();
    return id;
  }, []);

  // Défilement automatique tant que l'utilisateur est en bas du fil
  const lastMsg = conv?.messages[conv.messages.length - 1];
  useEffect(() => {
    const el = threadRef.current;
    if (el && settings.behavior.autoScroll && stick.current) el.scrollTop = el.scrollHeight;
  }, [lastMsg?.content, lastMsg?.reasoning, conv?.messages.length, settings.behavior.autoScroll]);
  useEffect(() => {
    stick.current = true;
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeId]);

  // Résultat de recherche (Sidebar) : localise le passage exact dans le message visé, pas
  // seulement le message entier (un message peut faire plusieurs écrans). On réutilise la
  // recherche native du navigateur (celle de Ctrl+F, via window.find) en bornant son point de
  // départ juste avant ce message précis — ça évite de retomber sur le même mot affiché dans
  // l'extrait de la barre latérale, et ça retrouve l'occurrence exacte même à travers une mise en
  // forme Markdown (gras, liens…), ce qu'un simple scrollIntoView sur tout le message ne peut pas
  // faire. Si le navigateur ne supporte pas window.find (non-Chromium), on retombe sur l'ancien
  // comportement : centrer le message entier avec un bref flash.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const scrollTarget = s.scrollToMessageId;
  const scrollQuery = s.scrollToQuery;
  useEffect(() => {
    if (!scrollTarget || !conv) return;
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById(`msg-${scrollTarget}`);
      if (!el) return;
      let found = false;
      const win = window as Window & { find?: (text: string, caseSensitive?: boolean, backwards?: boolean, wrap?: boolean, wholeWord?: boolean, searchInFrames?: boolean, showDialog?: boolean) => boolean };
      if (scrollQuery && typeof win.find === 'function') {
        try {
          const sel = window.getSelection();
          const range = document.createRange();
          range.setStartBefore(el);
          range.collapse(true);
          sel?.removeAllRanges();
          sel?.addRange(range);
          found = win.find(scrollQuery, false, false, false, false, true, false);
        } catch {
          found = false;
        }
      }
      if (!found) {
        window.getSelection()?.removeAllRanges();
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setHighlightId(scrollTarget);
        setTimeout(() => setHighlightId((h) => (h === scrollTarget ? null : h)), 2000);
      }
    });
    useStore.setState({ scrollToMessageId: null, scrollToQuery: null });
    return () => cancelAnimationFrame(raf);
  }, [scrollTarget, scrollQuery, conv]);

  const setModel = (r: string) => {
    if (conv) s.updateConversation(conv.id, (c) => void (c.model = r));
    else s.updateSettings((st) => void (st.defaultModel = r));
    // Modèle Ollama local : chargement en mémoire lancé en arrière-plan pendant que l'utilisateur écrit
    const sel = resolveModel(useStore.getState().settings, r);
    schedulePreload(sel.provider, sel.model?.id);
    // Nouveau fournisseur / modèle : « Tokens max » ramené dans son plafond s'il le dépasse
    const { limit } = maxTokensLimit(sel.provider, sel.model);
    if (conv && conv.params.max_tokens > limit) s.updateConversation(conv.id, (c) => void (c.params.max_tokens = limit));
    if (!conv && useStore.getState().settings.defaultParams.max_tokens > limit) s.updateSettings((st) => void (st.defaultParams.max_tokens = limit));
  };

  const updateParams = (fn: (p: GenParams) => void) => {
    if (conv) s.updateConversation(conv.id, (c) => fn(c.params));
    else s.updateSettings((st) => fn(st.defaultParams));
  };

  const totals = conv?.messages.reduce(
    (a, m) => {
      if (m.usage) {
        a.input += m.usage.input;
        a.output += m.usage.output;
      }
      a.cost += m.cost || 0;
      return a;
    },
    { input: 0, output: 0, cost: 0 },
  );

  const convMenu = (): MenuItem[] =>
    conv
      ? [
          { label: t('Renommer'), icon: 'edit', onClick: async () => {
              const v = await s.ask(t('Renommer la conversation'), conv.title);
              if (v?.trim()) s.updateConversation(conv.id, (c) => void (c.title = v.trim()));
            } },
          { label: conv.pinned ? t('Désépingler') : t('Épingler'), icon: 'pin', onClick: () => s.updateConversation(conv.id, (c) => void (c.pinned = !c.pinned)) },
          ...conversationExportItems(conv),
          { separator: true },
          { label: t('Utiliser ce modèle par défaut'), icon: 'cpu', onClick: () => s.updateSettings((st) => void (st.defaultModel = ref)) },
          { label: t('Enregistrer ces paramètres par défaut'), icon: 'sliders', onClick: () => {
              s.updateSettings((st) => void (st.defaultParams = structuredClone(conv.params)));
              s.toast(t('Paramètres par défaut mis à jour'), 'success');
            } },
          { label: t('Effacer le résumé du contexte'), icon: 'reset', disabled: !conv.summary, onClick: () => s.updateConversation(conv.id, (c) => { c.summary = undefined; c.summaryUpTo = undefined; }) },
          { label: t('Vider les messages'), icon: 'x', onClick: async () => {
              if (await s.confirm(t('Effacer tous les messages de cette conversation ?'), true)) s.updateConversation(conv.id, (c) => { c.messages = []; c.summary = undefined; });
            } },
          { label: t('Supprimer la conversation'), icon: 'trash', danger: true, onClick: async () => {
              if (!settings.behavior.confirmDelete || (await s.confirm(t('Supprimer « {title} » ? Cette action est définitive.', { title: conv.title }), true))) s.deleteConversation(conv.id);
            } },
        ]
      : [];

  const personas = settings.prompts.filter((p) => p.kind === 'persona').slice(0, 6);
  const suggestions = [
    { title: t('Expliquer un concept'), text: t('Explique-moi simplement comment fonctionne un modèle de langage, avec une analogie.') },
    { title: t('Écrire du code'), text: t('Écris une fonction Python qui vérifie si une chaîne est un palindrome, avec des tests.') },
    { title: t('Formule mathématique'), text: t('Donne la formule de la loi normale en LaTeX et explique chaque terme.') },
    { title: t('Tableau comparatif'), text: t('Fais un tableau comparant Ollama, LM Studio et llama.cpp (avantages, limites).') },
  ];

  return (
    <div className="main-row">
      <div className="main-col">
        <header className={`header ${conv?.messages.length ? 'bordered' : ''}`}>
          {!s.sidebarOpen && (
            <button className="icon-btn" title={`${t('Afficher la barre latérale')} (${modKey}+B)`} onClick={() => s.set({ sidebarOpen: true })}>
              <Icon name="sidebar" />
            </button>
          )}
          <button className="model-btn" onClick={() => setPicker(true)} title={`${t('Changer de modèle')} (${modKey}+M)`}>
            {provider && <span className="provider-dot" style={{ background: CATEGORY_COLOR[provider.category] }} />}
            <span className="name">{model ? model.name : t('Choisir un modèle')}</span>
            {provider && <span className="badge hide-mobile">{provider.name}</span>}
            <Icon name="chevronDown" size={16} />
          </button>
          {conv && !conv.model && <span className="badge hide-mobile">{t('modèle global')}</span>}
          <SkillPicker conv={conv} ensureConv={ensureConv} />
          <div className="header-spacer" />
          {conv && totals && totals.input + totals.output > 0 && (
            <span className="muted small hide-mobile" title={t('Total de la conversation')}>
              {formatTokens(totals.input + totals.output)} tok · {formatCost(totals.cost)}
            </span>
          )}
          {conv && conv.messages.length > 0 && (
            <MenuButton items={() => conversationExportItems(conv)} title={t('Exporter la conversation en…')} align="right">
              <Icon name="download" />
            </MenuButton>
          )}
          <MusicButton />
          <button className={`icon-btn ${s.paramsOpen ? 'active' : ''}`} title={`${t('Paramètres de génération')} (${modKey}+⇧+P)`} onClick={() => s.set({ paramsOpen: !s.paramsOpen })}>
            <Icon name="sliders" />
          </button>
          {conv && (
            <MenuButton items={convMenu} title={t('Options de la conversation')} align="right">
              <Icon name="more" />
            </MenuButton>
          )}
        </header>

        <div
          className="thread"
          ref={threadRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          {!conv || conv.messages.length === 0 ? (
            <div className="welcome">
              <ThemeEmpty />
              <img className="welcome-logo" src="./logo.png" srcSet="./logo.png 1x, ./logo@2x.png 2x" alt="DACS" width={87} height={64} draggable={false} />
              <div className="welcome-brand">{APP_NAME}</div>
              <div className="welcome-sub">{APP_FULL_NAME}</div>
              <h1>{t('Que puis-je faire pour vous ?')}</h1>
              <div className="muted">
                {model ? t('Modèle : {m} · {p}', { m: model.name, p: provider?.name || '' }) : t('Aucun modèle sélectionné')}
                {provider?.category === 'demo' && <> — {t('mode démo, sans clé.')} <a href="#" onClick={(e) => (e.preventDefault(), s.setView('settings', 'providers'))}>{t('Brancher Ollama ou une clé API')}</a></>}
              </div>
              <OllamaStatus className="center" />
              <div className="persona-row">
                {personas.map((p) => (
                  <button
                    key={p.id}
                    className={`btn small ${conv?.personaId === p.id ? 'primary' : ''}`}
                    title={p.content}
                    onClick={() => {
                      const id = ensureConv();
                      s.updateConversation(id, (c) => {
                        c.params.systemPrompt = p.content;
                        if (p.temperature !== undefined) c.params.temperature = p.temperature;
                        c.personaId = p.id;
                        if (p.model) c.model = p.model;
                      });
                    }}
                  >
                    {p.icon} {p.name}
                  </button>
                ))}
              </div>
              <div className="suggestions">
                {suggestions.map((x) => (
                  <button key={x.title} className="suggestion" onClick={() => window.dispatchEvent(new CustomEvent('studio:insert', { detail: x.text }))}>
                    <strong>{x.title}</strong>
                    <span className="muted">{x.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className={`thread-inner density-${settings.appearance.density} ${settings.appearance.codeWrap ? 'code-wrap' : ''}`}>
              {conv.summary && (
                <div className="summary-banner">
                  <Icon name="info" size={16} />
                  <div className="grow">
                    <strong>{t('Contexte résumé automatiquement')}</strong>
                    <details>
                      <summary className="muted" style={{ cursor: 'pointer' }}>{t('Voir le résumé envoyé au modèle')}</summary>
                      <div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{conv.summary}</div>
                    </details>
                  </div>
                </div>
              )}
              {conv.messages.map((m, i) => (
                <div key={m.id} id={`msg-${m.id}`} className={highlightId === m.id ? 'msg-target' : undefined}>
                  <MessageItem convId={conv.id} msg={m} isLast={i === conv.messages.length - 1} streaming={streaming} />
                </div>
              ))}
            </div>
          )}
        </div>

        <Composer conv={conv} model={model} params={params} ensureConv={ensureConv} />
      </div>

      {s.paramsOpen && (
        <aside className="side-panel" aria-label={t('Paramètres de génération')}>
          <div className="side-panel-head">
            <Icon name="sliders" />
            <span className="grow ellipsis">{conv ? t('Paramètres de la conversation') : t('Paramètres par défaut')}</span>
            <button className="btn small ghost" title={t('Réinitialiser tous les paramètres')} onClick={() => updateParams((p) => Object.assign(p, structuredClone({ ...DEFAULT_PARAMS, systemPrompt: p.systemPrompt })))}>
              <Icon name="reset" size={14} /> {t('Reset')}
            </button>
            <button className="icon-btn" onClick={() => s.set({ paramsOpen: false })} aria-label={t('Fermer')}>
              <Icon name="x" />
            </button>
          </div>
          <div className="side-panel-body">
            {conv && (
              <div className="hint" style={{ marginBottom: 12 }}>
                {t('Ces réglages ne concernent que cette conversation. Les valeurs par défaut se règlent dans Réglages → Modèles & paramètres.')}
              </div>
            )}
            <ParamsPanel params={params} onChange={updateParams} model={model} provider={provider} />
          </div>
        </aside>
      )}

      {(picker || s.modelPickerFor) && (
        <ModelPicker
          value={ref}
          title={conv ? t('Modèle de cette conversation') : t('Modèle par défaut')}
          onSelect={setModel}
          onClose={() => {
            setPicker(false);
            s.set({ modelPickerFor: null });
          }}
        />
      )}
    </div>
  );
}
