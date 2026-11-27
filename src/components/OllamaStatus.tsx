/**
 * État en direct du serveur Ollama : affiche la réponse brute de sa racine
 * (« Ollama is running ») ou indique qu'il est injoignable. Vérifié toutes les 30 s.
 */
import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import { useStore } from '../store/store';

export function OllamaStatus({ className = '' }: { className?: string }) {
  const t = useT();
  const provider = useStore((s) => s.settings.providers.find((p) => p.preset === 'ollama' && p.enabled));
  const base = provider?.baseUrl;
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!base) return;
    let alive = true;
    const check = async () => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4000);
        const res = await fetch(base.replace(/\/+$/, '') + '/', { signal: ctrl.signal });
        clearTimeout(timer);
        const text = (await res.text()).trim().slice(0, 60);
        if (alive) setState({ ok: res.ok, text: text || 'Ollama' });
      } catch {
        if (alive) setState({ ok: false, text: '' });
      }
    };
    check();
    const id = setInterval(check, 30000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [base]);

  if (!provider || !state) return null;
  return (
    <div className={`ollama-status ${state.ok ? 'ok' : 'ko'} ${className}`} title={base} onClick={() => useStore.getState().setView('settings', 'providers')}>
      <span className="status-dot" />
      <pre>{state.ok ? state.text : t('Ollama injoignable')}</pre>
    </div>
  );
}
