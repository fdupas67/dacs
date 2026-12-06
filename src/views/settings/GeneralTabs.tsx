/**
 * Réglages > Apparence, Comportement, Données, Avancé (debug, journaux, raccourcis).
 */
import { useEffect, useRef, useState } from 'react';
import type { GalleryImage } from '../../providers/types';
import { StorageMeter } from '../../components/gallery/StorageMeter';
import { fullDataUrl } from '../../lib/thumbs';
import { useGalleryUi } from '../../lib/galleryUi';
import { Icon } from '../../components/Icon';
import { ThemePicker } from '../../components/ThemePicker';
import { themeById } from '../../lib/themes';
import { Segmented, SettingRow, Slider, Switch } from '../../components/ui';
import { useT } from '../../i18n';
import { idb, storageEstimate } from '../../lib/db';
import { applyConfigImport, exportConfig, parseConfigFile } from '../../lib/configIO';
import { exportAll } from '../../lib/exporter';
import { exportBackupZip, parseBackupFile } from '../../lib/backup';
import { restoreGallery, videoBlob } from '../../lib/galleryOps';
import { clearImageStore, storedImageCount } from '../../lib/imageStore';
import { exportConversationAs, conversationHasTable, type ExportFormat } from '../../lib/docExport';
import { useLogs } from '../../lib/logs';
import { SHORTCUTS } from '../../lib/shortcuts';
import { download, formatBytes, uid } from '../../lib/util';
import { CHAT_WIDTH_MAX, CHAT_WIDTH_MIN, clampChatWidth, DEFAULT_ADVANCED, DEFAULT_APPEARANCE, DEFAULT_BEHAVIOR, DEFAULT_VOICE, defaultSettings } from '../../store/defaults';
import { markAllDirty, mergeWithDefaults, scheduleImageCleanup, useStore } from '../../store/store';
import { fetchElevenLabsVoices, getVoicesAsync, OPENAI_VOICES, speak, speakElevenLabs, speakOpenAI, supportsRecognition, supportsSynthesis, type ElevenLabsVoice } from '../../lib/voice';
import { checkPin, disablePin, getPinLock, setAutoLockMinutes, setPin } from '../../lib/pinLock';

const ACCENTS = ['#c96442', '#d97757', '#2f6db5', '#2e7d4f', '#8e6bbf', '#c2410c', '#0f766e', '#be185d', '#525252'];
const CODE_FONTS = [
  { v: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace", l: 'JetBrains Mono / Cascadia' },
  { v: "'Fira Code', monospace", l: 'Fira Code' },
  { v: "'Source Code Pro', monospace", l: 'Source Code Pro' },
  { v: 'Consolas, monospace', l: 'Consolas' },
  { v: "Menlo, Monaco, 'Courier New', monospace", l: 'Menlo / Monaco' },
  { v: "ui-monospace, 'SF Mono', monospace", l: 'SF Mono (système)' },
  { v: "'Courier New', monospace", l: 'Courier New' },
];
const UI_FONTS = [
  { v: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", l: 'Système' },
  { v: "'Inter', system-ui, sans-serif", l: 'Inter' },
  { v: "Georgia, 'Times New Roman', serif", l: 'Serif (Georgia)' },
  { v: 'monospace', l: 'Monospace (terminal, comme la page Ollama)' },
  { v: "'Segoe UI', sans-serif", l: 'Segoe UI' },
  { v: 'Helvetica, Arial, sans-serif', l: 'Helvetica / Arial' },
];

export function AppearanceTab() {
  const t = useT();
  const s = useStore();
  const a = s.settings.appearance;
  const set = <K extends keyof typeof a>(k: K, v: (typeof a)[K]) => s.updateSettings((st) => void (st.appearance[k] = v));
  return (
    <div className="settings-inner">
      <h2>{t('Apparence')}</h2>
      <p className="lead">{t('Personnalisez l\'affichage pour un usage prolongé confortable.')}</p>
      <div className="section-title">{t('Thème décoratif')}</div>
      <div className="card">
        <p className="hint" style={{ marginTop: 0 }}>
          {t('Chaque thème a une variante claire (à gauche dans l’aperçu) et sombre (à droite), choisie par le mode ci-dessous. « Classique » est le thème habituel.')}
        </p>
        <ThemePicker />
        <SettingRow label={t('Décorations')} desc={t('Motifs de fond, ornements des coins, bordure d’en-tête et petite animation du thème. Désactivez-les pour un affichage plus sobre ou plus léger.')}>
          <Switch checked={a.decorations !== false} onChange={(v) => set('decorations', v)} />
        </SettingRow>
        {/* Particules de premier plan (feuilles, pollen…) : seulement pour les thèmes qui en ont */}
        {themeById(a.decorTheme).grand?.particles?.length ? (
          <div data-field="decor-particles-rows">
            <SettingRow label={t('Densité des décorations')} desc={t('Nombre de feuilles, pollen et autres éléments animés au premier plan.')}>
              <div className="row" style={{ gap: 8 }}>
                <input
                  type="range"
                  min={10}
                  max={150}
                  step={10}
                  value={Math.round((a.decorDensity ?? 0.6) * 100)}
                  onChange={(e) => set('decorDensity', Number(e.target.value) / 100)}
                  aria-label={t('Densité des décorations')}
                  data-field="decor-density"
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span className="small muted" style={{ minWidth: 42, textAlign: 'right' }}>{Math.round((a.decorDensity ?? 0.6) * 100)} %</span>
              </div>
            </SettingRow>
            <SettingRow label={t('Taille des décorations')} desc={t('Dimension de ces éléments animés.')}>
              <div className="row" style={{ gap: 8 }}>
                <input
                  type="range"
                  min={50}
                  max={200}
                  step={10}
                  value={Math.round((a.decorScale ?? 1) * 100)}
                  onChange={(e) => set('decorScale', Number(e.target.value) / 100)}
                  aria-label={t('Taille des décorations')}
                  data-field="decor-scale"
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span className="small muted" style={{ minWidth: 42, textAlign: 'right' }}>{Math.round((a.decorScale ?? 1) * 100)} %</span>
              </div>
            </SettingRow>
          </div>
        ) : null}
        {/* Musique d'ambiance du thème : grisée si le thème actif n'en a pas */}
        {(() => {
          const hasMusic = !!themeById(a.decorTheme).ambient;
          const vol = Math.round((a.themeMusicVolume ?? 0.2) * 100);
          const note = hasMusic ? '' : ' ' + t('Ce thème n’a pas encore de musique.');
          return (
            <div className={hasMusic ? '' : 'setting-disabled'} data-field="theme-music-rows" aria-disabled={!hasMusic || undefined}>
              <SettingRow label={t('Musique d’ambiance')} desc={t('Joue une musique de fond propre au thème, en boucle et à faible volume. À activer ou couper d’un clic.') + note}>
                <Switch checked={!!a.themeMusic && hasMusic} disabled={!hasMusic} onChange={(v) => set('themeMusic', v)} />
              </SettingRow>
              <SettingRow label={t('Volume de la musique')} desc={hasMusic ? undefined : t('Ce thème n’a pas encore de musique.')}>
                <div className="row" style={{ gap: 8 }}>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={vol}
                    disabled={!hasMusic || !a.themeMusic}
                    onChange={(e) => set('themeMusicVolume', Number(e.target.value) / 100)}
                    aria-label={t('Volume de la musique')}
                    data-field="theme-music-volume"
                    style={{ accentColor: 'var(--accent)' }}
                  />
                  <span className="small muted" style={{ minWidth: 38, textAlign: 'right' }}>{vol} %</span>
                </div>
              </SettingRow>
            </div>
          );
        })()}
      </div>
      <div className="card">
        <SettingRow label={t('Mode')} desc={t('« Système » suit le réglage clair/sombre de votre appareil. « Auto » bascule selon l\'heure (jour de 7h à 20h, nuit en dehors).')}>
          <Segmented value={a.theme} onChange={(v) => set('theme', v)} options={[{ value: 'light', label: t('Clair') }, { value: 'dark', label: t('Sombre') }, { value: 'auto', label: t('Auto') }, { value: 'system', label: t('Système') }]} />
        </SettingRow>
        <SettingRow label={t('Couleur d\'accent')} desc={a.decorTheme && a.decorTheme !== 'classic' ? t('Thème Classique uniquement : les thèmes décoratifs ont leurs propres couleurs.') : undefined}>
          <div className="row wrap" style={{ gap: 6 }}>
            {ACCENTS.map((c) => (
              <button key={c} aria-label={c} onClick={() => set('accent', c)} style={{ width: 24, height: 24, borderRadius: '50%', background: c, border: a.accent === c ? '3px solid var(--text)' : '2px solid var(--border)', cursor: 'pointer' }} />
            ))}
            <input type="color" value={a.accent} onChange={(e) => set('accent', e.target.value)} style={{ width: 30, height: 26, border: 'none', background: 'none', cursor: 'pointer' }} aria-label={t('Couleur personnalisée')} />
          </div>
        </SettingRow>
        <SettingRow label={t('Taille de police')} desc={`${a.fontSize} px`}>
          <div style={{ width: 240 }}>
            <Slider value={a.fontSize} min={12} max={22} step={1} onChange={(v) => set('fontSize', v)} />
          </div>
        </SettingRow>
        <SettingRow
          label={t('Largeur du fil de discussion')}
          desc={`${a.chatWidth} px · ${t('de {min} à {max} px ; le fil ne dépasse jamais la largeur de la fenêtre.', { min: CHAT_WIDTH_MIN, max: CHAT_WIDTH_MAX })}`}
        >
          <div style={{ width: 280, maxWidth: '100%' }}>
            <Slider value={a.chatWidth} min={CHAT_WIDTH_MIN} max={CHAT_WIDTH_MAX} step={20} clampInput onChange={(v) => set('chatWidth', clampChatWidth(v))} />
          </div>
        </SettingRow>
        <SettingRow label={t('Police de l\'interface')} desc={a.decorTheme && a.decorTheme !== 'classic' ? t('Thème Classique uniquement : les thèmes décoratifs ont leurs propres polices.') : undefined}>
          <select className="select" style={{ width: 220 }} value={a.uiFont} onChange={(e) => set('uiFont', e.target.value)}>
            {UI_FONTS.map((f) => (
              <option key={f.v} value={f.v}>
                {f.l}
              </option>
            ))}
          </select>
        </SettingRow>
        <SettingRow label={t('Police monospace du code')} desc={<span style={{ fontFamily: a.codeFont }}>const exemple = () =&gt; 42;</span>}>
          <select className="select" style={{ width: 220 }} value={a.codeFont} onChange={(e) => set('codeFont', e.target.value)}>
            {CODE_FONTS.map((f) => (
              <option key={f.v} value={f.v}>
                {f.l}
              </option>
            ))}
          </select>
        </SettingRow>
        <SettingRow label={t('Retour à la ligne dans les blocs de code')}>
          <Switch checked={a.codeWrap} onChange={(v) => set('codeWrap', v)} />
        </SettingRow>
        <SettingRow label={t('Densité')}>
          <Segmented value={a.density} onChange={(v) => set('density', v)} options={[{ value: 'comfortable', label: t('Confortable') }, { value: 'compact', label: t('Compacte') }]} />
        </SettingRow>
        <SettingRow label={t('Afficher l\'avatar de l\'assistant')}>
          <Switch checked={a.showAvatars} onChange={(v) => set('showAvatars', v)} />
        </SettingRow>
      </div>
      <button className="btn" onClick={() => s.updateSettings((st) => void (st.appearance = { ...DEFAULT_APPEARANCE }))}>
        <Icon name="reset" size={14} /> {t('Réinitialiser l\'apparence')}
      </button>
    </div>
  );
}

export function BehaviorTab() {
  const t = useT();
  const s = useStore();
  const b = s.settings.behavior;
  const set = <K extends keyof typeof b>(k: K, v: (typeof b)[K]) => s.updateSettings((st) => void (st.behavior[k] = v));
  return (
    <div className="settings-inner">
      <h2>{t('Comportement')}</h2>
      <p className="lead">{t('Langue, envoi des messages, confirmations et affichage des compteurs.')}</p>
      <div className="card">
        <SettingRow label={t('Langue de l\'interface')}>
          <Segmented value={b.language} onChange={(v) => set('language', v)} options={[{ value: 'fr', label: 'Français' }, { value: 'en', label: 'English' }]} />
        </SettingRow>
        <SettingRow label={t('Touche d\'envoi')} desc={t('L\'autre combinaison insère un retour à la ligne.')}>
          <Segmented value={b.sendKey} onChange={(v) => set('sendKey', v)} options={[{ value: 'enter', label: t('Entrée') }, { value: 'shift-enter', label: t('Maj+Entrée') }, { value: 'ctrl-enter', label: t('Ctrl+Entrée') }]} />
        </SettingRow>
        <SettingRow label={t('Confirmer avant suppression')}>
          <Switch checked={b.confirmDelete} onChange={(v) => set('confirmDelete', v)} />
        </SettingRow>
        <SettingRow label={t('Titre automatique des conversations')} desc={t('« IA » demande un titre court au modèle (consomme quelques tokens).')}>
          <Segmented value={b.autoTitle} onChange={(v) => set('autoTitle', v)} options={[{ value: 'first', label: t('1er message') }, { value: 'ai', label: t('IA') }, { value: 'off', label: t('Désactivé') }]} />
        </SettingRow>
        <SettingRow label={t('Compteur de tokens en direct')}>
          <Switch checked={b.showTokenCounter} onChange={(v) => set('showTokenCounter', v)} />
        </SettingRow>
        <SettingRow label={t('Afficher les coûts estimés')}>
          <Switch checked={b.showCost} onChange={(v) => set('showCost', v)} />
        </SettingRow>
        <SettingRow label={t('Défilement automatique pendant la génération')}>
          <Switch checked={b.autoScroll} onChange={(v) => set('autoScroll', v)} />
        </SettingRow>
        <SettingRow label={t('Déplier le raisonnement par défaut')}>
          <Switch checked={b.expandReasoning} onChange={(v) => set('expandReasoning', v)} />
        </SettingRow>
        <SettingRow label={t('Ouvrir une nouvelle conversation au démarrage')}>
          <Switch checked={b.newChatOnStart} onChange={(v) => set('newChatOnStart', v)} />
        </SettingRow>
      </div>
      <button className="btn" onClick={() => s.updateSettings((st) => void (st.behavior = { ...DEFAULT_BEHAVIOR, language: st.behavior.language }))}>
        <Icon name="reset" size={14} /> {t('Réinitialiser le comportement')}
      </button>
    </div>
  );
}

export function VoiceTab() {
  const t = useT();
  const s = useStore();
  const v = s.settings.voice;
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => s.updateSettings((st) => void (st.voice[k] = val));
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    getVoicesAsync().then(setVoices);
  }, []);
  const lang = s.settings.behavior.language === 'en' ? 'en-US' : 'fr-FR';
  // Priorité aux voix correspondant à la langue de l'interface, sans masquer les autres si aucune ne correspond.
  const matching = voices.filter((vo) => vo.lang?.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
  const voiceList = matching.length ? matching : voices;
  const recOk = supportsRecognition();
  const synOk = supportsSynthesis();

  // Clé OpenAI réutilisée depuis le fournisseur de chat déjà configuré (Réglages → Fournisseurs).
  const openaiProvider = s.settings.providers.find((p) => p.preset === 'openai' && p.apiKey);

  // Voix ElevenLabs : chargées à la demande (clé API + bouton), car ça appelle leur API.
  const [showElevenKey, setShowElevenKey] = useState(false);
  const [elevenVoices, setElevenVoices] = useState<ElevenLabsVoice[]>([]);
  const [elevenLoading, setElevenLoading] = useState(false);
  const [elevenError, setElevenError] = useState('');
  const loadElevenVoices = async () => {
    if (!v.elevenlabsApiKey) {
      setElevenError(t('Renseignez d’abord votre clé API ElevenLabs.'));
      return;
    }
    setElevenLoading(true);
    setElevenError('');
    try {
      const list = await fetchElevenLabsVoices(v.elevenlabsApiKey);
      setElevenVoices(list);
      if (!list.length) setElevenError(t('Aucune voix trouvée sur ce compte.'));
    } catch (e: any) {
      setElevenError(t('Impossible de charger les voix : {error}', { error: e?.message || String(e) }));
    } finally {
      setElevenLoading(false);
    }
  };

  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState('');
  const testSample = t('Ceci est un exemple de la voix de synthèse utilisée par DACS.');
  const testVoice = () => {
    setTesting(true);
    setTestError('');
    const onEnd = () => setTesting(false);
    const onError = (message: string) => {
      setTesting(false);
      setTestError(message);
    };
    if (v.provider === 'openai') {
      speakOpenAI(testSample, openaiProvider?.apiKey || '', v.openaiVoice, { rate: v.rate, volume: v.volume, onEnd, onError });
    } else if (v.provider === 'elevenlabs') {
      speakElevenLabs(testSample, v.elevenlabsApiKey, v.elevenlabsVoiceId, { rate: v.rate, volume: v.volume, onEnd, onError });
    } else {
      speak(testSample, { voiceURI: v.voiceURI, rate: v.rate, pitch: v.pitch, volume: v.volume, lang, onEnd });
    }
  };

  const providerReady = v.provider === 'browser' ? synOk : v.provider === 'openai' ? !!openaiProvider : !!(v.elevenlabsApiKey && v.elevenlabsVoiceId);

  return (
    <div className="settings-inner">
      <h2>{t('Voix')}</h2>
      <p className="lead">{t('Dictez vos messages au micro et faites lire les réponses de l’IA à voix haute.')}</p>
      <div className="section-title">{t('Dictée vocale')}</div>
      <div className="card">
        <SettingRow
          label={t('Dicter un message')}
          desc={recOk ? t('Cliquez sur l’icône micro dans la zone de saisie pour dicter votre message (langue suivant la langue de l’interface).') : t('Reconnaissance vocale non disponible dans ce navigateur. Essayez Chrome, Edge ou Safari sur iOS/macOS.')}
        >
          <Icon name="mic" />
        </SettingRow>
      </div>
      <div className="section-title">{t('Synthèse vocale')}</div>
      <div className="card">
        <SettingRow label={t('Lecture automatique des réponses')} desc={t('Lit à voix haute chaque nouvelle réponse de l’IA dès qu’elle est terminée.')}>
          <Switch checked={v.autoRead} disabled={!providerReady} onChange={(val) => set('autoRead', val)} />
        </SettingRow>
        <SettingRow label={t('Moteur de voix')} desc={t('Le navigateur est gratuit et instantané mais sonne robotique. OpenAI et ElevenLabs utilisent une voix neuronale (IA), bien plus naturelle, via un appel à leur API.')}>
          <Segmented
            value={v.provider}
            onChange={(val) => set('provider', val)}
            options={[
              { value: 'browser', label: t('Navigateur') },
              { value: 'openai', label: 'OpenAI' },
              { value: 'elevenlabs', label: 'ElevenLabs' },
            ]}
          />
        </SettingRow>

        {v.provider === 'browser' && (
          <SettingRow label={t('Voix de synthèse')} desc={!synOk ? t('Synthèse vocale non disponible dans ce navigateur.') : undefined}>
            <select className="select" style={{ width: 260 }} value={v.voiceURI} disabled={!synOk} onChange={(e) => set('voiceURI', e.target.value)}>
              <option value="">{t('Voix par défaut du navigateur')}</option>
              {voiceList.map((vo) => (
                <option key={vo.voiceURI} value={vo.voiceURI}>
                  {vo.name} ({vo.lang})
                </option>
              ))}
            </select>
          </SettingRow>
        )}

        {v.provider === 'openai' && (
          <>
            <SettingRow
              label={t('Clé API OpenAI')}
              desc={openaiProvider ? t('Réutilise la clé du fournisseur OpenAI déjà configuré dans Réglages → Fournisseurs.') : t('Aucune clé OpenAI active trouvée : configurez et activez le fournisseur OpenAI dans Réglages → Fournisseurs.')}
            >
              {openaiProvider ? (
                <span className="badge green">{t('Configurée')}</span>
              ) : (
                <button className="btn small" onClick={() => s.setView('settings', 'providers')}>
                  <Icon name="settings" size={14} /> {t('Ouvrir les fournisseurs')}
                </button>
              )}
            </SettingRow>
            <SettingRow label={t('Voix OpenAI')} desc={t('Modèle gpt-4o-mini-tts (payant à l’usage, très peu coûteux).')}>
              <select className="select" style={{ width: 200 }} value={v.openaiVoice} onChange={(e) => set('openaiVoice', e.target.value)}>
                {OPENAI_VOICES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </SettingRow>
          </>
        )}

        {v.provider === 'elevenlabs' && (
          <>
            <SettingRow label={t('Clé API ElevenLabs')} desc={t('Stockée uniquement dans ce navigateur, jamais envoyée ailleurs qu’à ElevenLabs.')}>
              <div className="row" style={{ gap: 6 }}>
                <input
                  className="input mono"
                  type={showElevenKey ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sk_…"
                  style={{ width: 220 }}
                  value={v.elevenlabsApiKey}
                  onChange={(e) => set('elevenlabsApiKey', e.target.value.trim())}
                />
                <button className="btn small" onClick={() => setShowElevenKey(!showElevenKey)} title={showElevenKey ? t('Masquer') : t('Afficher')}>
                  <Icon name={showElevenKey ? 'eyeOff' : 'eye'} size={14} />
                </button>
              </div>
            </SettingRow>
            <SettingRow label={t('Voix ElevenLabs')} desc={elevenError || t('Chargez la liste des voix disponibles sur votre compte, puis choisissez-en une.')}>
              <div className="row wrap" style={{ gap: 6 }}>
                <select
                  className="select"
                  style={{ width: 220 }}
                  value={v.elevenlabsVoiceId}
                  onChange={(e) => {
                    const chosen = elevenVoices.find((x) => x.voiceId === e.target.value);
                    set('elevenlabsVoiceId', e.target.value);
                    set('elevenlabsVoiceName', chosen?.name || v.elevenlabsVoiceName);
                  }}
                >
                  {v.elevenlabsVoiceId && !elevenVoices.some((x) => x.voiceId === v.elevenlabsVoiceId) && (
                    <option value={v.elevenlabsVoiceId}>{v.elevenlabsVoiceName || v.elevenlabsVoiceId}</option>
                  )}
                  {!v.elevenlabsVoiceId && <option value="">{t('Aucune voix choisie')}</option>}
                  {elevenVoices.map((vo) => (
                    <option key={vo.voiceId} value={vo.voiceId}>
                      {vo.name}
                    </option>
                  ))}
                </select>
                <button className="btn small" disabled={elevenLoading} onClick={loadElevenVoices}>
                  <Icon name="refresh" size={14} /> {elevenLoading ? t('Chargement…') : t('Charger les voix')}
                </button>
              </div>
            </SettingRow>
          </>
        )}

        <SettingRow label={t('Vitesse de lecture')} desc={`${v.rate.toFixed(1)}×`}>
          <div style={{ width: 240 }}>
            <Slider value={v.rate} min={0.5} max={2} step={0.1} onChange={(val) => set('rate', Number(val.toFixed(1)))} />
          </div>
        </SettingRow>
        {v.provider === 'browser' && (
          <SettingRow label={t('Hauteur de la voix')} desc={v.pitch.toFixed(1)}>
            <div style={{ width: 240 }}>
              <Slider value={v.pitch} min={0} max={2} step={0.1} disabled={!synOk} onChange={(val) => set('pitch', Number(val.toFixed(1)))} />
            </div>
          </SettingRow>
        )}
        <SettingRow label={t('Volume')} desc={`${Math.round(v.volume * 100)} %`}>
          <div style={{ width: 240 }}>
            <Slider value={Math.round(v.volume * 100)} min={0} max={100} step={5} onChange={(val) => set('volume', val / 100)} />
          </div>
        </SettingRow>
        <SettingRow label={t('Tester la voix')} desc={testError || undefined}>
          <button className="btn small" disabled={testing || !providerReady} onClick={testVoice}>
            <Icon name="volume" size={14} /> {testing ? t('Lecture…') : t('Écouter un exemple')}
          </button>
        </SettingRow>
      </div>
      <button
        className="btn"
        onClick={() =>
          s.updateSettings((st) => {
            const keepKey = st.voice.elevenlabsApiKey;
            st.voice = { ...DEFAULT_VOICE, elevenlabsApiKey: keepKey };
          })
        }
      >
        <Icon name="reset" size={14} /> {t('Réinitialiser la voix')}
      </button>
    </div>
  );
}

export function SecurityTab() {
  const t = useT();
  const s = useStore();
  const [pin, setPinLockState] = useState(getPinLock());
  const refresh = () => setPinLockState(getPinLock());

  type Stage = 'idle' | 'verify' | 'set';
  const [stage, setStage] = useState<Stage>(pin.enabled ? 'idle' : 'set');
  const [pendingAction, setPendingAction] = useState<'disable' | 'change' | null>(null);
  const [verifyPin, setVerifyPin] = useState('');
  const [verifyError, setVerifyError] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [newPin1, setNewPin1] = useState('');
  const [newPin2, setNewPin2] = useState('');
  const [newPinError, setNewPinError] = useState('');
  const [saving, setSaving] = useState(false);

  const digitsOnly = (v: string) => v.replace(/\D/g, '').slice(0, 8);

  const cancel = () => {
    setStage(pin.enabled ? 'idle' : 'set');
    setPendingAction(null);
    setVerifyPin('');
    setVerifyError(false);
    setNewPin1('');
    setNewPin2('');
    setNewPinError('');
  };

  const startVerify = (action: 'disable' | 'change') => {
    setPendingAction(action);
    setVerifyPin('');
    setVerifyError(false);
    setStage('verify');
  };

  const submitVerify = async () => {
    if (!verifyPin || verifyBusy) return;
    setVerifyBusy(true);
    const ok = await checkPin(verifyPin);
    setVerifyBusy(false);
    if (!ok) {
      setVerifyError(true);
      setVerifyPin('');
      return;
    }
    if (pendingAction === 'disable') {
      disablePin();
      refresh();
      s.toast(t('Verrou PIN désactivé.'), 'success');
      cancel();
    } else {
      setNewPin1('');
      setNewPin2('');
      setNewPinError('');
      setStage('set');
    }
  };

  const submitNewPin = async () => {
    if (saving) return;
    if (newPin1.length < 4) {
      setNewPinError(t('Le code doit comporter au moins 4 chiffres.'));
      return;
    }
    if (newPin1 !== newPin2) {
      setNewPinError(t('Les deux codes ne correspondent pas.'));
      return;
    }
    setSaving(true);
    await setPin(newPin1, pin.autoLockMinutes);
    setSaving(false);
    refresh();
    s.toast(t('Code PIN enregistré.'), 'success');
    setStage('idle');
    setPendingAction(null);
    setNewPin1('');
    setNewPin2('');
  };

  const autoLockOptions = [
    { value: '0', label: t('Immédiat') },
    { value: '1', label: t('1 min') },
    { value: '5', label: t('5 min') },
    { value: '15', label: t('15 min') },
  ];

  return (
    <div className="settings-inner">
      <h2>{t('Sécurité')}</h2>
      <p className="lead">{t('Verrouillez l’accès à DACS avec un code PIN local. Ce n’est pas une double authentification : le code est vérifié uniquement dans ce navigateur, pas sur un serveur.')}</p>

      <div className="section-title">{t('Verrou PIN')}</div>
      <div className="card">
        {stage === 'idle' && (
          <>
            <SettingRow label={t('État')} desc={t('Le verrou s’affiche au lancement de DACS et après un passage prolongé en arrière-plan.')}>
              <span className="badge green">
                <Icon name="lock" size={13} /> {t('Activé')}
              </span>
            </SettingRow>
            <SettingRow label={t('Verrouillage automatique')} desc={t('Délai d’inactivité (onglet en arrière-plan) avant de redemander le code.')}>
              <Segmented
                value={String(pin.autoLockMinutes)}
                onChange={(val) => {
                  setAutoLockMinutes(Number(val));
                  refresh();
                }}
                options={autoLockOptions}
              />
            </SettingRow>
            <div className="row wrap" style={{ marginTop: 10 }}>
              <button className="btn small" onClick={() => startVerify('change')}>
                <Icon name="edit" size={14} /> {t('Modifier le code')}
              </button>
              <button className="btn small ghost" onClick={() => startVerify('disable')}>
                <Icon name="x" size={14} /> {t('Désactiver le verrou')}
              </button>
            </div>
          </>
        )}

        {stage === 'verify' && (
          <>
            <SettingRow label={t('Code actuel')} desc={t('Confirmez votre code PIN actuel pour continuer.')}>
              <input
                className={`input mono${verifyError ? ' error' : ''}`}
                type="password"
                inputMode="numeric"
                autoFocus
                style={{ width: 140, textAlign: 'center' }}
                value={verifyPin}
                onChange={(e) => {
                  setVerifyPin(digitsOnly(e.target.value));
                  setVerifyError(false);
                }}
                onKeyDown={(e) => e.key === 'Enter' && submitVerify()}
                placeholder="••••"
              />
            </SettingRow>
            {verifyError && <p className="error-text">{t('Code incorrect.')}</p>}
            <div className="row wrap" style={{ marginTop: 10 }}>
              <button className="btn small primary" disabled={!verifyPin || verifyBusy} onClick={submitVerify}>
                {verifyBusy ? <Icon name="loader" size={14} className="spin" /> : t('Valider')}
              </button>
              <button className="btn small ghost" onClick={cancel}>
                {t('Annuler')}
              </button>
            </div>
          </>
        )}

        {stage === 'set' && (
          <>
            {!pin.enabled && <p className="muted small">{t('Aucun code configuré pour l’instant.')}</p>}
            <SettingRow label={t('Nouveau code')} desc={t('4 à 8 chiffres.')}>
              <input
                className="input mono"
                type="password"
                inputMode="numeric"
                autoFocus
                style={{ width: 140, textAlign: 'center' }}
                value={newPin1}
                onChange={(e) => {
                  setNewPin1(digitsOnly(e.target.value));
                  setNewPinError('');
                }}
                placeholder="••••"
              />
            </SettingRow>
            <SettingRow label={t('Confirmer le code')}>
              <input
                className="input mono"
                type="password"
                inputMode="numeric"
                style={{ width: 140, textAlign: 'center' }}
                value={newPin2}
                onChange={(e) => {
                  setNewPin2(digitsOnly(e.target.value));
                  setNewPinError('');
                }}
                onKeyDown={(e) => e.key === 'Enter' && submitNewPin()}
                placeholder="••••"
              />
            </SettingRow>
            {newPinError && <p className="error-text">{newPinError}</p>}
            <div className="row wrap" style={{ marginTop: 10 }}>
              <button className="btn small primary" disabled={!newPin1 || !newPin2 || saving} onClick={submitNewPin}>
                {saving ? <Icon name="loader" size={14} className="spin" /> : t('Enregistrer')}
              </button>
              {pin.enabled && (
                <button className="btn small ghost" onClick={cancel}>
                  {t('Annuler')}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <p className="muted small">
        {t('Code oublié ? Il n’y a pas de récupération dans l’application : effacez l’entrée « dacs:pinlock » du stockage local de votre navigateur (outils de développement) pour désactiver le verrou.')}
      </p>
    </div>
  );
}

export function DataTab() {
  const t = useT();
  const s = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const convs = Object.values(s.conversations);
  const active = s.activeId ? s.conversations[s.activeId] : null;
  const [imgFiles, setImgFiles] = useState<number | null>(null);
  useEffect(() => {
    storageEstimate().then(setUsage);
    storedImageCount().then(setImgFiles);
  }, [convs.length, s.gallery.length]);

  const cfgRef = useRef<HTMLInputElement>(null);
  const [includeKeys, setIncludeKeys] = useState(false);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');

  /** Import d'un fichier de configuration (fusion ou remplacement), avec confirmation et compte rendu. */
  const importConfigText = async (text: string) => {
    try {
      const { settings: raw, includesKeys, refImages } = parseConfigFile(text);
      const nP = raw.providers.length;
      const nW = Array.isArray(raw.comfyWorkflows) ? raw.comfyWorkflows.length : 0;
      const msg =
        importMode === 'replace'
          ? t('Remplacer toute votre configuration par celle du fichier ({p} fournisseur(s), {w} workflow(s)) ? Vos conversations ne sont pas touchées.', { p: nP, w: nW })
          : t('Fusionner le fichier ({p} fournisseur(s), {w} workflow(s)) avec votre configuration ?', { p: nP, w: nW });
      if (!(await s.confirm(msg, importMode === 'replace'))) return;
      const { settings, report } = applyConfigImport(s.settings, raw, importMode);
      // Images de référence jointes au fichier : ajoutées à la bibliothèque (IndexedDB)
      if (refImages.length) {
        useStore.setState((st) => ({ refImages: { ...st.refImages, ...Object.fromEntries(refImages.map((r) => [r.id, r])) } }));
        for (const r of refImages) idb.set('refimages', r.id, r).catch(() => {});
      }
      useStore.setState({ settings });
      s.toast(
        t('Configuration importée : {a} fournisseur(s) ajouté(s), {u} mis à jour, {w} workflow(s).', { a: report.providersAdded, u: report.providersUpdated, w: report.workflows }) +
          (report.skills ? ' ' + t('{n} skill(s).', { n: report.skills }) : '') +
          (includesKeys ? '' : ' ' + t('Le fichier ne contenait pas de clés API ({k} clé(s) existante(s) conservée(s)).', { k: report.keysKept })),
        'success',
      );
    } catch (err) {
      s.toast(t('Import impossible : ') + (err as Error).message, 'error');
    }
  };

  /** Archive .zip : conversations (et galerie) avec leurs images en fichiers. */
  const zipExport = async (o: { withGallery: boolean; settings?: any }) => {
    try {
      s.toast(t('Préparation de l’archive…'), 'info');
      const st = useStore.getState();
      const extra: Record<string, unknown> = o.settings ? { settings: o.settings } : {};
      // Les dossiers de la galerie accompagnent ses images et ses vidéos (fichiers + fiches complètes)
      if (o.withGallery) extra.galleryFolders = st.folders;
      const size = await exportBackupZip(Object.values(st.conversations), o.withGallery ? st.gallery : [], extra, o.withGallery ? 'sauvegarde' : 'conversations', o.withGallery ? { list: st.videos, blob: videoBlob } : undefined);
      s.toast(t('Archive exportée ({size}).', { size: formatBytes(size) }), 'success');
    } catch (err) {
      s.toast(t('Export impossible : ') + (err as Error).message, 'error');
    }
  };

  /** Réglages exportables : les clés API sont retirées par défaut. */
  const settingsForExport = (withKeys: boolean) => {
    const st = structuredClone(s.settings);
    if (!withKeys) {
      st.providers.forEach((p) => (p.apiKey = ''));
      // La clé ElevenLabs n'est pas un fournisseur : à retirer séparément du même coup.
      st.voice.elevenlabsApiKey = '';
    }
    return st;
  };

  return (
    <div className="settings-inner">
      <h2>{t('Données')}</h2>
      <p className="lead">{t('Tout est stocké localement dans ce navigateur : conversations et images dans IndexedDB, réglages dans localStorage.')}</p>

      <div className="section-title">{t('Configuration')}</div>
      <div className="card" data-field="config-card">
        <SettingRow
          label={t('Sauvegarde automatique')}
          desc={t("Fournisseurs, clés API, en-têtes, état activé, modèles, workflows ComfyUI (avec leurs correspondances), skills et domaines, panneau Image et apparence sont enregistrés à chaque modification et rechargés au démarrage. Ouvrez DACS toujours à la même adresse (même port) : un navigateur garde des données séparées par adresse.")}
        >
          <span className="badge green">✓ {t('active')}</span>
        </SettingRow>
        <SettingRow label={t('Exporter la configuration')} desc={t('Fichier JSON : fournisseurs, modèles, workflows ComfyUI, prompts, outils, skills et domaines, et tous les réglages (sans les conversations).')}>
          <div className="row wrap">
            <label className="row small" style={{ gap: 6 }}>
              <input type="checkbox" data-field="cfg-include-keys" style={{ accentColor: 'var(--accent)' }} checked={includeKeys} onChange={(e) => setIncludeKeys(e.target.checked)} />
              {t('Inclure les clés API')}
            </label>
            <button
              className="btn small primary"
              data-field="cfg-export"
              onClick={() => {
                exportConfig(s.settings, includeKeys, useStore.getState().refImages);
                s.toast(includeKeys ? t('Configuration exportée AVEC les clés API : ne partagez pas ce fichier.') : t('Configuration exportée sans les clés API.'), includeKeys ? 'info' : 'success');
              }}
            >
              <Icon name="download" size={14} /> {t('Exporter la configuration')}
            </button>
          </div>
        </SettingRow>
        <SettingRow
          label={t('Importer la configuration')}
          desc={importMode === 'merge' ? t('Fusionner : ajoute ou met à jour les fournisseurs, workflows, prompts et outils du fichier, sans toucher à vos autres réglages.') : t('Remplacer : la configuration du fichier remplace la vôtre (vos clés API sont gardées si le fichier n’en contient pas).')}
        >
          <div className="row wrap">
            <div className="segmented" role="radiogroup">
              <button className={importMode === 'merge' ? 'on' : ''} data-field="cfg-merge" onClick={() => setImportMode('merge')}>
                {t('Fusionner')}
              </button>
              <button className={importMode === 'replace' ? 'on' : ''} data-field="cfg-replace" onClick={() => setImportMode('replace')}>
                {t('Remplacer')}
              </button>
            </div>
            <input
              ref={cfgRef}
              type="file"
              accept=".json,application/json"
              hidden
              data-field="cfg-file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) await importConfigText(await f.text());
              }}
            />
            <button className="btn small" onClick={() => cfgRef.current?.click()}>
              <Icon name="upload" size={14} /> {t('Importer la configuration')}
            </button>
          </div>
        </SettingRow>
      </div>

      <div className="section-title">{t('Conversations et sauvegardes')}</div>
      <div className="card">
        <SettingRow
          label={t('Stockage utilisé')}
          desc={t('{c} conversation(s), {i} image(s) et {v} vidéo(s) dans la galerie', { c: convs.length, i: s.gallery.length, v: s.videos.length }) + (imgFiles !== null ? ` · ${t('{n} fichier(s) image enregistré(s)', { n: imgFiles })}` : '')}
        >
          <span className="small">{usage ? `${formatBytes(usage.usage)} / ${formatBytes(usage.quota)}` : '—'}</span>
        </SettingRow>
        <div style={{ padding: '4px 16px 12px' }} data-field="settings-storage">
          <StorageMeter />
        </div>
        <SettingRow label={t('Galerie de projet (.zip)')} desc={t('Images et vidéos rangées par dossier, avec noms, tags, ordre et toutes leurs informations ; réimportable sans perte.')}>
          <div className="row wrap">
            <button className="btn small" disabled={!s.gallery.length && !s.videos.length} onClick={() => useGalleryUi.getState().openExport({ kind: 'all' })}>
              <Icon name="download" size={14} /> {t('Exporter la galerie')}
            </button>
            <button className="btn small" onClick={() => useGalleryUi.getState().setImportOpen(true)}>
              <Icon name="upload" size={14} /> {t('Importer une archive')}
            </button>
          </div>
        </SettingRow>
        <SettingRow label={t('Exporter la conversation active')} desc={active ? active.title : t('Aucune conversation ouverte')}>
          <div className="row wrap">
            {(['pdf', 'docx', 'xlsx', 'md', 'txt', 'json'] as ExportFormat[]).map((f) => (
              <button
                key={f}
                className="btn small"
                disabled={!active || (f === 'xlsx' && !conversationHasTable(active))}
                title={f === 'xlsx' ? t('Disponible quand la conversation contient un tableau') : undefined}
                onClick={() => active && exportConversationAs(active, f).catch((e) => s.toast(t('Export impossible : ') + e.message, 'error'))}
              >
                {f.toUpperCase()}
              </button>
            ))}
          </div>
        </SettingRow>
        <SettingRow label={t('Exporter toutes les conversations')} desc={t('ZIP : conversations et leurs images en fichiers (plus léger que le JSON).')}>
          <div className="row wrap">
            <button className="btn small" disabled={!convs.length} onClick={() => exportAll(convs, 'md')}>
              Markdown
            </button>
            <button className="btn small" disabled={!convs.length} onClick={() => exportAll(convs, 'json')}>
              JSON
            </button>
            <button className="btn small" data-action="export-convs-zip" disabled={!convs.length} onClick={() => zipExport({ withGallery: false })}>
              <Icon name="download" size={14} /> {t('ZIP avec images')}
            </button>
          </div>
        </SettingRow>
        <SettingRow label={t('Sauvegarde complète')} desc={t('Archive .zip : conversations, images et vidéos de la galerie (avec dossiers, tags et aperçus), images du chat, réglages et bibliothèque (sans les clés API, sauf si vous le choisissez).')}>
          <div className="row wrap">
            <button className="btn small" data-action="backup-zip" onClick={() => zipExport({ withGallery: true, settings: settingsForExport(false) })}>
              <Icon name="download" size={14} /> {t('Sans les clés')}
            </button>
            <button className="btn small" onClick={async () => (await s.confirm(t('Le fichier contiendra vos clés API en clair. Continuer ?'))) && zipExport({ withGallery: true, settings: settingsForExport(true) })}>
              {t('Avec les clés')}
            </button>
          </div>
        </SettingRow>
        <SettingRow label={t('Exporter les images de la galerie')} desc={t('Fichier JSON contenant les images (base64) et leurs prompts.')}>
          <button
            className="btn small"
            disabled={!s.gallery.length}
            onClick={async () => {
              // Les images sont relues une à une (en mémoire, la galerie ne garde que des références)
              const full: GalleryImage[] = [];
              for (const g of useStore.getState().gallery) full.push({ ...g, dataUrl: (await fullDataUrl(g.dataUrl)) || g.dataUrl });
              download(`galerie-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(full), 'application/json');
            }}
          >
            JSON
          </button>
        </SettingRow>
        <SettingRow label={t('Importer')} desc={t('Sauvegarde .zip (conversations, images, vidéos, réglages) ou fichier JSON exporté par cette application, y compris les anciens exports sans images.')}>
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,.json,application/zip,application/json"
              hidden
              data-field="backup-file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const { conversations, gallery, settings, images, galleryFolders, videos } = await parseBackupFile(f);
                  const map = { ...useStore.getState().conversations };
                  for (const c of conversations) {
                    const id = map[c.id] ? uid() : c.id;
                    map[id] = { ...c, id, params: { ...s.settings.defaultParams, ...c.params }, tags: c.tags || [], folder: c.folder || '' };
                  }
                  useStore.setState({ conversations: map });
                  markAllDirty();
                  // Galerie : dossiers manquants, images et vidéos absentes (avec toutes leurs métadonnées)
                  const restored = await restoreGallery({ gallery, galleryFolders, videos });
                  if (settings && (await s.confirm(t('Le fichier contient aussi des réglages. Les importer (remplace les réglages actuels) ?')))) {
                    const keys = Object.fromEntries(s.settings.providers.map((p) => [p.id, p.apiKey]));
                    useStore.setState({ settings: mergeWithDefaults({ ...settings, providers: settings.providers.map((p: any) => ({ ...p, apiKey: p.apiKey || keys[p.id] || '' })) }) });
                  }
                  s.toast(t('{n} conversation(s), {g} image(s) et {v} vidéo(s) de galerie importée(s)', { n: conversations.length, g: restored.images, v: restored.videos }) + (images ? ` · ${t('{i} fichier(s) image restauré(s)', { i: images })}` : ''), 'success');
                } catch (err) {
                  s.toast(t('Import impossible : ') + (err as Error).message, 'error');
                }
              }}
            />
            <button className="btn small" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={14} /> {t('Choisir un fichier…')}
            </button>
          </>
        </SettingRow>
      </div>
      <div className="section-title">{t('Zone dangereuse')}</div>
      <div className="card" style={{ borderColor: 'color-mix(in srgb, var(--danger) 40%, transparent)' }}>
        <SettingRow label={t('Supprimer toutes les conversations')}>
          <button className="btn danger small" onClick={async () => {
              if (!(await s.confirm(t('Supprimer définitivement toutes les conversations ?'), true))) return;
              await idb.clear('conversations');
              useStore.setState({ conversations: {}, activeId: null });
              scheduleImageCleanup(300);
            }}>
            {t('Supprimer')}
          </button>
        </SettingRow>
        <SettingRow label={t('Vider la galerie d\'images')}>
          <button className="btn danger small" onClick={async () => {
              if (!(await s.confirm(t('Supprimer toutes les images de la galerie et leurs vidéos ? Les dossiers vides sont gardés.'), true))) return;
              await idb.clear('gallery');
              await idb.clear('videos');
              useStore.setState({ gallery: [], videos: [] });
              scheduleImageCleanup(300);
            }}>
            {t('Vider')}
          </button>
        </SettingRow>
        <SettingRow label={t('Effacement total')} desc={t('Conversations, images, réglages, clés API et bibliothèque : retour à l\'état d\'origine.')}>
          <button className="btn danger small" onClick={async () => {
              if (!(await s.confirm(t('Tout effacer et réinitialiser l\'application ? Exportez d\'abord si besoin.'), true))) return;
              await idb.clear('conversations');
              await idb.clear('gallery');
              await idb.clear('folders');
              await idb.clear('videos');
              await clearImageStore();
              localStorage.clear();
              location.reload();
            }}>
            <Icon name="trash" size={14} /> {t('Tout effacer')}
          </button>
        </SettingRow>
      </div>
    </div>
  );
}

export function AdvancedTab() {
  const t = useT();
  const s = useStore();
  const adv = s.settings.advanced;
  const logs = useLogs();
  const [lvl, setLvl] = useState<'all' | 'request' | 'response' | 'error' | 'info'>('all');
  const [q, setQ] = useState('');
  const set = <K extends keyof typeof adv>(k: K, v: (typeof adv)[K]) => s.updateSettings((st) => void (st.advanced[k] = v));
  const entries = logs.entries.filter((e) => (lvl === 'all' || e.level === lvl) && (!q || (e.title + (e.detail || '')).toLowerCase().includes(q.toLowerCase()))).slice().reverse();
  return (
    <div className="settings-inner">
      <h2>{t('Avancé')}</h2>
      <p className="lead">{t('Mode debug, réseau, journaux des requêtes brutes et raccourcis clavier.')}</p>
      <div className="card">
        <SettingRow label={t('Mode debug')} desc={t('Journalise aussi les flux de réponse bruts (SSE / NDJSON). Les requêtes envoyées sont toujours visibles ci-dessous, clés masquées.')}>
          <Switch checked={adv.debug} onChange={(v) => set('debug', v)} />
        </SettingRow>
        <SettingRow label={t('Délai maximum de connexion')} desc={`${adv.timeoutSec} s`}>
          <div style={{ width: 220 }}>
            <Slider value={adv.timeoutSec} min={10} max={600} step={10} onChange={(v) => set('timeoutSec', v)} />
          </div>
        </SettingRow>
        <SettingRow label={t('Itérations d\'outils max')} desc={t('Nombre maximal d\'allers-retours modèle → outil → modèle par message.')}>
          <div style={{ width: 220 }}>
            <Slider value={adv.maxToolIterations} min={1} max={20} step={1} onChange={(v) => set('maxToolIterations', v)} />
          </div>
        </SettingRow>
        <SettingRow label={t('Préfixe de proxy CORS')} desc={t('Optionnel : préfixe ajouté devant chaque URL d\'API (ex. https://mon-proxy.exemple/?url=). À utiliser seulement avec un proxy de confiance : il verra vos clés.')}>
          <input className="input mono" style={{ width: 300 }} placeholder="https://…" value={adv.proxy} onChange={(e) => set('proxy', e.target.value.trim())} />
        </SettingRow>
        <div style={{ marginTop: 10 }}>
          <button className="btn small" onClick={() => s.updateSettings((st) => void (st.advanced = { ...DEFAULT_ADVANCED }))}>
            <Icon name="reset" size={14} /> {t('Réinitialiser')}
          </button>
        </div>
      </div>

      <div className="section-title">{t('Journaux et requêtes brutes')}</div>
      <div className="row wrap" style={{ marginBottom: 8 }}>
        <Segmented value={lvl} onChange={setLvl} options={[{ value: 'all', label: t('Tout') }, { value: 'request', label: t('Requêtes') }, { value: 'response', label: t('Réponses') }, { value: 'error', label: t('Erreurs') }, { value: 'info', label: t('Infos') }]} />
        <input className="input" style={{ maxWidth: 220 }} placeholder={t('Filtrer…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="grow" />
        <button className="btn small" onClick={() => download(`journal-${Date.now()}.json`, JSON.stringify(logs.entries, null, 2), 'application/json')}>
          <Icon name="download" size={14} /> {t('Exporter')}
        </button>
        <button className="btn small" onClick={logs.clear}>
          <Icon name="trash" size={14} /> {t('Vider')}
        </button>
      </div>
      <div className="log-list">
        {!entries.length && <div style={{ padding: 14 }} className="muted">{t('Aucune entrée. Envoyez un message ou testez un fournisseur.')}</div>}
        {entries.map((e) => (
          <details key={e.id} className="log-item">
            <summary>
              <span className="muted">{new Date(e.at).toLocaleTimeString()}</span>
              <span className={`lvl-${e.level}`}>{e.level.toUpperCase()}</span>
              <span style={{ wordBreak: 'break-all' }}>{e.title}</span>
            </summary>
            {e.detail && <pre>{e.detail}</pre>}
          </details>
        ))}
      </div>

      <div className="section-title">{t('Raccourcis clavier')}</div>
      <table className="shortcut-table">
        <tbody>
          {SHORTCUTS.map((x) => (
            <tr key={x.keys}>
              <td>
                <span className="kbd">{x.keys}</span>
              </td>
              <td>{t(x.label)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
