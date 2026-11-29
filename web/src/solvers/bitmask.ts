import type { Grid } from '../core/grid';
import type { SolverEngine } from './types';

const ROW = new Uint8Array(81);
const COL = new Uint8Array(81);
const BOX = new Uint8Array(81);
for (let i = 0; i < 81; i++) {
  ROW[i] = (i / 9) | 0;
  COL[i] = i % 9;
  BOX[i] = ((ROW[i] / 3) | 0) * 3 + ((COL[i] / 3) | 0);
}
const POP = new Uint8Array(512);
for (let m = 1; m < 512; m++) POP[m] = POP[m >> 1] + (m & 1);
const ALL = 0x1ff;

/**
 * Bitmask backtracking with MRV (always branch on the cell with fewest candidates,
 * which also fills naked singles first). Stops after `maxSolutions` solutions.
 */
function solveBitmask(puzzle: Grid, maxSolutions: number) {
  const cells = Uint8Array.from(puzzle);
  const rows = new Uint16Array(9);
  const cols = new Uint16Array(9);
  const boxes = new Uint16Array(9);

  for (let i = 0; i < 81; i++) {
    const v = cells[i];
    if (!v) continue;
    const bit = 1 << (v - 1);
    if ((rows[ROW[i]] | cols[COL[i]] | boxes[BOX[i]]) & bit) return { grid: null, solutions: 0, stats: { nodes: 0 } };
    rows[ROW[i]] |= bit;
    cols[COL[i]] |= bit;
    boxes[BOX[i]] |= bit;
  }

  let solutions = 0;
  let nodes = 0;
  let first: number[] | null = null;

  const search = (): boolean => {
    nodes++;
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (cells[i]) continue;
      const mask = ALL & ~(rows[ROW[i]] | cols[COL[i]] | boxes[BOX[i]]);
      const count = POP[mask];
      if (count === 0) return false; // dead end
      if (count < bestCount) {
        best = i;
        bestMask = mask;
        bestCount = count;
        if (count === 1) break;
      }
    }
    if (best < 0) {
      solutions++;
      if (!first) first = Array.from(cells);
      return solutions >= maxSolutions;
    }
    const r = ROW[best], c = COL[best], b = BOX[best];
    for (let mask = bestMask; mask; mask &= mask - 1) {
      const bit = mask & -mask;
      cells[best] = 31 - Math.clz32(bit) + 1;
      rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
      const stop = search();
      rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
      cells[best] = 0;
      if (stop) return true;
    }
    return false;
  };

  search();
  return { grid: first, solutions, stats: { nodes } };
}

export const bitmask: SolverEngine = {
  meta: {
    id: 'bitmask',
    name: 'Bitmask backtracking (MRV)',
    description: 'Fast JS backtracking with bitmask candidates; tries the most constrained cell first.',
  },
  solve: (puzzle, { maxSolutions }) => solveBitmask(puzzle, maxSolutions),
};
