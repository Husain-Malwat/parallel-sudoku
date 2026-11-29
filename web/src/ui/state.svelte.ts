import { CELLS } from '../core/grid';
import { findConflicts } from '../core/validate';
import type { CellReading } from '../extraction/types';
import { DEFAULT_SOLVER, SOLVER_METAS } from '../solvers/registry';
import type { SolveOutcome } from '../solvers/types';

const blank = () => new Array<number>(CELLS).fill(0);

/** The puzzle being edited, plus recognition hints and undo/redo history. */
class PuzzleState {
  cells = $state<number[]>(blank());
  /** Per-cell recognition info from the last photo (null = typed by the user). */
  readings = $state<(CellReading | null)[]>(new Array(CELLS).fill(null));
  /** Snapshot of the last extraction, for "Reset to photo". */
  extracted = $state<number[] | null>(null);
  selected = $state(0);
  outcome = $state<SolveOutcome | null>(null);

  conflicts = $derived(findConflicts(this.cells));
  filled = $derived(this.cells.filter(Boolean).length);
  /** Cells from a photo the user should double-check. */
  needsReview = $derived(this.readings.filter((r) => r && (r.kind === 'uncertain' || r.autoCorrected)).length);
  solution = $derived(this.outcome?.status === 'solved' ? Array.from(this.outcome.grid) : null);

  private past: number[][] = [];
  private future: number[][] = [];
  canUndo = $state(false);
  canRedo = $state(false);

  set(i: number, v: number) {
    if (this.cells[i] === v) return;
    this.snapshot();
    this.cells[i] = v;
    this.readings[i] = null; // user decided: no longer a recognition guess
    this.outcome = null;
  }

  /** Replace the whole grid (typed, pasted, sample, or from a photo). */
  load(cells: ArrayLike<number>, readings?: CellReading[]) {
    this.snapshot();
    this.cells = Array.from(cells);
    this.readings = readings ? readings.map((r) => (r.kind === 'empty' ? null : r)) : new Array(CELLS).fill(null);
    if (readings) this.extracted = Array.from(cells);
    this.outcome = null;
  }

  clear() {
    this.load(blank());
  }

  undo() {
    const prev = this.past.pop();
    if (!prev) return;
    this.future.push($state.snapshot(this.cells));
    this.cells = prev;
    this.outcome = null;
    this.sync();
  }

  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.past.push($state.snapshot(this.cells));
    this.cells = next;
    this.outcome = null;
    this.sync();
  }

  private snapshot() {
    this.past.push($state.snapshot(this.cells));
    if (this.past.length > 200) this.past.shift();
    this.future = [];
    this.sync();
  }

  private sync() {
    this.canUndo = this.past.length > 0;
    this.canRedo = this.future.length > 0;
  }
}

export const puzzle = new PuzzleState();

/** User preferences, remembered in localStorage when available. */
class Settings {
  solverId = $state(read('solver', DEFAULT_SOLVER, (v) => SOLVER_METAS.some((m) => m.id === v)));

  setSolver(id: string) {
    this.solverId = id;
    write('solver', id);
  }
}

export const settings = new Settings();

function read(key: string, fallback: string, valid: (v: string) => boolean): string {
  try {
    const v = localStorage.getItem(`sudoku.${key}`);
    return v && valid(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(`sudoku.${key}`, value);
  } catch {
    /* storage unavailable: preference just isn't remembered */
  }
}
