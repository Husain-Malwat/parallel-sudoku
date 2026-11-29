import type { Grid } from '../core/grid';

export interface SolverMeta {
  id: string;
  name: string;
  description: string;
}

/** What an engine returns. The service validates it before the UI sees it. */
export interface RawSolveOutput {
  grid: ArrayLike<number> | null; // null = engine says "no solution"
  solutions?: number; // how many solutions were found (capped at maxSolutions)
  stats?: Record<string, number>;
}

/**
 * A solver engine. Implementations run inside the solver Web Worker and may be
 * sync or async (e.g. a WASM build that instantiates itself in init()).
 */
export interface SolverEngine {
  meta: SolverMeta;
  init?(): Promise<void>;
  solve(puzzle: Grid, opts: { maxSolutions: number }): RawSolveOutput | Promise<RawSolveOutput>;
}

export type SolveOutcome =
  | { status: 'solved'; grid: Grid; unique: boolean | null; ms: number; stats?: Record<string, number> }
  | {
      status: 'invalid-input' | 'unsolvable' | 'invalid-output' | 'timeout' | 'cancelled' | 'error';
      message: string;
      /** Technical detail for logs / the "details" disclosure. */
      details?: string;
      cells?: number[];
      ms?: number;
    };
