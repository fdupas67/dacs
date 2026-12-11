/**
 * Racine de l'application : applique le thème, gère les raccourcis clavier, charge les données
 * locales, détecte Ollama au premier lancement et affiche la vue active.
 */
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { GlobalDialogs } from './components/ui';
import { Icon } from './components/Icon';
import { LockScreen } from './components/LockScreen';
import { getPinLock } from './lib/pinLock';
import { tr } from './i18n';
import { applyTheme, resolveThemeMode } from './lib/themes';
import { copyText } from './lib/util';
import { ThemeDecor } from './components/ThemeDecor';
import { ThemeMusic } from './components/ThemeMusic';
import { clampChatWidth } from './store/defaults';
import { stopGeneration } from './store/engine';
import { FIRST_LAUNCH, hydrate, useStore } from './store/store';
import { ChatView } from './views/ChatView';
import { GalleryTransferHost } from './components/gallery/GalleryTransfer';
import { StorageGuard } from './components/gallery/StorageMeter';
import { OnboardingTour } from './help/OnboardingTour';
// Vues secondaires chargées à la demande (pas au premier chargement) : chacune devient son propre
// fichier JS, téléchargé seulement la première fois que la vue est ouverte. Seul ChatView (la vue
// de départ) reste chargé d'emblée — tout le reste allège le bundle initial.
const CompareView = lazy(() => import('./views/CompareView').then((m) => ({ default: m.CompareView })));
const ImageView = lazy(() => import('./views/ImageView').then((m) => ({ default: m.ImageView })));
const VideoView = lazy(() => import('./views/VideoView').then((m) => ({ default: m.VideoView })));
const PromptStudioView = lazy(() => import('./views/PromptStudioView').then((m) => ({ default: m.PromptStudioView })));
const SkillsView = lazy(() => import('./views/SkillsView').then((m) => ({ default: m.SkillsView })));
const AlbumBdView = lazy(() => import('./views/AlbumBdView').then((m) => ({ default: m.AlbumBdView })));
const StoryboardView = lazy(() => import('./views/StoryboardView').then((m) => ({ default: m.StoryboardView })));
const HelpView = lazy(() => import('./views/HelpView').then((m) => ({ default: m.HelpView })));
const SettingsView = lazy(() => import('./views/SettingsView').then((m) => ({ default: m.SettingsView })));
const SetupWizard = lazy(() => import('./components/SetupWizard').then((m) => ({ default: m.SetupWizard })));

/** Repli affiché le temps que le code d'une vue secondaire se télécharge (quasi instantané une fois en cache). */
function ViewLoading() {
  return (
    <div className="view-loading" aria-hidden="true">
      <Icon name="loader" size={22} className="spin" />
    </div>
  );
}

/** Applique thème et variables d'apparence sur <html>. */
function useAppearance() {
  const a = useStore((s) => s.settings.appearance);
  const lang = useStore((s) => s.settings.behavior.language);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const theme = resolveThemeMode(a.theme, mq.matches);
      const root = document.documentElement;
      root.dataset.theme = theme;
      root.style.setProperty('--font-size', a.fontSize + 'px');
      root.style.setProperty('--chat-width', clampChatWidth(a.chatWidth) + 'px');
      root.style.setProperty('--font-code', a.codeFont);
      // Thème décoratif (couleurs, polices, rayons, décorations) ; « Classique » garde l'accent et la police choisis
      applyTheme(root, { themeId: a.decorTheme, mode: theme, decorations: a.decorations, accent: a.accent, uiFont: a.uiFont });
      root.lang = lang;
    };
    apply();
    mq.addEventListener('change', apply);
    // En mode « auto », on revérifie l'heure toutes les minutes pour basculer jour/nuit sans recharger la page.
    const interval = a.theme === 'auto' ? window.setInterval(apply, 60_000) : undefined;
    return () => {
      mq.removeEventListener('change', apply);
      if (interval) window.clearInterval(interval);
    };
  }, [a, lang]);
}

/** Raccourcis clavier globaux (liste dans Réglages > Avancé). */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName);
      if (e.key === 'Escape' && s.activeId && s.streaming[s.activeId] && !document.querySelector('.modal-backdrop')) {
        stopGeneration(s.activeId);
        return;
      }
      if (!mod && e.key === '/' && !typing) {
        e.preventDefault();
        if (s.view !== 'chat') s.setView('chat');
        setTimeout(() => window.dispatchEvent(new Event('studio:focus-composer')), 30);
        return;
      }
      if (!mod) return;
      if (e.shiftKey && k === 'o') {
        e.preventDefault();
        s.newConversation();
      } else if (!e.shiftKey && k === 'k') {
        e.preventDefault();
        s.set({ sidebarOpen: true, searchFocus: Date.now() });
      } else if (!e.shiftKey && k === 'm') {
        e.preventDefault();
        s.setView('chat');
        s.set({ modelPickerFor: 'conversation' });
      } else if (!e.shiftKey && k === 'b') {
        e.preventDefault();
        s.set({ sidebarOpen: !s.sidebarOpen });
      } else if (e.shiftKey && k === 'p') {
        e.preventDefault();
        s.set({ paramsOpen: !s.paramsOpen, view: 'chat' });
      } else if (!e.shiftKey && e.key === ',') {
        e.preventDefault();
        s.setView('settings');
      } else if (e.shiftKey && k === 'i') {
        e.preventDefault();
        s.setView('image');
      } else if (e.shiftKey && k === 'd') {
        e.preventDefault();
        s.updateSettings((st) => void (st.advanced.debug = !st.advanced.debug));
        s.toast(tr('Mode debug') + ' : ' + (useStore.getState().settings.advanced.debug ? 'ON' : 'OFF'));
      } else if (e.shiftKey && k === 'c') {
        const c = s.activeId ? s.conversations[s.activeId] : null;
        const last = c?.messages.filter((m) => m.role === 'assistant' && m.content).pop();
        if (last) {
          e.preventDefault();
          copyText(last.content).then(() => s.toast(tr('Dernière réponse copiée'), 'success'));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Ferme la barre latérale en passant en largeur mobile, la rouvre en revenant sur grand écran. */
function useResponsiveSidebar() {
  useEffect(() => {
    let wasMobile = window.innerWidth <= 900;
    const onResize = () => {
      const mobile = window.innerWidth <= 900;
      if (mobile !== wasMobile) useStore.setState({ sidebarOpen: !mobile });
      wasMobile = mobile;
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
}

/**
 * Synchronise la vue avec l'adresse (#/chat, #/image, #/video, #/compare, #/settings/<onglet>) :
 * liens directs et bouton « Précédent » du navigateur.
 */
const VIEWS = ['chat', 'image', 'video', 'studio', 'skills', 'bdalbum', 'storyboard', 'compare', 'settings', 'help'] as const;
/** Adresses en français pour certaines vues (#/aide → aide). */
const HASH_ALIAS: Record<string, (typeof VIEWS)[number]> = { aide: 'help', albumbd: 'bdalbum' };
const HASH_OF: Partial<Record<(typeof VIEWS)[number], string>> = { help: 'aide', bdalbum: 'albumbd' };
const TABS = ['providers', 'models', 'prompts', 'tools', 'appearance', 'behavior', 'data', 'advanced'] as const;
function useHashRoute() {
  useEffect(() => {
    const read = () => {
      const [raw, tab] = location.hash.replace(/^#\/?/, '').split('/');
      const v = HASH_ALIAS[raw] || raw;
      if ((VIEWS as readonly string[]).includes(v)) {
        const st = useStore.getState();
        const settingsTab = (TABS as readonly string[]).includes(tab) ? (tab as (typeof TABS)[number]) : st.settingsTab;
        if (st.view !== v || st.settingsTab !== settingsTab) useStore.setState({ view: v as (typeof VIEWS)[number], settingsTab });
      }
    };
    read();
    window.addEventListener('hashchange', read);
    const unsub = useStore.subscribe((s, prev) => {
      if (s.view === prev.view && s.settingsTab === prev.settingsTab) return;
      // #/aide/<article> : on garde l'article demandé dans l'adresse
      if (s.view === 'help' && /^#\/aide(\/|$)/.test(location.hash)) return;
      const h = s.view === 'settings' ? `#/settings/${s.settingsTab}` : `#/${HASH_OF[s.view as (typeof VIEWS)[number]] || s.view}`;
      if (location.hash !== h) history.pushState(null, '', h);
    });
    return () => {
      window.removeEventListener('hashchange', read);
      unsub();
    };
  }, []);
}

export default function App() {
  useAppearance();
  useShortcuts();
  useResponsiveSidebar();
  useHashRoute();
  const view = useStore((s) => s.view);
  const loaded = useStore((s) => s.loaded);
  const wizardOpen = useStore((s) => s.wizardOpen);

  // Verrou PIN (Réglages > Sécurité) : verrouillé au lancement si configuré, et re-verrouillé
  // après un passage en arrière-plan plus long que le délai choisi (0 = immédiat). Volontairement
  // indépendant du store Zustand (donc des exports/sauvegardes) — voir src/lib/pinLock.ts.
  const [locked, setLocked] = useState(() => getPinLock().enabled);
  const hiddenAtRef = useRef<number | null>(null);
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        return;
      }
      const hiddenAt = hiddenAtRef.current;
      hiddenAtRef.current = null;
      if (hiddenAt == null) return;
      const pl = getPinLock();
      if (!pl.enabled) return;
      const elapsedMs = Date.now() - hiddenAt;
      if (elapsedMs >= pl.autoLockMinutes * 60000) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    hydrate().then(() => {
      const s = useStore.getState();
      // Charge les modèles démo, puis tente de détecter Ollama en silence
      for (const p of s.settings.providers) if (p.category === 'demo' && p.enabled && !p.models.length) s.refreshModels(p.id, true).catch(() => {});
      if (s.settings.behavior.newChatOnStart) s.newConversation();
      else {
        const last = Object.values(s.conversations).sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (last && window.innerWidth > 640) useStore.setState({ activeId: last.id });
      }
      const ollama = s.settings.providers.find((p) => p.preset === 'ollama' && p.enabled);
      if (ollama) {
        s.refreshModels(ollama.id, true)
          .then(() => {
            const n = useStore.getState().settings.providers.find((p) => p.id === ollama.id)?.models.length || 0;
            // (pas de notification si l'assistant de configuration est ouvert : il affiche déjà les modèles)
            if (!s.settings.onboarded && n && !useStore.getState().wizardOpen) s.toast(tr('Ollama détecté : {n} modèle(s) local(aux) disponible(s) dans le sélecteur.', { n }), 'success');
          })
          .catch(() => {});
      }
      if (!s.settings.onboarded) s.updateSettings((st) => void (st.onboarded = true));
      // Premier lancement (aucune configuration enregistrée) : assistant de configuration pas à pas
      if (FIRST_LAUNCH && !s.settings.setupWizardDone) useStore.setState({ wizardOpen: true });
    });
  }, []);

  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        <ThemeDecor />
        <ThemeMusic />
        {!loaded ? null : view === 'chat' ? (
          <ChatView />
        ) : (
          <Suspense fallback={<ViewLoading />}>
            {view === 'image' ? <ImageView /> : view === 'video' ? <VideoView /> : view === 'studio' ? <PromptStudioView /> : view === 'skills' ? <SkillsView /> : view === 'bdalbum' ? <AlbumBdView /> : view === 'storyboard' ? <StoryboardView /> : view === 'compare' ? <CompareView /> : view === 'help' ? <HelpView /> : <SettingsView />}
          </Suspense>
        )}
      </main>
      {loaded && wizardOpen && (
        <Suspense fallback={null}>
          <SetupWizard />
        </Suspense>
      )}
      <OnboardingTour />
      <GalleryTransferHost />
      <StorageGuard />
      <GlobalDialogs />
    </div>
  );
}
