/** Regroupe les adaptateurs d'images. */
import type { ImageAdapter, ImageAdapterType } from '../types';
import { fluxAdapter, imagenAdapter } from './cloudImages';
import { geminiImageAdapter } from './geminiImage';
import { mockImageAdapter } from './mockImage';
import { openaiImagesAdapter } from './openaiImages';
import { a1111Adapter, comfyAdapter } from './stableDiffusion';

export const cloudImages: Record<ImageAdapterType, ImageAdapter> = {
  'openai-images': openaiImagesAdapter,
  a1111: a1111Adapter,
  comfyui: comfyAdapter,
  'flux-bfl': fluxAdapter,
  imagen: imagenAdapter,
  'gemini-image': geminiImageAdapter,
  'mock-image': mockImageAdapter,
};
