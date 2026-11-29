import type { ExtractionPipeline, PipelineMeta } from './types';

export interface PipelineEntry {
  meta: PipelineMeta;
  /** Loaded lazily so heavy engines never land in the main bundle. */
  load: () => Promise<ExtractionPipeline>;
}

/** Every available image → grid pipeline. To add one: a file + an entry here. */
export const PIPELINES: PipelineEntry[] = [
  {
    meta: {
      id: 'opencv-tesseract',
      name: 'OpenCV + Tesseract',
      description: 'Finds the grid with OpenCV, verifies the 9×9 lines, reads digits with Tesseract OCR.',
    },
    load: () => import('./opencv-tesseract').then((m) => m.opencvTesseract),
  },
];

export const PIPELINE_METAS = PIPELINES.map((p) => p.meta);
export const DEFAULT_PIPELINE = PIPELINES[0].meta.id;
