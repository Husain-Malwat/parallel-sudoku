import type { Cells } from './grid';

/** 81 characters, 0 = empty (same digits as the repo's puzzle files). */
export function toLine(cells: Cells): string {
  return Array.from(cells as ArrayLike<number>, (v) => String(v)).join('');
}

/** The repo's puzzle/solution file format: 9 lines of 9 digits. */
export function toFileText(cells: Cells): string {
  const line = toLine(cells);
  let out = '';
  for (let r = 0; r < 9; r++) out += line.slice(r * 9, r * 9 + 9) + '\n';
  return out;
}

/** Share-link fragment, e.g. "#p=530070000…" */
export const toHash = (cells: Cells) => `#p=${toLine(cells)}`;

export function fromHash(hash: string): string | null {
  const m = /^#p=([0-9.]{81})$/.exec(hash);
  return m ? m[1] : null;
}
