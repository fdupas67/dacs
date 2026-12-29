/**
 * Notion de « Projet » : regroupe la production visuelle d'un film (galerie, vidéos, dossiers
 * et images de référence) sous un même espace. Additif et rétrocompatible : une entité sans
 * `projectId` appartient au projet « Général » (l'existant migré), sans réécriture de masse.
 *
 * Les images de référence peuvent en plus être « Communes » : visibles dans tous les projets
 * (styles, logos, personnages récurrents).
 */
import type { Project } from '../providers/types';

/** Projet par défaut, toujours présent et non supprimable : accueille tout l'existant. */
export const GENERAL_PROJECT_ID = 'general';
/** Pseudo-projet des références partagées entre tous les projets. */
export const COMMON_REFS_ID = 'common';

/** Projet effectif d'une entité : `projectId` ou, à défaut, « Général ». */
export function projectOf(projectId?: string | null): string {
  return projectId || GENERAL_PROJECT_ID;
}

/** Une image de référence est-elle visible dans le projet donné (son projet ou Communes) ? */
export function refVisibleIn(refProjectId: string | undefined | null, activeProjectId: string): boolean {
  if (refProjectId === COMMON_REFS_ID) return true;
  return projectOf(refProjectId) === activeProjectId;
}

/** Le projet Général par défaut (créé dans defaultSettings et jamais supprimé). */
export function generalProject(): Project {
  return { id: GENERAL_PROJECT_ID, name: 'Général', createdAt: Date.now() };
}

/** Projets listés pour l'UI : Général toujours en tête, puis les autres par ordre de création. */
export function sortedProjects(projects: Project[]): Project[] {
  const general = projects.find((p) => p.id === GENERAL_PROJECT_ID);
  const others = projects.filter((p) => p.id !== GENERAL_PROJECT_ID).sort((a, b) => a.createdAt - b.createdAt);
  return general ? [general, ...others] : others;
}
