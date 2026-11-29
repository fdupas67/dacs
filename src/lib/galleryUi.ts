/** État d'interface partagé de la galerie (fenêtres d'export / d'import ouvertes de n'importe où). */
import { create } from 'zustand';
import type { ExportScope } from './galleryArchive';

interface GalleryUi {
  exportScope: ExportScope | null;
  importOpen: boolean;
  openExport: (scope?: ExportScope) => void;
  closeExport: () => void;
  setImportOpen: (v: boolean) => void;
}

export const useGalleryUi = create<GalleryUi>((set) => ({
  exportScope: null,
  importOpen: false,
  openExport: (scope = { kind: 'all' }) => set({ exportScope: scope }),
  closeExport: () => set({ exportScope: null }),
  setImportOpen: (v) => set({ importOpen: v }),
}));
