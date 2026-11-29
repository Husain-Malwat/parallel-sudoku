/** A 9×9 Sudoku stored row-major in 81 cells; 0 = empty, 1–9 = digit. */
export type Grid = Uint8Array;
export type Cells = ArrayLike<number>;

export const N = 9;
export const CELLS = 81;

export const rowOf = (i: number) => (i / 9) | 0;
export const colOf = (i: number) => i % 9;
export const boxOf = (i: number) => ((rowOf(i) / 3) | 0) * 3 + ((colOf(i) / 3) | 0);

/** PEERS[i] = the 20 other cells sharing a row, column or box with cell i. */
export const PEERS: readonly (readonly number[])[] = Array.from({ length: CELLS }, (_, i) => {
  const peers: number[] = [];
  for (let j = 0; j < CELLS; j++) {
    if (j !== i && (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i))) peers.push(j);
  }
  return peers;
});

export const emptyGrid = (): Grid => new Uint8Array(CELLS);
export const toGrid = (cells: Cells): Grid => Uint8Array.from(cells as ArrayLike<number>);

/** True when `x` is an 81-length array-like of integers 0–9. */
export function isCells(x: unknown): x is Cells {
  if (x == null || typeof x !== 'object' || (x as Cells).length !== CELLS) return false;
  for (let i = 0; i < CELLS; i++) {
    const v = (x as Cells)[i];
    if (!Number.isInteger(v) || v < 0 || v > 9) return false;
  }
  return true;
}
