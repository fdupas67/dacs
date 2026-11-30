/** Réglages > À propos : identité de DACS, licence, chaîne YouTube et composants tiers. */
import { Icon } from '../../components/Icon';
import { SettingRow } from '../../components/ui';
import { APP_FULL_NAME, APP_NAME, APP_VERSION, AUTHOR, CHANNEL_NAME, CHANNEL_URL, CHANNEL_URL_SET, COPYRIGHT_TEXT, LICENSE_NAME, THIRD_PARTY } from '../../config/app-info';
import { useT } from '../../i18n';
import { copyText } from '../../lib/util';
import { useStore } from '../../store/store';

export function AboutTab() {
  const t = useT();
  const s = useStore();
  const copyInfo = () => {
    const text = [`${APP_NAME} — ${APP_FULL_NAME}`, `Version : ${APP_VERSION}`, `Date : ${new Date().toLocaleString('fr-FR')}`, `Navigateur : ${navigator.userAgent}`].join('\n');
    copyText(text).then(() => s.toast(t('Informations de version copiées'), 'success'));
  };
  return (
    <div className="settings-inner about-tab" data-field="about">
      <h2>{t('À propos')}</h2>
      <div className="card about-card">
        <div className="about-head">
          <img src="./icon-192.png" alt="" width={64} height={64} />
          <div>
            <div className="about-name">{APP_NAME}</div>
            <div className="about-full">{APP_FULL_NAME}</div>
            <div className="badge" data-field="about-version">
              {t('Version')} {APP_VERSION}
            </div>
          </div>
        </div>
        <SettingRow label={t('Créé par {a}', { a: AUTHOR })} desc={<span data-field="about-copyright">{COPYRIGHT_TEXT}</span>}>
          <button className="btn small" onClick={copyInfo} data-action="copy-version">
            <Icon name="copy" size={14} /> {t('Copier les informations de version')}
          </button>
        </SettingRow>
        <SettingRow label={t('Licence')} desc={t('{a} est un logiciel propriétaire : aucune utilisation, copie, modification ou diffusion sans l’autorisation écrite de l’auteur.', { a: APP_NAME })}>
          <span className="badge" data-field="about-license">{LICENSE_NAME}</span>
        </SettingRow>
        <SettingRow label={t('Chaîne YouTube')} desc={CHANNEL_URL_SET ? undefined : t('Adresse de la chaîne à renseigner (CHANNEL_URL dans src/config/app-info.ts).')}>
          <a className="btn small" href={CHANNEL_URL_SET ? CHANNEL_URL : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!CHANNEL_URL_SET} data-field="about-channel">
            <Icon name="globe" size={14} /> {t('Chaîne YouTube : {c}', { c: CHANNEL_NAME })}
          </a>
        </SettingRow>
      </div>

      <div className="section-title">{t('Composants tiers')}</div>
      <div className="card">
        <p className="hint" style={{ margin: '0 0 10px' }}>
          {t('{a} utilise les bibliothèques suivantes. Ces composants restent soumis à leurs propres licences.', { a: APP_NAME })}
        </p>
        {THIRD_PARTY.length ? (
          <div className="table-wrap">
            <table className="about-table" data-field="third-party">
              <thead>
                <tr>
                  <th>{t('Bibliothèque')}</th>
                  <th>{t('Version')}</th>
                  <th>{t('Licence')}</th>
                </tr>
              </thead>
              <tbody>
                {THIRD_PARTY.map((c) => (
                  <tr key={c.name}>
                    <td className="mono">{c.name}</td>
                    <td>{c.version}</td>
                    <td>{c.license}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="hint">{t('Liste indisponible dans cette version.')}</div>
        )}
      </div>
    </div>
  );
}
