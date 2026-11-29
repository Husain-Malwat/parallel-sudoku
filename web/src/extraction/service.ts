import { AppError } from '../shared/errors';
import type { LoadedImage } from './image';
import { PIPELINES } from './registry';
import type { ExtractionPipeline, ExtractionResult, Progress, Quad } from './types';

const loaded = new Map<string, Promise<ExtractionPipeline>>();

function getPipeline(id: string): Promise<ExtractionPipeline> {
  const entry = PIPELINES.find((p) => p.meta.id === id);
  if (!entry) return Promise.reject(new Error(`Unknown pipeline “${id}”`));
  if (!loaded.has(id)) {
    const p = entry.load().catch((cause) => {
      // Usually a stale deploy or lost connection while fetching the code chunk.
      throw new AppError('engine-load', 'Couldn’t load the photo reader. Reload the page and try again.', { cause });
    });
    p.catch(() => loaded.delete(id));
    loaded.set(id, p);
  }
  return loaded.get(id)!;
}

/** Start loading a pipeline's engines in the background. */
export async function preparePipeline(id: string, onProgress?: Progress): Promise<void> {
  const p = await getPipeline(id);
  await p.prepare?.(onProgress);
}

/** Run a pipeline and reject any malformed result before the UI sees it. */
export async function extractSudoku(
  id: string,
  image: LoadedImage,
  opts: { corners?: Quad } = {},
  onProgress?: Progress,
): Promise<ExtractionResult> {
  const pipeline = await getPipeline(id);
  // Plain copy: UI state may be a reactive proxy, which can't be posted to a worker.
  const corners = opts.corners?.map((p) => ({ x: +p.x, y: +p.y })) as Quad | undefined;
  let result: ExtractionResult;
  try {
    result = await pipeline.extract(image.getImageData(), { corners }, onProgress);
  } catch (cause) {
    if (cause instanceof AppError) throw cause;
    throw new AppError('unknown', 'Something went wrong while reading the photo.', { cause });
  }
  const problem = checkResult(result, image.width, image.height);
  if (problem) {
    throw new AppError('malformed-result', 'The photo reader returned unexpected data.', {
      cause: new Error(`Pipeline "${id}" returned malformed result: ${problem}`),
    });
  }
  return result;
}

function checkResult(r: ExtractionResult, width: number, height: number): string | null {
  if (!r || (r.status !== 'ok' && r.status !== 'grid-not-found')) return 'status';
  if (!Array.isArray(r.readings) || r.readings.length !== 81) return 'readings length';
  for (const c of r.readings) {
    if (!Number.isInteger(c?.value) || c.value < 0 || c.value > 9) return 'cell value';
    if (!Number.isFinite(c.confidence) || c.confidence < 0 || c.confidence > 1) return 'confidence';
    if (!['empty', 'digit', 'uncertain'].includes(c.kind)) return 'cell kind';
  }
  if (r.corners !== null) {
    if (!Array.isArray(r.corners) || r.corners.length !== 4) return 'corners';
    for (const p of r.corners) {
      if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) return 'corner value';
      if (p.x < -2 || p.y < -2 || p.x > width + 2 || p.y > height + 2) return 'corner outside image';
    }
  }
  return null;
}
