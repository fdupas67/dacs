/** Versions des skills : badge, historique des changements et fenêtre « Nouvelle version ». */
import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Modal } from '../components/ui';
import { useT } from '../i18n';
import { nextVersion, normVersion, type Skill, type SkillChangelogEntry } from '../lib/skills';

/** Badge de version d'un skill (« v1.0 »). */
export const versionLabel = (x: Pick<Skill, 'version'>) => `v${normVersion(x.version)}`;

/** Zone « Historique des changements » de l'éditeur, avec le bouton « Nouvelle version ». */
export function ChangelogSection({ skill, onNewVersion }: { skill: Skill; onNewVersion: (e: SkillChangelogEntry) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const log = [...(skill.changelog || [])].sort((a, b) => b.date - a.date);
  return (
    <div className="field skill-changelog" data-changelog={log.length}>
      <label className="row" style={{ justifyContent: 'space-between' }}>
        <span>{t('Historique des changements ({n})', { n: log.length })}</span>
        <button type="button" className="btn small" onClick={() => setOpen(true)} data-action="skill-new-version">
          <Icon name="plus" size={13} /> {t('Nouvelle version')}
        </button>
      </label>
      {log.length ? (
        <ul className="changelog-list">
          {log.map((e, i) => (
            <li key={`${e.version}-${e.date}-${i}`}>
              <span className="badge">v{normVersion(e.version)}</span>
              <span className="hint">{e.date ? new Date(e.date).toLocaleDateString() : '—'}</span>
              <span className="grow">{e.note}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="hint">{t('Aucune entrée. « Nouvelle version » enregistre le skill sous le numéro suivant avec une courte note.')}</div>
      )}
      {open && (
        <NewVersionModal
          current={skill.version}
          onClose={() => setOpen(false)}
          onConfirm={(e) => {
            setOpen(false);
            onNewVersion(e);
          }}
        />
      )}
    </div>
  );
}

function NewVersionModal({ current, onClose, onConfirm }: { current?: string; onClose: () => void; onConfirm: (e: SkillChangelogEntry) => void }) {
  const t = useT();
  const [kind, setKind] = useState<'minor' | 'major'>('minor');
  const [note, setNote] = useState('');
  const next = nextVersion(current, kind);
  const ok = note.trim().length > 0;
  const confirm = () => ok && onConfirm({ version: next, date: Date.now(), note: note.trim().slice(0, 300) });
  return (
    <Modal
      title={t('Nouvelle version')}
      icon="plus"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('Annuler')}
          </button>
          <button className="btn primary" disabled={!ok} onClick={confirm} data-action="version-confirm">
            <Icon name="check" size={14} /> {t('Enregistrer la v{v}', { v: next })}
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>{t('Version actuelle : v{v}', { v: normVersion(current) })}</p>
      <label className="radio-row">
        <input type="radio" checked={kind === 'minor'} onChange={() => setKind('minor')} data-field="version-minor" />
        <span>
          <strong>v{nextVersion(current, 'minor')}</strong> — {t('changement mineur (par défaut)')}
        </span>
      </label>
      <label className="radio-row">
        <input type="radio" checked={kind === 'major'} onChange={() => setKind('major')} data-field="version-major" />
        <span>
          <strong>v{nextVersion(current, 'major')}</strong> — {t('changement majeur')}
        </span>
      </label>
      <div className="field">
        <label>{t('Note courte (ce qui change)')}</label>
        <input className="input" autoFocus maxLength={300} value={note} placeholder={t('ex. Ajout d’une étape de relecture')} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && confirm()} data-field="version-note" />
      </div>
      <div className="hint">{t('Le skill est enregistré avec ses modifications en cours, sous ce numéro.')}</div>
    </Modal>
  );
}
