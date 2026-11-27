/** Raccourcis clavier (affichés dans Réglages > Avancé et gérés dans App.tsx). */
import { modKey } from './util';

export const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: `${modKey}+⇧+O`, label: 'Nouvelle conversation' },
  { keys: `${modKey}+K`, label: 'Rechercher dans les conversations' },
  { keys: `${modKey}+M`, label: 'Changer de modèle' },
  { keys: `${modKey}+B`, label: 'Afficher / masquer la barre latérale' },
  { keys: `${modKey}+⇧+P`, label: 'Afficher / masquer les paramètres' },
  { keys: `${modKey}+,`, label: 'Ouvrir les réglages' },
  { keys: `${modKey}+⇧+I`, label: 'Ouvrir le panneau Image' },
  { keys: `${modKey}+⇧+C`, label: 'Copier la dernière réponse' },
  { keys: `${modKey}+⇧+D`, label: 'Basculer le mode debug' },
  { keys: '/', label: 'Ouvrir le champ de saisie' },
  { keys: 'Échap', label: 'Arrêter la génération / fermer' },
  { keys: '/ (dans la saisie)', label: 'Bibliothèque de prompts' },
  { keys: 'Entrée / Maj+Entrée', label: 'Envoyer ou nouvelle ligne (selon Comportement)' },
];
