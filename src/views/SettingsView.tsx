/** Vue Réglages : navigation par onglets (tous les réglages sont découvrables ici). */
import { Icon } from '../components/Icon';
import { useT } from '../i18n';
import { APP_VERSION } from '../lib/version';
import { useStore, type SettingsTab } from '../store/store';
import { AdvancedTab, AppearanceTab, BehaviorTab, DataTab, SecurityTab, VoiceTab } from './settings/GeneralTabs';
import { ModelsTab, PromptsTab, RefLibraryTab, ToolsTab } from './settings/LibraryTabs';
import { ProvidersTab } from './settings/ProvidersTab';
import { AboutTab } from './settings/AboutTab';
import { APP_NAME } from '../config/app-info';

const TABS: { id: SettingsTab; label: string; icon: string }[] = [
  { id: 'providers', label: 'Fournisseurs', icon: 'plug' },
  { id: 'models', label: 'Modèles & paramètres', icon: 'sliders' },
  { id: 'prompts', label: 'Prompts & personas', icon: 'book' },
  { id: 'reflib', label: 'Bibliothèque de référence', icon: 'tag' },
  { id: 'tools', label: 'Outils', icon: 'wrench' },
  { id: 'appearance', label: 'Apparence', icon: 'palette' },
  { id: 'behavior', label: 'Comportement', icon: 'keyboard' },
  { id: 'voice', label: 'Voix', icon: 'mic' },
  { id: 'security', label: 'Sécurité', icon: 'lock' },
  { id: 'data', label: 'Données', icon: 'database' },
  { id: 'advanced', label: 'Avancé', icon: 'terminal' },
  { id: 'about', label: 'À propos', icon: 'info' },
];

export function SettingsView() {
  const t = useT();
  const s = useStore();
  const tab = s.settingsTab;
  return (
    <div className="main-col">
      <header className="header bordered">
        {!s.sidebarOpen && (
          <button className="icon-btn" onClick={() => s.set({ sidebarOpen: true })} aria-label={t('Afficher la barre latérale')}>
            <Icon name="sidebar" />
          </button>
        )}
        <Icon name="settings" />
        <span className="header-title">{t('Réglages')}</span>
        <span className="badge" title={t('Version de DACS')}>{APP_NAME} v{APP_VERSION}</span>
        <span className="header-spacer" />
        <button className="btn small" onClick={() => s.set({ wizardOpen: true })} data-action="open-wizard">
          <Icon name="wand" size={14} /> <span className="hide-mobile">{t('Assistant de configuration')}</span>
        </button>
        <button className="btn small ghost" onClick={() => s.setView('chat')}>
          <Icon name="x" size={14} /> {t('Fermer')}
        </button>
      </header>
      <div className="settings">
        <nav className="settings-nav" aria-label={t('Sections des réglages')}>
          {TABS.map((x) => (
            <button key={x.id} className={`nav-item ${tab === x.id ? 'on' : ''}`} onClick={() => s.set({ settingsTab: x.id })} data-tab={x.id}>
              <Icon name={x.icon} size={17} /> {t(x.label)}
            </button>
          ))}
        </nav>
        <div className="settings-body">
          {tab === 'providers' && <ProvidersTab />}
          {tab === 'models' && <ModelsTab />}
          {tab === 'prompts' && <PromptsTab />}
          {tab === 'reflib' && <RefLibraryTab />}
          {tab === 'tools' && <ToolsTab />}
          {tab === 'appearance' && <AppearanceTab />}
          {tab === 'behavior' && <BehaviorTab />}
          {tab === 'voice' && <VoiceTab />}
          {tab === 'security' && <SecurityTab />}
          {tab === 'data' && <DataTab />}
          {tab === 'advanced' && <AdvancedTab />}
          {tab === 'about' && <AboutTab />}
        </div>
      </div>
    </div>
  );
}
