/**
 * Un message du fil : contenu (Markdown), raisonnement, appels d'outils, images, erreurs,
 * et actions (copier, régénérer, éditer et relancer, brancher, supprimer, tokens et coût).
 */
import { memo, useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { formatCost, formatTokens } from '../lib/tokens';
import { copyText, downloadDataUrl } from '../lib/util';
import { speak, speakElevenLabs, speakOpenAI, stopSpeaking, supportsSynthesis } from '../lib/voice';
import type { Message } from '../providers/types';
import { parseRef } from '../providers/types';
import { deleteMessage, editAndResend, forkConversation, regenerate } from '../store/engine';
import { allChatModels, useStore } from '../store/store';
import { messageExportItems } from './exportItems';
import { Icon } from './Icon';
import { Markdown } from './Markdown';
import { ModelLoading } from './ModelLoading';
import { Lightbox, MenuButton, type MenuItem } from './ui';

const ERROR_TITLES: Record<string, string> = {
  auth: 'Clé API invalide',
  notfound: 'Modèle indisponible',
  quota: 'Quota dépassé',
  cors: 'Serveur injoignable',
  network: 'Problème réseau',
  badrequest: 'Requête refusée',
  server: 'Erreur du fournisseur',
  aborted: 'Arrêté',
  unknown: 'Erreur',
};

interface Props {
  convId: string;
  msg: Message;
  isLast: boolean;
  streaming: boolean;
}

export const MessageItem = memo(function MessageItem({ convId, msg, isLast, streaming }: Props) {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(msg.content);
  const [copied, setCopied] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  // Le temps que la réponse de l'API (OpenAI/ElevenLabs) arrive avant le premier son : sans cet
  // état séparé, le bouton restait visuellement inerte pendant ce délai réseau et donnait
  // l'impression d'être bloqué.
  const [voiceLoading, setVoiceLoading] = useState(false);
  const { behavior, appearance, voice } = settings;

  /** Lit le message avec le moteur choisi dans Réglages → Voix (navigateur, OpenAI ou ElevenLabs). */
  const speakNow = () => {
    setSpeaking(true);
    const lang = behavior.language === 'en' ? 'en-US' : 'fr-FR';
    const onEnd = () => {
      setSpeaking(false);
      setVoiceLoading(false);
    };
    const onError = (message: string) => {
      setSpeaking(false);
      setVoiceLoading(false);
      useStore.getState().toast(message, 'error');
    };
    if (voice.provider === 'openai') {
      setVoiceLoading(true);
      const openaiKey = settings.providers.find((p) => p.preset === 'openai' && p.apiKey)?.apiKey || '';
      speakOpenAI(msg.content, openaiKey, voice.openaiVoice, { rate: voice.rate, volume: voice.volume, onStart: () => setVoiceLoading(false), onEnd, onError });
    } else if (voice.provider === 'elevenlabs') {
      setVoiceLoading(true);
      speakElevenLabs(msg.content, voice.elevenlabsApiKey, voice.elevenlabsVoiceId, { rate: voice.rate, volume: voice.volume, onStart: () => setVoiceLoading(false), onEnd, onError });
    } else {
      speak(msg.content, { voiceURI: voice.voiceURI, rate: voice.rate, pitch: voice.pitch, volume: voice.volume, lang, onEnd });
    }
  };
  const toggleSpeak = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      setVoiceLoading(false);
      return;
    }
    speakNow();
  };
  // Coupe la voix si le message change ou que le composant disparaît (ex. on supprime le message en cours de lecture).
  useEffect(() => () => {
    if (speaking) stopSpeaking();
  }, [speaking]);
  // Lecture automatique de la réponse dès qu'elle est terminée, si le réglage est activé (une seule fois par message).
  const autoReadDone = useRef(false);
  useEffect(() => {
    if (msg.role !== 'assistant' || !voice.autoRead || msg.pending || !msg.content || autoReadDone.current) return;
    autoReadDone.current = true;
    speakNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msg.pending]);

  const askDelete = async () => {
    if (!behavior.confirmDelete || (await useStore.getState().confirm(t('Supprimer ce message ?'), true))) deleteMessage(convId, msg.id);
  };
  const doCopy = async () => {
    await copyText(msg.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // Résultat d'outil : affiché de façon compacte
  if (msg.role === 'tool') {
    return (
      <div className="tool-msg">
        <details>
          <summary>
            <Icon name="wrench" size={14} /> {t('Résultat de l\'outil')} <strong>{msg.toolName}</strong>
          </summary>
          <pre className="mono">{msg.content}</pre>
        </details>
      </div>
    );
  }

  const usage = msg.usage;
  const stats = (
    <span className="msg-stats">
      {usage && (
        <span title={t('Tokens entrée / sortie')}>
          {usage.estimated ? '≈ ' : ''}
          {formatTokens(usage.input)} ↑ · {formatTokens(usage.output)} ↓
        </span>
      )}
      {behavior.showCost && msg.cost !== undefined && <span title={t('Coût estimé')}>{formatCost(msg.cost)}</span>}
      {msg.durationMs !== undefined && msg.role === 'assistant' && (
        <span title={t('Durée')}>
          {(msg.durationMs / 1000).toFixed(1)} s{usage && !usage.estimated && usage.output > 0 ? ` · ${Math.round(usage.output / (msg.durationMs / 1000))} tok/s` : ''}
        </span>
      )}
    </span>
  );

  if (msg.role === 'user') {
    const imgs = (msg.attachments || []).filter((a) => a.kind === 'image');
    const files = (msg.attachments || []).filter((a) => a.kind !== 'image');
    return (
      <div className={`msg user ${isLast ? 'last' : ''}`}>
        <div className="msg-body">
          {(imgs.length > 0 || files.length > 0) && (
            <div className="attach-row">
              {imgs.map((a) => (
                <img key={a.id} src={a.dataUrl} alt={a.name} className="attach-thumb" onClick={() => setZoom(a.dataUrl!)} />
              ))}
              {files.map((a) => (
                <span key={a.id} className="file-chip" title={a.text ? `${a.text.length} ${t('caractères extraits')}` : a.mime}>
                  <Icon name="file" size={16} />
                  <span className="name">{a.name}</span>
                </span>
              ))}
            </div>
          )}
          {editing ? (
            <div className="edit-box">
              <textarea className="textarea" value={draft} autoFocus rows={Math.min(12, draft.split('\n').length + 1)} onChange={(e) => setDraft(e.target.value)} />
              <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
                <button className="btn small" onClick={() => setEditing(false)}>
                  {t('Annuler')}
                </button>
                <button
                  className="btn small primary"
                  disabled={streaming}
                  onClick={() => {
                    setEditing(false);
                    editAndResend(convId, msg.id, draft);
                  }}
                >
                  {t('Envoyer')}
                </button>
              </div>
            </div>
          ) : (
            msg.content && <div className="bubble">{msg.content}</div>
          )}
          {!editing && (
            <div className="msg-meta">
              <div className="msg-actions">
                <button className="icon-btn sm" title={t('Copier')} onClick={doCopy}>
                  <Icon name={copied ? 'check' : 'copy'} size={15} />
                </button>
                <button
                  className="icon-btn sm"
                  title={t('Éditer et relancer')}
                  disabled={streaming}
                  onClick={() => {
                    setDraft(msg.content);
                    setEditing(true);
                  }}
                >
                  <Icon name="edit" size={15} />
                </button>
                <button className="icon-btn sm" title={t('Brancher la conversation ici')} onClick={() => forkConversation(convId, msg.id)}>
                  <Icon name="fork" size={15} />
                </button>
                <MenuButton className="icon-btn sm" items={() => messageExportItems(useStore.getState().conversations[convId] || null, msg)} title={t('Exporter en…')}>
                  <Icon name="download" size={15} />
                </MenuButton>
                <button className="icon-btn sm" title={t('Supprimer')} disabled={streaming} onClick={askDelete}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
        {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
      </div>
    );
  }

  // Message de l'assistant
  const { providerId, modelId } = parseRef(msg.model || '');
  const providerName = settings.providers.find((p) => p.id === providerId)?.name;
  const live = msg.pending;
  const regenItems = (): MenuItem[] => {
    const models = allChatModels(settings).slice(0, 40);
    return [{ header: t('Régénérer avec…') }, ...models.map((m) => ({ label: `${m.name}`, hint: settings.providers.find((p) => p.id === m.providerId)?.name, onClick: () => regenerate(convId, msg.id, `${m.providerId}::${m.id}`) }))];
  };

  return (
    <div className={`msg assistant ${isLast ? 'last' : ''}`}>
      {appearance.showAvatars && (
        <div className="avatar" aria-hidden="true">
          <Icon name="sparkle" size={15} />
        </div>
      )}
      <div className="msg-body">
        {msg.model && (
          <div className="msg-model">
            <span className="ellipsis">{modelId}</span>
            {providerName && <span className="badge">{providerName}</span>}
            {msg.skillName && (
              <span className="badge accent" title={t('Skill actif pour cette réponse')}>
                <Icon name="skill" size={11} /> {msg.skillName}
              </span>
            )}
          </div>
        )}
        {msg.reasoning && (
          <details className="reasoning" open={behavior.expandReasoning || (live && !msg.content)}>
            <summary>
              <Icon name="brain" size={14} /> {live && !msg.content ? t('Réflexion en cours…') : t('Raisonnement')}
            </summary>
            <div className="content">{msg.reasoning}</div>
          </details>
        )}
        {msg.content ? (
          <div className={`msg-content ${live ? 'cursor-blink-wrap' : ''}`}>
            <Markdown text={msg.content} />
          </div>
        ) : (
          live &&
          !msg.reasoning &&
          (msg.loadingModel ? (
            <ModelLoading since={msg.createdAt} />
          ) : (
            <div className="typing" aria-label={t('Génération…')}>
              <span />
              <span />
              <span />
            </div>
          ))
        )}
        {msg.toolCalls?.map((tc) => (
          <span key={tc.id} className="tool-call" title={tc.arguments}>
            <Icon name="wrench" size={14} /> {t('Appel d\'outil')} <strong>{tc.name}</strong> <span className="mono ellipsis small">{tc.arguments}</span>
          </span>
        ))}
        {msg.images && msg.images.length > 0 && (
          <div className="gen-images">
            {msg.images.map((src, i) =>
              src.startsWith('dacs-img:') ? (
                // Fichier d'image introuvable dans le stockage (effacé par le navigateur ou autre adresse)
                <div key={i} className="hint" style={{ padding: 12, border: '1px dashed var(--border)', borderRadius: 'var(--radius)' }}>
                  {t('Image introuvable dans le stockage de ce navigateur.')}
                </div>
              ) : (
              <div key={i} style={{ position: 'relative' }}>
                <img src={src} alt={`image ${i + 1}`} onClick={() => setZoom(src)} />
                <button className="icon-btn sm" style={{ position: 'absolute', top: 6, right: 6, background: 'var(--surface)' }} title={t('Télécharger')} onClick={() => downloadDataUrl(`image-${i + 1}.png`, src)}>
                  <Icon name="download" size={14} />
                </button>
              </div>
              ),
            )}
          </div>
        )}
        {msg.error && msg.errorKind !== 'aborted' && (
          <div className="error-box" role="alert">
            <Icon name="alert" size={18} />
            <div className="grow">
              <div className="error-title">{t(ERROR_TITLES[msg.errorKind || 'unknown'])}</div>
              <div>{msg.error}</div>
              <div className="row wrap" style={{ marginTop: 8 }}>
                <button className="btn small" onClick={() => regenerate(convId, msg.id)}>
                  <Icon name="refresh" size={14} /> {t('Réessayer')}
                </button>
                {(msg.errorKind === 'auth' || msg.errorKind === 'cors' || msg.errorKind === 'notfound') && (
                  <button className="btn small" onClick={() => useStore.getState().setView('settings', 'providers')}>
                    <Icon name="settings" size={14} /> {t('Ouvrir les fournisseurs')}
                  </button>
                )}
                <MenuButton className="btn small" items={regenItems} title={t('Changer de modèle')}>
                  <Icon name="cpu" size={14} /> {t('Autre modèle')}
                </MenuButton>
              </div>
            </div>
          </div>
        )}
        {msg.error && msg.errorKind === 'aborted' && <div className="muted small">⏹ {t('Génération arrêtée.')}</div>}
        {!live && (
          <div className="msg-meta">
            <div className="msg-actions">
              <button className="icon-btn sm" title={t('Copier')} onClick={doCopy} disabled={!msg.content}>
                <Icon name={copied ? 'check' : 'copy'} size={15} />
              </button>
              {supportsSynthesis() && (
                <button
                  className={`icon-btn sm ${speaking ? 'active' : ''}`}
                  title={voiceLoading ? t('Génération de la voix…') : speaking ? t('Arrêter la lecture') : t('Lire à voix haute')}
                  onClick={toggleSpeak}
                  disabled={!msg.content}
                >
                  <Icon name={voiceLoading ? 'loader' : speaking ? 'stop' : 'volume'} size={15} className={voiceLoading ? 'spin' : undefined} />
                </button>
              )}
              <button className="icon-btn sm" title={t('Régénérer')} disabled={streaming} onClick={() => regenerate(convId, msg.id)}>
                <Icon name="refresh" size={15} />
              </button>
              <MenuButton className="icon-btn sm" items={regenItems} title={t('Régénérer avec un autre modèle')}>
                <Icon name="chevronDown" size={15} />
              </MenuButton>
              <button className="icon-btn sm" title={t('Brancher la conversation ici')} onClick={() => forkConversation(convId, msg.id)}>
                <Icon name="fork" size={15} />
              </button>
              <MenuButton className="icon-btn sm" items={() => messageExportItems(useStore.getState().conversations[convId] || null, msg)} title={t('Exporter en…')}>
                <Icon name="download" size={15} />
              </MenuButton>
              <button className="icon-btn sm" title={t('Supprimer')} disabled={streaming} onClick={askDelete}>
                <Icon name="trash" size={15} />
              </button>
            </div>
            {stats}
          </div>
        )}
      </div>
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
});
