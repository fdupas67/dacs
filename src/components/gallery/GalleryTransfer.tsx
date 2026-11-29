/**
 * Export et réimport de la galerie (.zip) : choix de la portée, progression avec Annuler, lien de
 * secours si le téléchargement automatique échoue ; validation, conflits (ignorer / remplacer /
 * garder les deux, appliquer à tous), option « nouveau dossier », rapport final.
 */
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { applyImport, buildGalleryZip, conflictsOf, planExport, planImport, readGalleryZip, type ConflictChoice, type ExportResult, type ExportScope, type ImportPlan, type ParsedGallery } from '../../lib/galleryArchive';
import { reloadGallery, videoBlob } from '../../lib/galleryOps';
import { useGalleryUi } from '../../lib/galleryUi';
import { guardStorage } from '../../lib/storageMeter';
import { imageBlob } from '../../lib/thumbs';
import { download, formatBytes } from '../../lib/util';
import { APP_VERSION } from '../../lib/version';
import { useStore } from '../../store/store';
import { Icon } from '../Icon';
import { Modal } from '../ui';
import { FolderSelect } from './GalleryDialogs';

function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  const pct = total ? Math.round((100 * done) / total) : 0;
  return (
    <div className="transfer-progress" data-progress={pct}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span>{label}</span>
        <span className="small">
          {done} / {total} · {pct} %
        </span>
      </div>
      <div className="storage-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function GalleryExportModal() {
  const t = useT();
  const initial = useGalleryUi((s) => s.exportScope);
  const close = useGalleryUi((s) => s.closeExport);
  const s = useStore();
  const [kind, setKind] = useState<ExportScope['kind']>(initial?.kind || 'all');
  const [folderId, setFolderId] = useState<string | null>(initial?.kind === 'folder' ? initial.folderId : s.folders[0]?.id || null);
  const [withSub, setWithSub] = useState(initial?.kind === 'folder' ? initial.withSubfolders : true);
  const selection = initial?.kind === 'selection' ? initial.ids : [];
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<(ExportResult & { url: string; name: string }) | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  const scope: ExportScope = kind === 'folder' && folderId ? { kind: 'folder', folderId, withSubfolders: withSub } : kind === 'selection' ? { kind: 'selection', ids: selection } : { kind: 'all' };
  const plan = planExport(scope, s);
  const label = kind === 'folder' ? s.folders.find((f) => f.id === folderId)?.name || 'dossier' : kind === 'selection' ? 'selection' : 'tout';

  const start = async () => {
    ctrl.current = new AbortController();
    setProgress({ done: 0, total: plan.images.length + plan.videos.length + plan.orphanVideos.length });
    try {
      const r = await buildGalleryZip(plan, { imageBlob, videoBlob }, { dacsVersion: APP_VERSION, signal: ctrl.current.signal, onProgress: (done, total) => setProgress({ done, total }) });
      const name = `DACS-galerie-${label.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}-${new Date().toISOString().slice(0, 10)}.zip`;
      setResult({ ...r, url: URL.createObjectURL(r.blob), name });
      try {
        download(name, r.blob, 'application/zip');
      } catch {
        /* le lien de secours reste affiché */
      }
      s.toast(t('Galerie exportée : {i} image(s), {v} vidéo(s) ({size}).', { i: r.counts.images, v: r.counts.videos, size: formatBytes(r.blob.size) }), 'success');
    } catch (e) {
      if ((e as Error).name === 'AbortError') s.toast(t('Export annulé'), 'info');
      else s.toast(t('Export impossible : ') + (e as Error).message, 'error');
    } finally {
      setProgress(null);
    }
  };

  return (
    <Modal
      title={t('Exporter la galerie')}
      icon="download"
      onClose={() => (ctrl.current?.abort(), close())}
      footer={
        result ? (
          <button className="btn primary" onClick={close}>
            {t('Fermer')}
          </button>
        ) : progress ? (
          <button className="btn" onClick={() => ctrl.current?.abort()} data-action="export-cancel">
            <Icon name="stop" size={14} /> {t('Annuler')}
          </button>
        ) : (
          <>
            <button className="btn" onClick={close}>
              {t('Annuler')}
            </button>
            <button className="btn primary" disabled={!plan.images.length && !plan.orphanVideos.length} onClick={start} data-action="export-start">
              <Icon name="download" size={14} /> {t('Exporter {n} image(s)', { n: plan.images.length })}
            </button>
          </>
        )
      }
    >
      {result ? (
        <div data-field="export-done">
          <p style={{ marginTop: 0 }}>
            {t('Archive prête : {i} image(s), {v} vidéo(s), {f} dossier(s) — {size}.', { i: result.counts.images, v: result.counts.videos, f: result.counts.folders, size: formatBytes(result.blob.size) })}
          </p>
          <p className="hint">{t('Le téléchargement a démarré. S’il ne s’est pas lancé (application installée, navigateur qui bloque) :')}</p>
          <a className="btn primary" href={result.url} download={result.name} data-action="export-fallback">
            <Icon name="download" size={14} /> {t('Télécharger l’archive')}
          </a>
          {result.errors.length > 0 && (
            <div className="warn-text" style={{ marginTop: 10 }}>
              {result.errors.map((e, i) => (
                <div key={i}>{e}</div>
              ))}
            </div>
          )}
        </div>
      ) : progress ? (
        <Progress done={progress.done} total={progress.total} label={t('Préparation de l’archive…')} />
      ) : (
        <>
          <label className="radio-row">
            <input type="radio" checked={kind === 'all'} onChange={() => setKind('all')} data-field="export-all" />
            <span>
              <strong>{t('Toute la galerie')}</strong> <span className="hint">— {t('{n} image(s), {f} dossier(s)', { n: s.gallery.length, f: s.folders.length })}</span>
            </span>
          </label>
          <label className="radio-row">
            <input type="radio" checked={kind === 'folder'} onChange={() => setKind('folder')} disabled={!s.folders.length} data-field="export-folder" />
            <span className="grow">
              <strong>{t('Un dossier')}</strong>
              {kind === 'folder' && (
                <span className="col" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                  <FolderSelect value={folderId} onChange={(v) => setFolderId(v)} field="export-folder-pick" />
                  <label className="row small" style={{ gap: 6 }}>
                    <input type="checkbox" checked={withSub} onChange={(e) => setWithSub(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
                    {t('avec ses sous-dossiers')}
                  </label>
                </span>
              )}
            </span>
          </label>
          {selection.length > 0 && (
            <label className="radio-row">
              <input type="radio" checked={kind === 'selection'} onChange={() => setKind('selection')} data-field="export-selection" />
              <span>
                <strong>{t('La sélection')}</strong> <span className="hint">— {t('{n} image(s)', { n: selection.length })}</span>
              </span>
            </label>
          )}
          <p className="hint">
            {t('Un fichier .zip avec les images et vidéos rangées par dossier, et toutes leurs informations (prompt, modèle, dimensions, seed, réglages, nom, tags, ordre). Aucune clé API ni réglage de fournisseur n’y est mis.')}
            {' '}
            {t('Contenu : {i} image(s), {v} vidéo(s).', { i: plan.images.length, v: plan.videos.length + plan.orphanVideos.length })}
          </p>
        </>
      )}
    </Modal>
  );
}

export function GalleryImportModal() {
  const t = useT();
  const close = () => useGalleryUi.getState().setImportOpen(false);
  const s = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedGallery | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<Record<string, ConflictChoice>>({});
  const [all, setAll] = useState<ConflictChoice | ''>('');
  const [intoNew, setIntoNew] = useState(false);
  const [newName, setNewName] = useState(() => `Import ${new Date().toLocaleDateString()}`);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [report, setReport] = useState<ImportPlan['report'] | null>(null);

  const conflicts = parsed ? conflictsOf(parsed, s.gallery) : [];
  const undecided = conflicts.filter((c) => !choices[c.id] && !all).length;

  const read = async (f: File | undefined) => {
    if (!f) return;
    setError('');
    setParsed(null);
    setBusy(true);
    try {
      setParsed(await readGalleryZip(new Uint8Array(await f.arrayBuffer())));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!parsed) return;
    const replacing = conflicts.filter((c) => (choices[c.id] || all) === 'replace').length;
    if (replacing && !(await s.confirm(t('{n} image(s) existante(s) seront remplacées par la version de l’archive (avec leurs vidéos). Continuer ?', { n: replacing }), true))) return;
    if (!(await guardStorage(t('importer une archive')))) return;
    const plan = planImport(parsed, useStore.getState(), { intoNewFolder: intoNew ? newName : null, choices, defaultChoice: all || 'skip' });
    setProgress({ done: 0, total: plan.images.length + plan.videos.length });
    try {
      await applyImport(plan, (done, total) => setProgress({ done, total }));
      await reloadGallery();
      setReport(plan.report);
      s.toast(t('Import terminé : {i} image(s), {v} vidéo(s), {f} dossier(s).', { i: plan.report.images, v: plan.report.videos, f: plan.report.folders }), 'success');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  };

  const choiceButtons = (value: ConflictChoice | '' | undefined, set: (c: ConflictChoice) => void, field?: string) => (
    <div className="segmented conflict-choice" role="radiogroup" data-field={field}>
      {(
        [
          ['skip', t('Ignorer')],
          ['replace', t('Remplacer')],
          ['both', t('Garder les deux')],
        ] as [ConflictChoice, string][]
      ).map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} data-choice={v} onClick={() => set(v)}>
          {l}
        </button>
      ))}
    </div>
  );

  return (
    <Modal
      title={t('Importer une archive de galerie')}
      icon="upload"
      wide
      onClose={() => !progress && close()}
      footer={
        report ? (
          <button className="btn primary" onClick={close}>
            {t('Fermer')}
          </button>
        ) : (
          <>
            {parsed && undecided > 0 && <span className="hint grow" style={{ color: 'var(--warn)' }}>{t('{n} conflit(s) sans choix : ils seront ignorés.', { n: undecided })}</span>}
            <button className="btn" onClick={close} disabled={!!progress}>
              {t('Annuler')}
            </button>
            <button className="btn primary" disabled={!parsed || !!progress} onClick={run} data-action="import-start">
              <Icon name="upload" size={14} /> {t('Importer')}
            </button>
          </>
        )
      }
    >
      {report ? (
        <div data-field="import-report">
          <p style={{ marginTop: 0 }}>
            <strong>{t('Import terminé.')}</strong>
          </p>
          <ul className="report-list">
            <li>{t('{n} image(s) importée(s)', { n: report.images })}{report.replaced ? ` (${t('{n} remplacée(s)', { n: report.replaced })})` : ''}{report.kept ? ` (${t('{n} gardée(s) en double', { n: report.kept })})` : ''}</li>
            <li>{t('{n} vidéo(s) importée(s)', { n: report.videos })}</li>
            <li>{t('{n} dossier(s) créé(s), {m} fusionné(s) avec un dossier existant', { n: report.folders, m: report.mergedFolders })}</li>
            <li>{t('{n} élément(s) ignoré(s)', { n: report.skipped })}</li>
          </ul>
          {report.errors.length > 0 && (
            <div className="warn-text">
              <strong>{t('Erreurs :')}</strong>
              {report.errors.map((e, i) => (
                <div key={i}>{e}</div>
              ))}
            </div>
          )}
        </div>
      ) : progress ? (
        <Progress done={progress.done} total={progress.total} label={t('Import en cours… (annulé sans rien modifier en cas d’erreur)')} />
      ) : (
        <>
          <input ref={fileRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => (read(e.target.files?.[0]), (e.target.value = ''))} data-field="gallery-import-file" />
          <div
            className="skill-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              read(e.dataTransfer.files[0]);
            }}
          >
            <Icon name={busy ? 'loader' : 'upload'} size={22} className={busy ? 'spin' : ''} />
            <div>{t('Déposez ici une archive exportée par « Exporter la galerie », ou')}</div>
            <button className="btn small" onClick={() => fileRef.current?.click()} disabled={busy}>
              {t('Choisir un fichier .zip…')}
            </button>
          </div>
          {error && (
            <div className="error-box" style={{ marginTop: 12 }} data-field="import-error">
              <Icon name="alert" size={18} />
              <div>{error}</div>
            </div>
          )}
          {parsed && (
            <div style={{ marginTop: 12 }} data-field="import-preview">
              <p style={{ marginTop: 0 }}>
                {t('Archive du {d} (DACS {v}) : {i} image(s), {vi} vidéo(s), {f} dossier(s).', {
                  d: parsed.manifest.exportedAt ? new Date(parsed.manifest.exportedAt).toLocaleString() : '?',
                  v: parsed.manifest.dacsVersion || '?',
                  i: parsed.items.length,
                  vi: parsed.items.reduce((n, it) => n + (it.videos?.length || 0), 0) + parsed.orphanVideos.length,
                  f: parsed.folders.length,
                })}
              </p>
              <label className="row small" style={{ gap: 6 }}>
                <input type="checkbox" checked={intoNew} onChange={(e) => setIntoNew(e.target.checked)} style={{ accentColor: 'var(--accent)' }} data-field="import-into-new" />
                {t('Importer dans un nouveau dossier')}
              </label>
              {intoNew ? (
                <input className="input" style={{ marginTop: 6, maxWidth: 360 }} value={newName} onChange={(e) => setNewName(e.target.value)} aria-label={t('Nom du nouveau dossier')} />
              ) : (
                <div className="hint">{t('Les dossiers de même nom au même endroit sont fusionnés avec les vôtres.')}</div>
              )}
              {conflicts.length > 0 && (
                <>
                  <div className="conflict-banner" style={{ marginTop: 12 }} data-conflicts={conflicts.length}>
                    <Icon name="alert" size={16} />
                    <span className="grow">{t('{n} image(s) existent déjà (même identifiant). Appliquer à tous :', { n: conflicts.length })}</span>
                    {choiceButtons(all, (c) => (setAll(c), setChoices({})), 'conflict-all')}
                  </div>
                  <div className="conflict-list">
                    {conflicts.slice(0, 200).map((c) => (
                      <div key={c.id} className="conflict-row">
                        <span className="grow ellipsis small">{c.name || c.prompt?.slice(0, 70) || c.id}</span>
                        {choiceButtons(choices[c.id] || all, (v) => setChoices((x) => ({ ...x, [c.id]: v })))}
                      </div>
                    ))}
                    {conflicts.length > 200 && <div className="hint">{t('… et {n} autre(s) : le choix « Appliquer à tous » s’applique.', { n: conflicts.length - 200 })}</div>}
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

/** Fenêtres globales de la galerie (rendues une seule fois dans l'application). */
export function GalleryTransferHost() {
  const exportScope = useGalleryUi((s) => s.exportScope);
  const importOpen = useGalleryUi((s) => s.importOpen);
  return (
    <>
      {exportScope && <GalleryExportModal key={JSON.stringify(exportScope)} />}
      {importOpen && <GalleryImportModal />}
    </>
  );
}

/** Dossier choisi dans la fenêtre d'export (réutilisé ailleurs si besoin). */
export type { ExportScope };
