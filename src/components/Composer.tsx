/**
 * Zone de saisie : texte auto-extensible, pièces jointes (bouton, coller, glisser-déposer),
 * compteur de tokens en direct + estimation du coût avant envoi, prompts rapides ("/"),
 * génération d'image depuis le chat, arrêt de la génération.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n';
import { readAttachment } from '../lib/files';
import { costOf, formatCost, formatTokens } from '../lib/tokens';
import { modKey } from '../lib/util';
import type { Attachment, Conversation, GenParams, ModelInfo } from '../providers/types';
import { estimateContext, generateImageInChat, sendMessage, stopGeneration } from '../store/engine';
import { useStore } from '../store/store';
import { Icon } from './Icon';

interface Props {
  conv: Conversation | null;
  model?: ModelInfo;
  params: GenParams;
  /** Crée la conversation si besoin et renvoie son id. */
  ensureConv: () => string;
}

export function Composer({ conv, model, params, ensureConv }: Props) {
  const t = useT();
  const behavior = useStore((s) => s.settings.behavior);
  const prompts = useStore((s) => s.settings.prompts);
  const imageProvider = useStore((s) => s.settings.providers.find((p) => p.id === s.settings.imageProvider && p.enabled));
  const streaming = useStore((s) => (conv ? !!s.streaming[conv.id] : false));
  const [text, setText] = useState('');
  const [atts, setAtts] = useState<Attachment[]>([]);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slashIdx, setSlashIdx] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Hauteur automatique
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, window.innerHeight * 0.4) + 'px';
  }, [text]);

  // Focus sur changement de conversation + raccourci global "focus"
  useEffect(() => {
    if (window.innerWidth > 640) ta.current?.focus();
  }, [conv?.id]);
  useEffect(() => {
    const f = () => ta.current?.focus();
    window.addEventListener('studio:focus-composer', f);
    const ins = (e: Event) => {
      setText((x) => x + (e as CustomEvent).detail);
      ta.current?.focus();
    };
    window.addEventListener('studio:insert', ins);
    return () => {
      window.removeEventListener('studio:focus-composer', f);
      window.removeEventListener('studio:insert', ins);
    };
  }, []);

  const tokens = useMemo(() => estimateContext(conv, text, atts, params), [conv, text, atts, params]);
  const inputCost = costOf(model, tokens, 0);
  const maxCost = costOf(model, 0, params.max_tokens);
  const ctxLimit = model?.contextLength;
  const imgs = atts.filter((a) => a.kind === 'image');
  const visionWarn = imgs.length > 0 && model && !model.capabilities.vision;

  async function addFiles(files: FileList | File[]) {
    setBusy(true);
    for (const f of Array.from(files)) {
      try {
        const a = await readAttachment(f);
        setAtts((x) => [...x, a]);
      } catch (e) {
        useStore.getState().toast((e as Error).message, 'error');
      }
    }
    setBusy(false);
  }

  const slashOpen = text.startsWith('/') && !text.includes(' ') && !text.startsWith('/erreur');
  const slashItems = slashOpen ? prompts.filter((p) => p.name.toLowerCase().includes(text.slice(1).toLowerCase()) || p.id.includes(text.slice(1).toLowerCase())) : [];

  function applyPrompt(i: number) {
    const p = slashItems[i];
    if (!p) return;
    if (p.kind === 'persona') {
      const id = ensureConv();
      useStore.getState().updateConversation(id, (c) => {
        c.params.systemPrompt = p.content;
        if (p.temperature !== undefined) c.params.temperature = p.temperature;
        c.personaId = p.id;
        if (p.model) c.model = p.model;
      });
      useStore.getState().toast(`${t('Persona appliquée')} : ${p.name}`, 'success');
      setText('');
    } else setText(p.content);
    ta.current?.focus();
  }

  function submit() {
    if (streaming) return;
    if (!text.trim() && !atts.length) return;
    const id = ensureConv();
    const content = text.trim();
    setText('');
    setAtts([]);
    sendMessage(id, content, atts);
  }

  function submitImage() {
    if (!text.trim() || streaming) return;
    const id = ensureConv();
    generateImageInChat(id, text.trim());
    setText('');
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (slashItems.length) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIdx((i) => (i + 1) % slashItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIdx((i) => (i - 1 + slashItems.length) % slashItems.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applyPrompt(slashIdx);
        return;
      }
    }
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    const mode = behavior.sendKey;
    const send = (mode === 'enter' && !e.shiftKey) || (mode === 'shift-enter' && e.shiftKey) || (mode === 'ctrl-enter' && (e.ctrlKey || e.metaKey));
    if (send) {
      e.preventDefault();
      submit();
    }
  }

  const sendHint = behavior.sendKey === 'enter' ? t('Entrée pour envoyer · Maj+Entrée pour un retour à la ligne') : behavior.sendKey === 'shift-enter' ? t('Maj+Entrée pour envoyer · Entrée pour un retour à la ligne') : `${modKey}+${t('Entrée pour envoyer')}`;

  return (
    <div className="composer-wrap">
      <div
        className={`composer ${drag ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
      >
        {drag && <div className="drop-overlay">{t('Déposez vos fichiers ici (images, PDF, texte…)')}</div>}
        {slashItems.length > 0 && (
          <div className="slash-menu" role="listbox">
            <div className="menu-label">{t('Bibliothèque de prompts')}</div>
            {slashItems.map((p, i) => (
              <button key={p.id} className={`menu-item ${i === slashIdx ? 'focus' : ''}`} onMouseEnter={() => setSlashIdx(i)} onClick={() => applyPrompt(i)}>
                <span>{p.icon}</span>
                <span className="grow ellipsis">{p.name}</span>
                <span className="badge">{p.kind === 'persona' ? t('persona') : t('prompt')}</span>
              </button>
            ))}
          </div>
        )}
        {atts.length > 0 && (
          <div className="composer-attachments">
            {atts.map((a) => (
              <div key={a.id} className="thumb-wrap" title={a.name}>
                {a.kind === 'image' ? (
                  <img src={a.dataUrl} alt={a.name} />
                ) : (
                  <span className="file-chip">
                    <Icon name="file" size={16} />
                    <span className="name">{a.name}</span>
                    <span className="muted small">{a.kind === 'pdf' ? 'PDF' : a.kind}</span>
                  </span>
                )}
                <button className="remove-x" aria-label={t('Retirer')} onClick={() => setAtts((x) => x.filter((y) => y.id !== a.id))}>
                  <Icon name="x" size={11} />
                </button>
              </div>
            ))}
          </div>
        )}
        <textarea
          ref={ta}
          value={text}
          rows={1}
          placeholder={model ? t('Écrivez à {name}… (tapez / pour les prompts)', { name: model.name }) : t('Choisissez un modèle puis écrivez votre message…')}
          onChange={(e) => {
            setText(e.target.value);
            setSlashIdx(0);
          }}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files);
            if (files.length) {
              e.preventDefault();
              addFiles(files);
            }
          }}
          aria-label={t('Message')}
        />
        <div className="composer-bar">
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => e.target.files && addFiles(e.target.files)} accept="image/*,application/pdf,text/*,audio/*,.md,.json,.csv,.py,.js,.ts,.tsx,.jsx,.html,.css,.xml,.yaml,.yml,.sql,.sh,.java,.c,.cpp,.cs,.go,.rs,.rb,.php" />
          <button className="icon-btn" title={t('Joindre des fichiers (images, PDF, texte)')} onClick={() => fileInput.current?.click()} disabled={busy}>
            <Icon name={busy ? 'loader' : 'paperclip'} className={busy ? 'spin' : ''} />
          </button>
          {imageProvider && (
            <button className="icon-btn" title={t('Générer une image avec ce texte ({name})', { name: imageProvider.name })} onClick={submitImage} disabled={!text.trim() || streaming}>
              <Icon name="image" />
            </button>
          )}
          <button className="icon-btn" title={t('Insérer un prompt de la bibliothèque')} onClick={() => setText('/')}>
            <Icon name="book" />
          </button>
          <button className={`icon-btn ${params.toolsEnabled ? 'active' : ''}`} title={t('Outils (function calling)') + (params.toolsEnabled ? ' ✓' : '')} onClick={() => useStore.getState().set({ paramsOpen: true })}>
            <Icon name="wrench" />
          </button>
          {behavior.showTokenCounter && (
            <div className="composer-info">
              <span title={t('Tokens estimés de la requête (instructions + historique + message)')}>
                ≈ {formatTokens(tokens)} {t('tokens')}
                {ctxLimit ? ` / ${formatTokens(ctxLimit)}` : ''}
              </span>
              {behavior.showCost && inputCost !== undefined && (
                <span title={t('Coût estimé : entrée maintenant + sortie au maximum (tokens max)')}>
                  {formatCost(inputCost)} + ≤ {formatCost(maxCost)}
                </span>
              )}
              {ctxLimit && tokens > ctxLimit && <span className="warn">⚠ {t('dépasse le contexte')}</span>}
              {visionWarn && <span className="warn">⚠ {t('ce modèle ne voit pas les images')}</span>}
            </div>
          )}
          {streaming ? (
            <button className="send-btn stop" title={t('Arrêter la génération (Échap)')} onClick={() => conv && stopGeneration(conv.id)}>
              <Icon name="stop" size={16} />
            </button>
          ) : (
            <button className="send-btn" title={t('Envoyer')} onClick={submit} disabled={!text.trim() && !atts.length}>
              <Icon name="send" />
            </button>
          )}
        </div>
      </div>
      <div className="composer-foot">{sendHint}</div>
    </div>
  );
}
