/**
 * Album BD : assemble des planches (images déjà composées, issues de la galerie) dans un ordre
 * choisi, avec un titre, puis les exporte en un PDF (une planche = une page). Les planches sont
 * ajoutées depuis la Galerie (sélection multiple → « Album BD ») ; cette vue ne fait qu'ordonner,
 * retirer et exporter — elle ne supprime jamais rien de la galerie elle-même.
 */
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { GalleryThumb } from '../components/gallery/GalleryThumb';
import { SettingRow, Slider, Switch } from '../components/ui';
import { useT } from '../i18n';
import { exportBdAlbumPdf } from '../lib/docExport/imagesPdf';
import { fullDataUrl } from '../lib/thumbs';
import { slug } from '../lib/util';
import type { PageNumberPosition, PageNumberSettings } from '../store/defaults';
import { describeError, useStore } from '../store/store';

export function AlbumBdView() {
  const t = useT();
  const s = useStore();
  const album = s.settings.bdAlbum;
  const [exporting, setExporting] = useState(false);
  const dragIndex = useRef<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  // Planches encore présentes dans la galerie, dans l'ordre enregistré. Une planche supprimée de
  // la galerie entre-temps est tranquillement retirée de l'album ici (jamais l'inverse).
  const items = album.imageIds.map((id) => s.gallery.find((g) => g.id === id)).filter((g): g is (typeof s.gallery)[number] => !!g);
  useEffect(() => {
    if (items.length !== album.imageIds.length) {
      const valid = items.map((g) => g.id);
      s.updateSettings((st) => void (st.bdAlbum.imageIds = valid));
    }
  }, [items.length, album.imageIds.length]);

  const setTitle = (v: string) => s.updateSettings((st) => void (st.bdAlbum.title = v));
  const pn = album.pageNumbers;
  const setPN = <K extends keyof PageNumberSettings>(k: K, v: PageNumberSettings[K]) => s.updateSettings((st) => void (st.bdAlbum.pageNumbers[k] = v));
  const removeItem = (id: string) => s.updateSettings((st) => void (st.bdAlbum.imageIds = st.bdAlbum.imageIds.filter((x) => x !== id)));
  const move = (from: number, to: number) => {
    if (from === to) return;
    s.updateSettings((st) => {
      const arr = st.bdAlbum.imageIds;
      const [moved] = arr.splice(from, 1);
      arr.splice(to, 0, moved);
    });
  };

  async function clearAlbum() {
    if (!(await s.confirm(t("Vider l'Album BD ? Les planches resteront dans la galerie."), true))) return;
    s.updateSettings((st) => {
      st.bdAlbum.title = '';
      st.bdAlbum.imageIds = [];
    });
  }

  async function exportPdf() {
    if (!items.length || exporting) return;
    setExporting(true);
    try {
      const resolved = await Promise.all(items.map((g) => fullDataUrl(g.dataUrl)));
      const ok = resolved.filter((d): d is string => !!d);
      if (!ok.length) {
        s.toast(t('Aucune planche lisible : les fichiers semblent introuvables.'), 'error');
        return;
      }
      const filename = `${slug(album.title || 'Album BD')}.pdf`;
      const { exported, skipped } = await exportBdAlbumPdf(ok, album.title, filename, pn);
      if (skipped) s.toast(t('{n} planche(s) illisible(s) ignorée(s).', { n: skipped }), 'info');
      s.toast(t('PDF exporté : {n} planche(s).', { n: exported }), 'success');
    } catch (e) {
      s.toast(describeError(e), 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="main-col">
      <header className="header bordered">
        {!s.sidebarOpen && (
          <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
            <Icon name="sidebar" />
          </button>
        )}
        <Icon name="book" />
        <span className="header-title">{t('Album BD')}</span>
        <span className="header-spacer" />
        <span className="muted small">{t('{n} planche(s)', { n: items.length })}</span>
      </header>
      <div className="albumbd-view">
        <p className="hint">{t("Montage de planches BD — assemble tes images dans l'ordre de lecture, puis exporte-les en un PDF (une planche par page).")}</p>
        <div className="field">
          <label>{t('Titre')}</label>
          <input className="input" value={album.title} onChange={(e) => setTitle(e.target.value)} placeholder={t('Ex. Les Aventures de Léo')} />
          <div className="hint">{t('Repris dans le nom du fichier PDF exporté.')}</div>
        </div>

        <div className="section-title">{t('Numéro de page')}</div>
        <SettingRow label={t('Afficher le numéro de page')} desc={t('Incruste « n / total » sur chaque planche exportée.')}>
          <Switch checked={pn.enabled} onChange={(v) => setPN('enabled', v)} />
        </SettingRow>
        {pn.enabled && (
          <>
            <SettingRow label={t('Position')}>
              <select className="select" value={pn.position} onChange={(e) => setPN('position', e.target.value as PageNumberPosition)}>
                <option value="bottom-center">{t('Bas, centré')}</option>
                <option value="bottom-left">{t('Bas, à gauche')}</option>
                <option value="bottom-right">{t('Bas, à droite')}</option>
                <option value="top-center">{t('Haut, centré')}</option>
                <option value="top-left">{t('Haut, à gauche')}</option>
                <option value="top-right">{t('Haut, à droite')}</option>
              </select>
            </SettingRow>
            <SettingRow label={t('Taille')}>
              <Slider value={pn.size} onChange={(v) => setPN('size', v)} min={6} max={24} />
            </SettingRow>
            <SettingRow label={t('Gras')}>
              <Switch checked={pn.bold} onChange={(v) => setPN('bold', v)} />
            </SettingRow>
            <SettingRow label={t('Couleur du texte')}>
              <input type="color" value={pn.color} onChange={(e) => setPN('color', e.target.value)} style={{ width: 30, height: 26, border: 'none', background: 'none', cursor: 'pointer' }} aria-label={t('Couleur du texte')} />
            </SettingRow>
            <SettingRow label={t('Fond visible')} desc={t('Un petit fond derrière le numéro, pour rester lisible sur une image claire ou chargée.')}>
              <Switch checked={pn.background} onChange={(v) => setPN('background', v)} />
            </SettingRow>
            {pn.background && (
              <SettingRow label={t('Couleur du fond')}>
                <input type="color" value={pn.bgColor} onChange={(e) => setPN('bgColor', e.target.value)} style={{ width: 30, height: 26, border: 'none', background: 'none', cursor: 'pointer' }} aria-label={t('Couleur du fond')} />
              </SettingRow>
            )}
          </>
        )}

        {items.length === 0 ? (
          <div className="empty-state">
            <div className="big">📖</div>
            <h3>{t('Album vide')}</h3>
            <p>{t("Depuis la Galerie, sélectionne des planches puis « Album BD » dans la barre d'actions.")}</p>
            <button className="btn" onClick={() => s.setView('image')}>
              <Icon name="image" size={16} /> {t('Aller à la Galerie')}
            </button>
          </div>
        ) : (
          <>
            <div className="albumbd-list" role="list">
              {items.map((g, i) => (
                <div
                  key={g.id}
                  role="listitem"
                  className={`albumbd-item ${overIndex === i ? 'drop' : ''}`}
                  draggable
                  onDragStart={() => (dragIndex.current = i)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverIndex(i);
                  }}
                  onDragLeave={() => setOverIndex((cur) => (cur === i ? null : cur))}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragIndex.current;
                    dragIndex.current = null;
                    setOverIndex(null);
                    if (from !== null) move(from, i);
                  }}
                >
                  <Icon name="grip" size={14} className="albumbd-handle" />
                  <span className="albumbd-index">{i + 1}</span>
                  <GalleryThumb src={g.dataUrl} alt={g.name || g.prompt} className="albumbd-thumb" />
                  <span className="albumbd-name">{g.name || g.prompt || t('Sans titre')}</span>
                  <button className="icon-btn sm" title={t("Retirer de l'album")} onClick={() => removeItem(g.id)}>
                    <Icon name="x" size={14} />
                  </button>
                </div>
              ))}
            </div>
            <div className="row" style={{ marginTop: 16 }}>
              <button className="btn primary" disabled={exporting} onClick={exportPdf}>
                {exporting ? <Icon name="loader" size={16} className="spin" /> : <Icon name="download" size={16} />} {t('Exporter en PDF')}
              </button>
              <button className="btn ghost" onClick={clearAlbum}>
                <Icon name="trash" size={14} /> {t("Vider l'album")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
