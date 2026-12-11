/**
 * Zone de saisie : texte auto-extensible, pièces jointes (bouton, coller, glisser-déposer),
 * compteur de tokens en direct + estimation du coût avant envoi, prompts rapides ("/"),
 * génération d'image depuis le chat, arrêt de la génération.
 */
import { HelpTip } from './HelpTip';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n';
import { readAttachment } from '../lib/files';
import { costOf, formatCost, formatTokens } from '../lib/tokens';
import { modKey } from '../lib/util';
import { startRecognition, supportsRecognition, type RecognitionHandle } from '../lib/voice';
import type { Attachment, Conversation, GenParams, ModelInfo } from '../providers/types';
import { estimateContext, generateImageInChat, sendMessage, stopGeneration } from '../store/engine';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { activateSkill } from './SkillPicker';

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
  /** Position du curseur dans le texte (pour savoir si on tape un « / » de menu). */
  const [caret, setCaret] = useState(0);
  /** « / » dont le menu a été fermé avec Échap (position + texte avant) : il ne se rouvre pas pour ce « / ». */
  const [slashDismissed, setSlashDismissed] = useState<string | null>(null);
  const pendingCaret = useRef<number | null>(null);
  const skills = useStore((s) => s.settings.skills);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Dictée vocale : écoute en cours, texte de départ (avant dictée) pour recomposer l'aperçu en direct. */
  const [listening, setListening] = useState(false);
  const recRef = useRef<RecognitionHandle | null>(null);
  const dictationBase = useRef('');

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    if (!supportsRecognition()) {
      useStore.getState().toast(t('Reconnaissance vocale non disponible dans ce navigateur.'), 'error');
      return;
    }
    const base = text ? text.replace(/\s+$/, '') + ' ' : '';
    dictationBase.current = base;
    const lang = behavior.language === 'en' ? 'en-US' : 'fr-FR';
    const handle = startRecognition(
      lang,
      (chunk, isFinal) => {
        if (isFinal) {
          dictationBase.current = (dictationBase.current + chunk).replace(/\s+$/, '') + ' ';
          setText(dictationBase.current);
        } else {
          setText(dictationBase.current + chunk);
        }
      },
      () => {
        setListening(false);
        recRef.current = null;
        setText((x) => x.trim());
        ta.current?.focus();
      },
    );
    if (!handle) {
      useStore.getState().toast(t('Impossible de démarrer le micro (autorisation refusée ?).'), 'error');
      return;
    }
    recRef.current = handle;
    setListening(true);
  }

  // Coupe le micro si on quitte le composant ou change de conversation en pleine dictée.
  useEffect(() => () => recRef.current?.stop(), []);

  // Menu « / » : oublie la fermeture par Échap dès que le « / » n'est plus là
  const slashStart = /(^|\s)\/([^\s/]*)$/.exec(text.slice(0, caret)) ? text.slice(0, caret).lastIndexOf('/') : -1;
  useEffect(() => {
    if (slashStart < 0 && slashDismissed !== null) setSlashDismissed(null);
  }, [slashStart, slashDismissed]);
  // Replace le curseur après le retrait de « /recherche » (choix d'un skill)
  useEffect(() => {
    if (pendingCaret.current === null || !ta.current) return;
    const p = pendingCaret.current;
    pendingCaret.current = null;
    ta.current.setSelectionRange(p, p);
    setCaret(p);
  }, [text]);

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
      setText((x) => {
        const v = x + (e as CustomEvent).detail;
        setCaret(v.length);
        return v;
      });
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

  /*
   * Menu « / » : s'ouvre quand le mot sous le curseur commence par « / » au début du message ou
   * après un espace (jamais au milieu d'un mot, d'une adresse « http:// » ou d'un chemin « A/B »).
   * Il liste les skills (filtrés en direct), puis, en début de message, la bibliothèque de prompts.
   */
  const slash = useMemo(() => {
    const before = text.slice(0, caret);
    const m = /(^|\s)\/([^\s/]*)$/.exec(before);
    return m ? { start: before.length - m[2].length - 1, query: m[2] } : null;
  }, [text, caret]);
  // Clé du « / » courant : sa position et le texte qui le précède (un autre « / » rouvre le menu)
  const slashKey = slash ? `${slash.start}|${text.slice(0, slash.start)}` : null;
  const menuOpen = !!slash && slashDismissed !== slashKey;
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const skillItems = useMemo(() => {
    if (!menuOpen || !slash) return [];
    const q = norm(slash.query);
    return [...skills].filter((x) => !q || norm(x.name).includes(q) || norm(x.description).includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  }, [menuOpen, slash, skills]);
  // Prompts (comportement existant) : seulement pour un « / » en tout début de message
  const slashItems = menuOpen && slash?.start === 0 && !text.startsWith('/erreur') ? prompts.filter((p) => (!p.target || p.target === 'chat') && p.name.toLowerCase().includes(slash.query.toLowerCase()) || p.id.includes(slash.query.toLowerCase())) : [];
  const menuCount = skillItems.length + slashItems.length;

  /** Choisit un skill du menu « / » : retire « /recherche » du message et active le skill. */
  function applySkill(i: number) {
    const sk = skillItems[i];
    if (!sk || !slash) return;
    const next = text.slice(0, slash.start) + text.slice(caret).replace(/^ /, '');
    setText(next);
    pendingCaret.current = slash.start;
    activateSkill(sk.id, ensureConv(), t);
    ta.current?.focus();
  }

  function applyMenu(i: number) {
    if (i < skillItems.length) applySkill(i);
    else applyPrompt(i - skillItems.length);
  }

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
      setCaret(0);
    } else {
      setText(p.content);
      setCaret(p.content.length);
    }
    ta.current?.focus();
  }

  function submit() {
    if (streaming) return;
    if (!text.trim() && !atts.length) return;
    const id = ensureConv();
    const content = text.trim();
    setText('');
    setCaret(0);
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
    if (menuOpen && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setSlashDismissed(slashKey);
      return;
    }
    if (menuOpen && menuCount) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIdx((i) => (i + 1) % menuCount);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIdx((i) => (i - 1 + menuCount) % menuCount);
        return;
      }
      if ((e.key === 'Enter' && !e.nativeEvent.isComposing) || e.key === 'Tab') {
        e.preventDefault();
        applyMenu(Math.min(slashIdx, menuCount - 1));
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
        {menuOpen && (
          <div className="slash-menu" role="listbox" aria-label={t('Skills et prompts')} data-slash-menu>
            <div className="menu-label">{t('Skills')}</div>
            {skillItems.length ? (
              skillItems.map((sk, i) => (
                <button
                  key={sk.id}
                  type="button"
                  role="option"
                  aria-selected={i === slashIdx}
                  className={`menu-item slash-skill ${i === slashIdx ? 'focus' : ''}`}
                  data-slash-skill={sk.name}
                  onMouseEnter={() => setSlashIdx(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applySkill(i)}
                >
                  <Icon name="skill" size={16} />
                  <span className="grow slash-skill-text">
                    <span className="slash-skill-name">{sk.name}</span>
                    {sk.description && <span className="slash-skill-desc">{sk.description}</span>}
                  </span>
                  {sk.domain && <span className="badge hide-mobile">{sk.domain}</span>}
                </button>
              ))
            ) : (
              <div className="slash-empty" data-slash-empty>
                {t('Aucun skill trouvé')}
              </div>
            )}
            {slashItems.length > 0 && <div className="menu-label">{t('Bibliothèque de prompts')}</div>}
            {slashItems.map((p, j) => {
              const i = skillItems.length + j;
              return (
                <button key={p.id} type="button" role="option" aria-selected={i === slashIdx} className={`menu-item ${i === slashIdx ? 'focus' : ''}`} onMouseEnter={() => setSlashIdx(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => applyPrompt(j)}>
                  <span>{p.icon}</span>
                  <span className="grow ellipsis">{p.name}</span>
                  <span className="badge">{p.kind === 'persona' ? t('persona') : t('prompt')}</span>
                </button>
              );
            })}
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
          placeholder={model ? t('Écrivez à {name}… (tapez / pour les skills et les prompts)', { name: model.name }) : t('Choisissez un modèle puis écrivez votre message…')}
          onChange={(e) => {
            setText(e.target.value);
            setCaret(e.target.selectionStart ?? e.target.value.length);
            setSlashIdx(0);
          }}
          onSelect={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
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
          <button className={`icon-btn ${listening ? 'active listening' : ''}`} title={listening ? t('Arrêter la dictée') : t('Dicter un message')} onClick={toggleMic}>
            <Icon name="mic" />
          </button>
          {imageProvider && (
            <button className="icon-btn" title={t('Générer une image avec ce texte ({name})', { name: imageProvider.name })} onClick={submitImage} disabled={!text.trim() || streaming}>
              <Icon name="image" />
            </button>
          )}
          <button
            className="icon-btn"
            title={t('Choisir un skill ou insérer un prompt de la bibliothèque')}
            onClick={() => {
              setText('/');
              setCaret(1);
              setSlashDismissed(null);
              ta.current?.focus();
            }}
          >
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
      <div className="composer-foot">
        {sendHint}
        <HelpTip fr="Tapez « / » dans la saisie pour ouvrir le menu des skills et des prompts enregistrés ; choisissez avec les flèches puis Entrée." article="skills" />
      </div>
    </div>
  );
}
