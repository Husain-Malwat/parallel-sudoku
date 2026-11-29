import { CELLS, PEERS, type Cells } from './grid';

/** Indices of every filled cell that clashes with a peer holding the same digit. */
export function findConflicts(cells: Cells): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < CELLS; i++) {
    const v = cells[i];
    if (!v) continue;
    for (const p of PEERS[i]) if (cells[p] === v) out.add(i);
  }
  return out;
}

export function clueCount(cells: Cells): number {
  let n = 0;
  for (let i = 0; i < CELLS; i++) if (cells[i]) n++;
  return n;
}

/** Every cell filled with 1–9 and no row/column/box repeats. */
export function isCompleteValid(cells: Cells): boolean {
  for (let i = 0; i < CELLS; i++) if (!(cells[i] >= 1 && cells[i] <= 9)) return false;
  return findConflicts(cells).size === 0;
}

/** The solution keeps every given digit of the puzzle unchanged. */
export function preservesGivens(puzzle: Cells, solution: Cells): boolean {
  for (let i = 0; i < CELLS; i++) if (puzzle[i] && puzzle[i] !== solution[i]) return false;
  return true;
}
