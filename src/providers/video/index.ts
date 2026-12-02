/**
 * Adaptateurs vidéo disponibles. L'adaptateur « wan-api » sera ajouté plus tard.
 */
import type { VideoAdapter, VideoAdapterType } from '../types';
import { comfyVideoAdapter } from './comfyVideo';
import { mockVideoAdapter } from './mockVideo';

export const videoAdapters: Partial<Record<VideoAdapterType, VideoAdapter>> = {
  'mock-video': mockVideoAdapter,
  'comfyui-video': comfyVideoAdapter,
};
