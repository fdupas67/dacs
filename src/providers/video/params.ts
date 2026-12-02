/**
 * Prépare les options d'une génération vidéo (sur le modèle de prepareImageParams) : les ids
 * enregistrés deviennent les images de référence (objets RefImage avec leur dataUrl, résolus dans
 * la bibliothèque useStore.getState().refImages au moment de la génération), l'image source et le
 * workflow ComfyUI choisis.
 */
import { useStore } from '../../store/store';
import type { ComfyWorkflow } from '../images/comfyWorkflow';
import type { GalleryImage, RefImage, VideoParams } from '../types';

/** Nombre maximal d'images de référence pour une vidéo. */
export const MAX_VIDEO_REFS = 10;

export async function prepareVideoParams(
  vp: VideoParams,
  gallery: GalleryImage[],
  workflows: ComfyWorkflow[],
  /** Bibliothèque des images de référence ; par défaut celle du magasin, lue à l'instant de la génération. */
  refImages: Record<string, RefImage> = useStore.getState().refImages,
  /** Relit l'image complète d'une entrée de galerie (data URL), ou null si le fichier manque. */
  loadFull: (src: string) => Promise<string | null> = async (src) => src,
): Promise<VideoParams> {
  const g = gallery.find((x) => x.id === vp.sourceImageId);
  const dataUrl = g ? await loadFull(g.dataUrl) : null;
  return {
    ...vp,
    duration: Math.min(30, Math.max(2, Math.round(vp.duration))),
    refImages: (vp.refImageIds || [])
      .slice(0, MAX_VIDEO_REFS)
      .map((id) => refImages[id])
      .filter((r): r is RefImage => !!r && !!r.dataUrl),
    sourceImage: g && dataUrl ? { id: g.id, name: g.name || g.prompt.slice(0, 40) || 'source', dataUrl, createdAt: g.createdAt } : undefined,
    workflow: vp.workflowId ? workflows.find((w) => w.id === vp.workflowId) : undefined,
  };
}
