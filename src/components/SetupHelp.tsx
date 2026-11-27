/**
 * Aide contextuelle de configuration (partagée par l'assistant et les Réglages) et pastilles d'état
 * des fournisseurs : vert = testé OK, orange = configuré mais pas (re)testé, rouge = échec,
 * gris = pas encore configuré (clé manquante).
 */
import { useState, type ReactNode } from 'react';
import { useT } from '../i18n';
import { presetOf } from '../providers/presets';
import type { ProviderConfig } from '../providers/types';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { Modal } from './ui';

export type ProviderStatus = 'ok' | 'untested' | 'ko' | 'unset';

/** État d'un fournisseur d'après son dernier test et ses modifications depuis. */
export function providerStatus(p: ProviderConfig): ProviderStatus {
  const pr = presetOf(p.preset);
  const configured = !pr?.needsKey || !!p.apiKey;
  if (p.lastTest) {
    if (!p.lastTest.ok) return (p.editedAt || 0) > p.lastTest.at ? (configured ? 'untested' : 'unset') : 'ko';
    if ((p.editedAt || 0) <= p.lastTest.at) return 'ok';
  } else if (p.category === 'demo') return 'ok';
  return configured ? 'untested' : 'unset';
}

export const STATUS_LABEL: Record<ProviderStatus, string> = {
  ok: 'Testé, fonctionne',
  untested: 'Configuré, non testé',
  ko: 'Échec du test',
  unset: 'Non configuré',
};

/** Pastille d'état cliquable : relance le test du fournisseur. */
export function StatusPill({ p, label = false }: { p: ProviderConfig; label?: boolean }) {
  const t = useT();
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const st = providerStatus(p);
  const tip = `${t(STATUS_LABEL[st])}${p.lastTest ? ` — ${p.lastTest.message}` : ''}\n${t('Cliquez pour (re)tester')}`;
  return (
    <button
      type="button"
      className={`status-pill ${st} ${label ? 'with-label' : ''}`}
      title={tip}
      aria-label={`${t(STATUS_LABEL[st])} — ${t('Cliquez pour (re)tester')}`}
      data-status={st}
      disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        await s.testProvider(p.id);
        setBusy(false);
      }}
    >
      {busy ? <Icon name="loader" size={12} className="spin" /> : <span className={`status-dot ${st}`} />}
      {label && <span>{busy ? t('Test…') : t(STATUS_LABEL[st])}</span>}
    </button>
  );
}

/** Commandes pour définir une variable d'environnement d'Ollama sur chaque système. */
function EnvVars() {
  const t = useT();
  return (
    <>
      <div className="help-os">
        <strong>Windows</strong> — {t('dans PowerShell, puis quittez Ollama (icône près de l’horloge) et relancez-le :')}
        <pre>setx OLLAMA_HOST "0.0.0.0"{'\n'}setx OLLAMA_ORIGINS "*"</pre>
      </div>
      <div className="help-os">
        <strong>macOS</strong> — {t('dans le Terminal, puis relancez l’application Ollama :')}
        <pre>launchctl setenv OLLAMA_HOST "0.0.0.0"{'\n'}launchctl setenv OLLAMA_ORIGINS "*"</pre>
      </div>
      <div className="help-os">
        <strong>Linux</strong> — <code>sudo systemctl edit ollama</code> {t('puis ajoutez :')}
        <pre>[Service]{'\n'}Environment="OLLAMA_HOST=0.0.0.0"{'\n'}Environment="OLLAMA_ORIGINS=*"</pre>
        {t('et redémarrez :')} <code>sudo systemctl restart ollama</code>
      </div>
    </>
  );
}

/** Aide Ollama : vérifier qu'il tourne, autoriser cette page, accès depuis un autre appareil. */
export function OllamaHelp({ url }: { url?: string }) {
  const t = useT();
  return (
    <div className="help-box" data-help="ollama">
      <div className="help-title">
        <Icon name="info" size={16} /> {t('Ollama ne répond pas ? Vérifiez ces points')}
      </div>
      <ol>
        <li>
          {t('Ollama est-il lancé ? Ouvrez')} <a href={`${(url || 'http://localhost:11434').replace(/\/+$/, '')}`} target="_blank" rel="noreferrer">{(url || 'http://localhost:11434').replace(/\/+$/, '')}</a> {t('dans un onglet : la page doit afficher « Ollama is running ». Sinon, démarrez l’application Ollama (ou la commande')} <code>ollama serve</code>).
        </li>
        <li>
          {t('Avez-vous au moins un modèle ? Exemple :')} <code>ollama pull llama3.2</code>
        </li>
        <li>
          {t('Le navigateur doit être autorisé à l’appeler : variable')} <code>OLLAMA_ORIGINS=*</code>{t(', puis redémarrez Ollama.')}
        </li>
        <li>
          {t('Accès depuis un autre appareil (iPad, autre PC) : sur l’ordinateur qui fait tourner Ollama, définissez')} <code>OLLAMA_HOST=0.0.0.0</code> {t('et')} <code>OLLAMA_ORIGINS=*</code>{t(', redémarrez Ollama, puis utilisez ici l’adresse de cet ordinateur :')}
          <ul>
            <li>
              {t('réseau local :')} <code>http://192.168.1.20:11434</code> <span className="hint">({t('remplacez par l’IP locale de l’ordinateur')})</span>
            </li>
            <li>
              Tailscale : <code>http://100.101.102.103:11434</code> {t('ou')} <code>http://mon-pc.tailnet-xxxx.ts.net:11434</code>
            </li>
          </ul>
        </li>
      </ol>
      <details>
        <summary>{t('Comment définir ces variables ?')}</summary>
        <EnvVars />
      </details>
      <p className="hint" style={{ marginBottom: 0 }}>
        {t('Si DACS est ouvert en https, le navigateur peut bloquer une adresse en http : ouvrez DACS en http (ou passez par un accès https vers Ollama).')}
      </p>
    </div>
  );
}

/** Aide ComfyUI : port, argument CORS, workflows au format API. */
export function ComfyHelp() {
  const t = useT();
  return (
    <div className="help-box" data-help="comfyui">
      <div className="help-title">
        <Icon name="info" size={16} /> {t('ComfyUI ne répond pas ? Vérifiez ces points')}
      </div>
      <ol>
        <li>{t('ComfyUI est-il lancé ? Par défaut il écoute sur le port 8188 (version portable / manuelle) ou 8000 (ComfyUI Desktop).')}</li>
        <li>
          {t('Trouver le port dans ComfyUI Desktop : Settings → Server, champ « Port » ; les options de démarrage sont dans « Startup arguments ».')}
        </li>
        <li>
          {t('Autorisez cette page à l’appeler en ajoutant l’argument')} <code>--enable-cors-header</code> {t('(dans « Startup arguments » de ComfyUI Desktop, ou en ligne de commande :')} <code>python main.py --enable-cors-header "*"</code>{t('), puis redémarrez ComfyUI.')}
        </li>
        <li>{t('Depuis un autre appareil : lancez ComfyUI avec --listen 0.0.0.0 et utilisez l’adresse IP de l’ordinateur (ex. http://192.168.1.20:8188).')}</li>
      </ol>
      <p className="hint" style={{ marginBottom: 0 }}>
        <Icon name="image" size={13} /> {t('Ensuite, importez vos workflows au format API (ComfyUI : menu Workflow → Export (API)) dans Réglages → Fournisseurs → ComfyUI → Workflows.')}
      </p>
    </div>
  );
}

/** Aide clé API : où l'obtenir, où elle est stockée. */
export function KeyHelp({ preset }: { preset: string }) {
  const t = useT();
  const pr = presetOf(preset);
  return (
    <div className="help-box" data-help="key">
      <div className="help-title">
        <Icon name="info" size={16} /> {t('Clé API — {name}', { name: pr?.name || preset })}
      </div>
      <ol>
        <li>
          {pr?.keyUrl ? (
            <>
              {t('Créez une clé sur la page officielle :')}{' '}
              <a href={pr.keyUrl} target="_blank" rel="noreferrer">
                {pr.keyUrl}
              </a>
            </>
          ) : (
            t('Ce fournisseur ne demande pas de clé en général ; renseignez-en une seulement si votre serveur l’exige.')
          )}
        </li>
        <li>{t('Copiez-la entièrement (elle n’est souvent affichée qu’une fois) et collez-la dans le champ, puis cliquez sur « Tester la clé ».')}</li>
        <li>{t('Un échec « clé invalide » (401/403) veut dire que la clé est fausse ou révoquée ; « quota » (429) que le crédit ou la limite gratuite est atteint.')}</li>
      </ol>
      <p className="hint" style={{ marginBottom: 0 }}>
        <Icon name="eyeOff" size={13} /> {t('Vos clés restent dans votre navigateur (localStorage) et ne sont envoyées qu’aux fournisseurs correspondants.')}
      </p>
    </div>
  );
}

/** Aide générique de l'URL de base (serveurs locaux et API). */
export function UrlHelp({ p }: { p: ProviderConfig }) {
  const t = useT();
  if (p.preset === 'ollama') return <OllamaHelp url={p.baseUrl} />;
  if (p.preset === 'comfyui') return <ComfyHelp />;
  const pr = presetOf(p.preset);
  const hints: Record<string, string> = {
    lmstudio: 'LM Studio : onglet Developer → Start Server, cochez « Enable CORS ». Adresse par défaut : http://localhost:1234/v1 (terminez par /v1).',
    llamacpp: 'llama.cpp : lancez llama-server --host 0.0.0.0 --port 8080 ; l’adresse doit se terminer par /v1.',
    a1111: 'Automatic1111 / Forge : lancez la WebUI avec --api --cors-allow-origins=* ; adresse par défaut http://127.0.0.1:7860.',
    'openai-compat': 'Serveur compatible OpenAI : l’adresse se termine en général par /v1 et le serveur doit autoriser les appels du navigateur (CORS).',
  };
  return (
    <div className="help-box" data-help="url">
      <div className="help-title">
        <Icon name="info" size={16} /> {t('Adresse du fournisseur')}
      </div>
      <p>{t(hints[p.preset] || 'Adresse de l’API du fournisseur. Laissez la valeur par défaut sauf si vous passez par un proxy ou un serveur compatible.')}</p>
      {pr && (
        <p className="hint" style={{ marginBottom: 0 }}>
          {t('Valeur par défaut :')} <code>{pr.baseUrl}</code>
        </p>
      )}
    </div>
  );
}

/** Aide des en-têtes HTTP supplémentaires. */
export function HeadersHelp() {
  const t = useT();
  return (
    <div className="help-box" data-help="headers">
      <div className="help-title">
        <Icon name="info" size={16} /> {t('En-têtes HTTP supplémentaires')}
      </div>
      <p>{t('Rarement utile : objet JSON ajouté à chaque requête, par exemple pour un proxy ou une passerelle qui demande sa propre authentification.')}</p>
      <pre>{'{\n  "X-Mon-En-Tete": "valeur"\n}'}</pre>
      <p className="hint" style={{ marginBottom: 0 }}>{t('Laissez {} si vous ne savez pas.')}</p>
    </div>
  );
}

/** Icône « ? » qui ouvre une aide dans une fenêtre. */
export function HelpButton({ title, children }: { title: string; children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="help-btn" title={t('Aide')} aria-label={`${t('Aide')} : ${title}`} onClick={(e) => (e.preventDefault(), e.stopPropagation(), setOpen(true))}>
        <Icon name="help" size={14} />
      </button>
      {open && (
        <Modal title={title} icon="help" onClose={() => setOpen(false)}>
          {children}
        </Modal>
      )}
    </>
  );
}
