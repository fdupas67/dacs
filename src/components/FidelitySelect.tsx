/**
 * Sélecteur « Fidélité à la référence » (input_fidelity de GPT-Image), grisé quand le modèle choisi
 * ne prend pas ce paramètre en charge. Pour un modèle inconnu, l'utilisateur peut « essayer quand même » :
 * si l'API refuse, DACS s'en souvient et régénère sans ce paramètre.
 */
import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import { fidelitySupport, learnFidelitySupport, onFidelitySupportChange } from '../providers/images/openaiCaps';

export function FidelitySelect({ model, value, onChange }: { model: string; value: 'low' | 'high'; onChange: (v: 'low' | 'high') => void }) {
  const t = useT();
  const m = (model || 'gpt-image-1').toLowerCase();
  const [support, setSupport] = useState(() => fidelitySupport(m));
  useEffect(() => {
    setSupport(fidelitySupport(m));
    return onFidelitySupportChange(() => setSupport(fidelitySupport(m)));
  }, [m]);
  const enabled = support === 'yes';
  return (
    <div className="field" style={enabled ? undefined : { opacity: 0.6 }} data-field="fidelity-field" data-support={support}>
      <label>
        {t('Fidélité à la référence')} (input_fidelity)
        {!enabled && <span className="badge">{support === 'no' ? t('non pris en charge') : t('non confirmé')}</span>}
      </label>
      <select className="select" data-field="input-fidelity" disabled={!enabled} value={enabled ? value || 'low' : 'low'} onChange={(e) => onChange(e.target.value as 'low' | 'high')}>
        <option value="low">{t('standard')}</option>
        <option value="high">{t('élevée — garde fortement les traits (personnage cohérent)')}</option>
      </select>
      <div className="hint">
        {enabled
          ? t("S'applique quand des images de référence sont fournies (mode édition).")
          : support === 'no'
            ? t('{m} ne gère pas ce réglage : il ne sera pas envoyé. Vos images de référence restent envoyées et exploitées par le modèle.', { m: model || 'gpt-image-1' })
            : t('Support non confirmé pour {m} : ce réglage n\'est pas envoyé. Les images de référence le sont quand même.', { m: model })}{' '}
        {!enabled && (
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              learnFidelitySupport(m, true);
            }}
          >
            {t('Essayer quand même')}
          </a>
        )}
      </div>
    </div>
  );
}
