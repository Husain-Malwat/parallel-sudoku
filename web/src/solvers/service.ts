import { isCells, toGrid, type Grid } from '../core/grid';
import { findConflicts, isCompleteValid, preservesGivens } from '../core/validate';
import { AppError, describe, logError } from '../shared/errors';
import { WorkerClient } from '../shared/rpc';
import type { SolveOutcome } from './types';

const client = new WorkerClient('solver', () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'solver' }));

type WorkerResult = { grid: number[] | null; solutions?: number; stats?: Record<string, number>; ms: number };

export interface SolveJob {
  promise: Promise<SolveOutcome>;
  cancel(): void;
}

/**
 * Validate the puzzle, run the chosen engine in a worker, and never trust its
 * answer: the returned grid must be complete, valid and keep every given.
 */
export function solve(puzzle: Grid, engineId: string, { timeoutMs = 10_000 } = {}): SolveJob {
  let settle: (o: SolveOutcome) => void = () => {};
  let done = false;
  const finish = (o: SolveOutcome) => {
    if (done) return;
    done = true;
    settle(o);
  };

  const promise = new Promise<SolveOutcome>((resolve) => {
    settle = resolve;
    const conflicts = findConflicts(puzzle);
    if (conflicts.size) {
      resolve({ status: 'invalid-input', message: 'The puzzle has repeated digits in a row, column or box.', cells: [...conflicts] });
      done = true;
      return;
    }

    const timer = setTimeout(() => {
      finish({ status: 'timeout', message: `The solver took longer than ${timeoutMs / 1000}s and was stopped.` });
      client.terminate();
    }, timeoutMs);

    client
      .call<WorkerResult>({ engineId, puzzle: Uint8Array.from(puzzle), maxSolutions: 2 })
      .then((r) => {
        const outcome = checkOutput(puzzle, r);
        if (outcome.status === 'invalid-output') {
          logError('solver', new AppError('malformed-result', outcome.message, { cause: new Error(outcome.details) }), { engineId });
        }
        finish(outcome);
      })
      .catch((e: unknown) => {
        if (done) return; // cancelled / timed out: already reported
        logError('solver', e, { engineId });
        finish({ status: 'error', message: 'Something went wrong while solving.', details: describe(e) });
      })
      .finally(() => clearTimeout(timer));
  });

  return {
    promise,
    cancel() {
      if (done) return;
      finish({ status: 'cancelled', message: 'Solving was cancelled.' });
      client.terminate();
    },
  };
}

function checkOutput(puzzle: Grid, r: WorkerResult): SolveOutcome {
  if (r.grid === null) {
    return { status: 'unsolvable', message: 'This puzzle has no solution.', ms: r.ms };
  }
  const problem = !isCells(r.grid)
    ? 'output is not 81 digits 0–9'
    : !preservesGivens(puzzle, r.grid)
      ? 'output changes given digits'
      : !isCompleteValid(r.grid)
        ? 'output is incomplete or breaks Sudoku rules'
        : null;
  if (problem) {
    return {
      status: 'invalid-output',
      message: 'The solver returned an answer that isn’t a valid solution.',
      details: `Rejected solver output: ${problem}`,
      ms: r.ms,
    };
  }
  const unique = r.solutions == null ? null : r.solutions === 1;
  return { status: 'solved', grid: toGrid(r.grid), unique, ms: r.ms, stats: r.stats };
}
