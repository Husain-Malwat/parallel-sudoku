export type Pt = { x: number; y: number };
/** Grid corners in image pixels, ordered top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Pt, Pt, Pt, Pt];

export type CellKind = 'empty' | 'digit' | 'uncertain';

export interface CellReading {
  value: number; // 0 = empty / unreadable
  confidence: number; // 0..1
  kind: CellKind;
  alternatives?: { value: number; confidence: number }[];
  autoCorrected?: boolean;
  originalValue?: number;
}

export interface ExtractionResult {
  status: 'ok' | 'grid-not-found';
  readings: CellReading[]; // 81 entries
  corners: Quad | null;
  /** True when 9×9 grid lines were found where expected (cells cut at real lines). */
  gridVerified: boolean;
  timings: Record<string, number>; // ms per stage
  messages: string[];
}

export interface PipelineMeta {
  id: string;
  name: string;
  description: string;
}

/** Stages every pipeline reports, so the UI can show a step-by-step loader. */
export type Stage = 'engines' | 'detect' | 'read' | 'check';
export type Progress = (stage: Stage, detail?: string) => void;

/**
 * An image → Sudoku extraction pipeline. Implementations decide how to find the
 * grid and read digits; the UI only sees ExtractionResult.
 */
export interface ExtractionPipeline {
  /** Load heavy engines ahead of time (called when the user opens the photo tab). */
  prepare?(onProgress?: Progress): Promise<void>;
  /** `corners` (from the user's manual adjustment) skips grid location. */
  extract(image: ImageData, opts: { corners?: Quad }, onProgress?: Progress): Promise<ExtractionResult>;
}
