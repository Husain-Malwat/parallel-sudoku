/**
 * Pipeline: OpenCV (locate → warp → grid lines → cells, in a worker)
 *         → Tesseract (digits) → conflict repair.
 */
import { AppError } from '../shared/errors';
import { WorkerClient } from '../shared/rpc';
import type { CvResult } from './cv-types';
import { initOcr, recognizeTiles } from './ocr';
import { repairConflicts } from './repair';
import type { CellReading, ExtractionPipeline } from './types';

const cv = new WorkerClient('opencv', () => new Worker(new URL('./cv-worker.ts', import.meta.url), { type: 'module', name: 'opencv' }));
const vendorUrl = () => new URL('vendor/', document.baseURI).href;
const LOW = 0.6;
const LOAD_TIMEOUT = 90_000; // first download of ~25 MB on a slow connection
const STEP_TIMEOUT = 30_000;

let engines: Promise<void> | null = null;

/** Load OpenCV (worker) and Tesseract once; retried on the next call if it fails. */
function ensureEngines(): Promise<void> {
  engines ??= Promise.all([
    cv.call({ type: 'init', vendorUrl: vendorUrl() }, { timeoutMs: LOAD_TIMEOUT }),
    initOcr(vendorUrl()),
  ]).then(
    () => undefined,
    (cause) => {
      engines = null;
      if (cause instanceof AppError && cause.code === 'timeout') {
        throw new AppError('timeout', 'Loading the photo reader is taking too long. Check your connection and try again.', { cause });
      }
      throw new AppError('engine-load', 'Couldn’t load the photo reader. Check your connection and try again.', { cause });
    },
  );
  return engines;
}

export const opencvTesseract: ExtractionPipeline = {
  prepare: ensureEngines,

  async extract(image, { corners }, onProgress) {
    onProgress?.('engines');
    const t0 = performance.now();
    await ensureEngines();
    const engineMs = performance.now() - t0;

    onProgress?.('detect');
    const res = await cv.call<CvResult>(
      { type: 'process', vendorUrl: vendorUrl(), image, corners },
      { transfer: [image.data.buffer], timeoutMs: STEP_TIMEOUT },
    );
    const timings: Record<string, number> = { engines: engineMs, ...res.timings };

    if (res.status !== 'ok') {
      return {
        status: 'grid-not-found',
        readings: Array.from({ length: 81 }, (): CellReading => ({ value: 0, confidence: 1, kind: 'empty' })),
        corners: null,
        gridVerified: false,
        timings,
        messages: [],
      };
    }

    const digitCells = res.cells.flatMap((c, i) => (c.kind === 'digit' && c.tile ? [i] : []));
    onProgress?.('read', `${digitCells.length} digits`);
    const t = performance.now();
    const reads = await withTimeout(recognizeTiles(digitCells.map((i) => res.cells[i].tile!), vendorUrl()), STEP_TIMEOUT, 'OCR');
    timings.ocr = performance.now() - t;

    onProgress?.('check');
    let readings: CellReading[] = res.cells.map((c) => ({ value: 0, confidence: c.confidence, kind: 'empty' as const }));
    digitCells.forEach((cellIndex, k) => {
      const r = reads[k];
      readings[cellIndex] = {
        value: r.value,
        confidence: r.confidence,
        kind: r.value && r.confidence >= LOW ? 'digit' : 'uncertain',
        alternatives: r.alternatives,
      };
    });
    const t2 = performance.now();
    readings = repairConflicts(readings);
    timings.repair = performance.now() - t2;

    const messages: string[] = [];
    if (!res.gridVerified) {
      messages.push('The grid lines weren’t clearly visible, so some digits may be in the wrong cells. Adjust the corners and re-read if needed.');
    }
    return { status: 'ok', readings, corners: res.corners, gridVerified: res.gridVerified, timings, messages };
  },
};

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new AppError('timeout', 'Reading the digits is taking too long. Please try again.', { cause: new Error(`${what} timed out after ${ms} ms`) })),
      ms,
    );
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
