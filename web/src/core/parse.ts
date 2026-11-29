import { CELLS, type Grid } from './grid';

export interface ParseError {
  message: string;
  line?: number; // 1-based
  col?: number; // 1-based
}

export type ParseResult =
  | { ok: true; grid: Grid }
  | { ok: false; errors: ParseError[]; cellCount: number };

/** Characters that are layout only (box-drawing, separators, whitespace). */
const SEPARATORS = new Set([...' \t\r|+-=,;:─━│┃┼╋═║╬┌┐└┘├┤┬┴']);
/** Characters that mean "empty cell". */
const EMPTY = new Set([...'0._*xX?']);

/**
 * Parse a puzzle typed or pasted as text. Accepts an 81-character string,
 * the repo's 9-line format, or pretty-printed grids with separators.
 * It never guesses: unknown characters or a wrong cell count are errors.
 */
export function parsePuzzle(text: string): ParseResult {
  const cells: number[] = [];
  const errors: ParseError[] = [];
  const lines = text.split('\n');

  lines.forEach((lineText, li) => {
    [...lineText].forEach((ch, ci) => {
      if (SEPARATORS.has(ch)) return;
      if (ch >= '1' && ch <= '9') cells.push(ch.charCodeAt(0) - 48);
      else if (EMPTY.has(ch)) cells.push(0);
      else if (errors.length < 5) {
        errors.push({ message: `Unexpected character “${ch}”`, line: li + 1, col: ci + 1 });
      }
    });
  });

  if (cells.length !== CELLS) {
    errors.push({
      message: `Found ${cells.length} cell${cells.length === 1 ? '' : 's'}, expected 81`,
    });
  }
  if (errors.length) return { ok: false, errors, cellCount: cells.length };
  return { ok: true, grid: Uint8Array.from(cells) };
}
