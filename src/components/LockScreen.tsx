/**
 * Écran de verrouillage de l'application (Verrou PIN, Réglages → Sécurité). S'affiche à la place
 * de tout le reste de l'app tant qu'elle est verrouillée : rien du contenu ne se monte dans le DOM
 * pendant ce temps. Volontairement sans bouton « code oublié » — un tel raccourci viderait le verrou
 * de son sens ; la procédure de récupération (effacer la clé `dacs:pinlock` du navigateur) est
 * documentée dans Réglages → Sécurité, pas ici.
 */
import { useState } from 'react';
import { useT } from '../i18n';
import { checkPin } from '../lib/pinLock';
import { Icon } from './Icon';

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const t = useT();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);

  const submit = async () => {
    if (!pin || checking) return;
    setChecking(true);
    setError(false);
    const ok = await checkPin(pin);
    setChecking(false);
    if (ok) {
      onUnlock();
    } else {
      setError(true);
      setPin('');
    }
  };

  return (
    <div className="lock-screen">
      <div className="lock-card">
        <div className="lock-icon">
          <Icon name="lock" size={28} />
        </div>
        <div className="lock-title">{t('DACS verrouillé')}</div>
        <div className="lock-desc">{t('Entrez votre code PIN pour continuer.')}</div>
        <input
          className={`input lock-input${error ? ' error' : ''}`}
          type="password"
          inputMode="numeric"
          autoFocus
          autoComplete="off"
          value={pin}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, '').slice(0, 8));
            setError(false);
          }}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="••••"
        />
        {error && <div className="lock-error">{t('Code incorrect.')}</div>}
        <button className="btn primary lock-submit" disabled={!pin || checking} onClick={submit}>
          {checking ? <Icon name="loader" size={15} className="spin" /> : t('Déverrouiller')}
        </button>
      </div>
    </div>
  );
}
