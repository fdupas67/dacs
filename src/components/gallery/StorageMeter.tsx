/**
 * Indicateur de stockage (galerie et Réglages) + fenêtre bloquante à 95 % avant tout ajout.
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../../i18n';
import { useGalleryUi } from '../../lib/galleryUi';
import { levelOf, refreshStorage, useStorageMeter } from '../../lib/storageMeter';
import { formatBytes } from '../../lib/util';
import { useStore } from '../../store/store';
import { Icon } from '../Icon';

export function StorageMeter({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const m = useStorageMeter();
  const openExport = useGalleryUi((s) => s.openExport);
  useEffect(() => {
    refreshStorage(0);
  }, []);
  const level = levelOf(m.pct, m.available);
  const pct = Math.min(100, Math.max(0, m.pct));
  return (
    <div className={`storage-meter level-${level} ${compact ? 'compact' : ''}`} data-storage-level={level} data-storage-pct={Math.round(pct)}>
      <div className="row" style={{ gap: 6, justifyContent: 'space-between' }}>
        <span className="storage-title">
          <Icon name="drive" size={14} /> {t('Stockage')}
        </span>
        <span className="small">
          {!m.updatedAt ? '…' : m.available ? `${m.simulated ? t('simulé') + ' · ' : ''}${Math.round(pct)} %` : t('indisponible')}
        </span>
      </div>
      {m.available && (
        <>
          <div className="storage-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={t('Espace utilisé')}>
            <span style={{ width: `${pct}%` }} />
          </div>
          <div className="hint">
            {m.simulated ? t('Valeur simulée (mode test)') : t('{u} utilisés sur {q}', { u: formatBytes(m.usage), q: formatBytes(m.quota) })}
          </div>
        </>
      )}
      <div className="hint">
        {t('Images : {i} · Vidéos : {v}', { i: formatBytes(m.imagesBytes), v: formatBytes(m.videosBytes) })}
        {!compact && (
          <>
            {' · '}
            {m.persisted === true ? t('stockage persistant') : m.persisted === false ? t('stockage non garanti') : t('persistance inconnue')}
          </>
        )}
      </div>
      {compact && <div className="hint">{m.persisted === true ? t('Stockage persistant') : t('Stockage non garanti')}</div>}
      {level === 'info' && <div className="storage-msg info">{t('Plus de 70 % de l’espace est utilisé.')}</div>}
      {level === 'warning' && (
        <div className="storage-msg warning">
          <span>{t('Plus de 85 % de l’espace est utilisé : pensez à exporter une sauvegarde.')}</span>
          <button className="btn small" onClick={() => openExport({ kind: 'all' })} data-action="storage-export">
            <Icon name="download" size={13} /> {t('Exporter une sauvegarde')}
          </button>
        </div>
      )}
      {level === 'critical' && (
        <div className="storage-msg critical">
          <span>{t('Stockage presque plein (plus de 95 %) : chaque nouvel ajout demandera une confirmation.')}</span>
          <button className="btn small" onClick={() => openExport({ kind: 'all' })} data-action="storage-export">
            <Icon name="download" size={13} /> {t('Exporter une sauvegarde')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Fenêtre bloquante (stockage ≥ 95 %) : à confirmer avant une génération ou un ajout. */
export function StorageGuard() {
  const t = useT();
  const guard = useStorageMeter((s) => s.guard);
  const pct = useStorageMeter((s) => s.pct);
  const openExport = useGalleryUi((s) => s.openExport);
  if (!guard) return null;
  return createPortal(
    <div className="modal-backdrop" style={{ zIndex: 1200 }}>
      <div className="modal storage-guard" role="alertdialog" aria-modal="true" data-field="storage-guard">
        <div className="modal-head">
          <Icon name="alert" />
          <div className="grow">{t('Stockage presque plein ({p} %)', { p: Math.round(pct) })}</div>
        </div>
        <div className="modal-body">
          <p style={{ marginTop: 0 }}>
            {t('Le navigateur risque de refuser d’enregistrer : {a}. Exportez une sauvegarde puis supprimez des images ou vidéos inutiles, ou continuez quand même.', { a: guard.action })}
          </p>
        </div>
        <div className="modal-foot">
          <button
            className="btn"
            onClick={() => {
              guard.resolve(false);
              openExport({ kind: 'all' });
            }}
          >
            <Icon name="download" size={14} /> {t('Exporter une sauvegarde')}
          </button>
          <button
            className="btn"
            onClick={() => {
              guard.resolve(false);
              useStore.getState().setView('image');
            }}
          >
            <Icon name="trash" size={14} /> {t('Libérer de la place')}
          </button>
          <span className="grow" />
          <button className="btn" onClick={() => guard.resolve(false)}>
            {t('Annuler')}
          </button>
          <button className="btn danger" onClick={() => guard.resolve(true)} data-action="storage-continue">
            {t('Continuer quand même')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
