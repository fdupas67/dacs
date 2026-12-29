/**
 * Sélecteur de projet actif (barre latérale) : change le projet qui filtre la galerie, les vidéos
 * et les références, et qui reçoit les nouveaux éléments. Permet de créer, renommer et supprimer
 * un projet. « Général » est toujours présent et ne peut pas être supprimé.
 */
import { useT } from '../i18n';
import { GENERAL_PROJECT_ID, sortedProjects } from '../lib/projects';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { MenuButton, type MenuItem } from './ui';

export function ProjectSelector() {
  const t = useT();
  const s = useStore();
  const projects = sortedProjects(s.settings.projects);
  const active = s.settings.activeProjectId;
  const current = projects.find((p) => p.id === active);
  const isGeneral = active === GENERAL_PROJECT_ID;

  const create = async () => {
    const name = (await s.ask(t('Nom du nouveau projet')))?.trim();
    if (name) s.addProject(name);
  };
  const rename = async () => {
    const name = (await s.ask(t('Renommer le projet'), current?.name))?.trim();
    if (name) s.renameProject(active, name);
  };
  const remove = async () => {
    if (isGeneral) return;
    const ok = await s.confirm(t('Supprimer le projet « {n} » ? Son contenu (galerie, vidéos, dossiers, références) sera rattaché au projet « Général ».', { n: current?.name || '' }), true);
    if (ok) await s.deleteProject(active);
  };

  const menu: MenuItem[] = [
    { label: t('Nouveau projet…'), icon: 'plus', onClick: create },
    { label: t('Renommer ce projet…'), icon: 'edit', onClick: rename },
    { label: t('Supprimer ce projet'), icon: 'trash', onClick: remove, disabled: isGeneral },
  ];

  return (
    <div className="project-selector row" style={{ gap: 6, alignItems: 'center', padding: '0 2px 6px' }}>
      <Icon name="folder" size={15} />
      <select className="select grow" value={active} onChange={(e) => s.setActiveProject(e.target.value)} aria-label={t('Projet actif')} title={t('Projet actif')}>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <MenuButton className="icon-btn" items={menu} title={t('Gérer les projets')} align="right">
        <Icon name="more" size={16} />
      </MenuButton>
    </div>
  );
}
