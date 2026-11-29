<script lang="ts">
  import { boxOf, colOf, rowOf } from '../core/grid';
  import { puzzle } from './state.svelte';

  const ROWS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const cellEls: HTMLElement[] = [];

  function select(i: number, focus = true) {
    puzzle.selected = i;
    if (focus) cellEls[i]?.focus();
  }

  /** Next cell (after the selected one) that the user should double-check. */
  function nextToReview(): number {
    for (let k = 1; k <= 81; k++) {
      const i = (puzzle.selected + k) % 81;
      const r = puzzle.readings[i];
      if (r && (r.kind === 'uncertain' || r.autoCorrected)) return i;
    }
    return -1;
  }

  function onKeydown(e: KeyboardEvent) {
    const i = puzzle.selected;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? puzzle.redo() : puzzle.undo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      puzzle.redo();
      return;
    }
    if (mod || e.altKey) return;

    const moves: Record<string, number> = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
    if (e.key in moves) {
      e.preventDefault();
      const r = rowOf(i), c = colOf(i);
      const nr = Math.min(8, Math.max(0, r + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0)));
      const nc = Math.min(8, Math.max(0, c + (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0)));
      select(nr * 9 + nc);
    } else if (/^[1-9]$/.test(e.key)) {
      e.preventDefault();
      puzzle.set(i, Number(e.key));
    } else if (['0', 'Backspace', 'Delete', ' ', '.'].includes(e.key)) {
      e.preventDefault();
      puzzle.set(i, 0);
    } else if (e.key === 'Tab' && !e.shiftKey && puzzle.needsReview) {
      const next = nextToReview();
      if (next >= 0) {
        e.preventDefault();
        select(next);
      }
    }
  }

  function label(i: number, value: number, given: boolean) {
    const r = puzzle.readings[i];
    let s = `Row ${rowOf(i) + 1}, column ${colOf(i) + 1}, ${value || 'empty'}`;
    if (given) s += ', given';
    else if (value) s += ', solved';
    if (puzzle.conflicts.has(i)) s += ', conflict';
    if (r?.kind === 'uncertain') s += ', please check';
    if (r?.autoCorrected) s += `, auto-corrected from ${r.originalValue}`;
    return s;
  }
</script>

<div class="board" role="grid" aria-label="Sudoku grid" aria-rowcount="9" aria-colcount="9" tabindex="-1" onkeydown={onKeydown}>
  {#each ROWS as r}
    <div role="row" class="row">
      {#each ROWS as c}
        {@const i = r * 9 + c}
        {@const given = puzzle.cells[i] !== 0}
        {@const value = puzzle.cells[i] || puzzle.solution?.[i] || 0}
        {@const sel = puzzle.selected}
        {@const reading = puzzle.readings[i]}
        <div
          bind:this={cellEls[i]}
          role="gridcell"
          tabindex={i === sel ? 0 : -1}
          aria-selected={i === sel}
          aria-label={label(i, value, given)}
          title={reading?.autoCorrected
            ? `Read as ${reading.originalValue}, changed to ${reading.value} to resolve a conflict`
            : reading?.kind === 'uncertain'
              ? 'Low-confidence reading — please check'
              : undefined}
          class="cell"
          class:given
          class:solved={!given && value}
          class:selected={i === sel}
          class:peer={i !== sel && (rowOf(i) === rowOf(sel) || colOf(i) === colOf(sel) || boxOf(i) === boxOf(sel))}
          class:same={value !== 0 && i !== sel && value === (puzzle.cells[sel] || puzzle.solution?.[sel])}
          class:conflict={puzzle.conflicts.has(i)}
          class:uncertain={reading?.kind === 'uncertain'}
          class:auto={reading?.autoCorrected}
          class:box-right={c === 2 || c === 5}
          class:box-bottom={r === 2 || r === 5}
          class:last-col={c === 8}
          class:last-row={r === 8}
          style:--delay={`${(i % 9) * 12 + rowOf(i) * 12}ms`}
          onpointerdown={() => select(i)}
        >
          {value || ''}
        </div>
      {/each}
    </div>
  {/each}
</div>

<style>
  .board {
    display: grid;
    grid-template-columns: repeat(9, 1fr);
    width: min(100%, 30rem);
    aspect-ratio: 1;
    margin-inline: auto;
    border: 3px solid var(--grid-strong);
    border-radius: 6px;
    background: var(--cell);
    overflow: hidden;
    user-select: none;
    touch-action: manipulation;
  }
  .row {
    display: contents;
  }
  .cell {
    position: relative;
    display: grid;
    place-items: center;
    background: var(--cell);
    color: var(--ink-soft);
    font-size: clamp(1rem, 5.2vw, 1.7rem);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    outline: none;
    border-right: 1px solid var(--grid-line);
    border-bottom: 1px solid var(--grid-line);
  }
  .box-right {
    border-right: 3px solid var(--grid-strong);
  }
  .box-bottom {
    border-bottom: 3px solid var(--grid-strong);
  }
  .last-col {
    border-right: 0;
  }
  .last-row {
    border-bottom: 0;
  }
  .peer {
    background: var(--cell-peer);
  }
  .same {
    background: var(--cell-same);
  }
  .selected {
    background: var(--cell-selected);
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .given {
    color: var(--ink);
    font-weight: 700;
  }
  .solved {
    color: var(--accent);
    font-weight: 500;
    animation: pop 0.25s ease-out both;
    animation-delay: var(--delay);
  }
  .uncertain {
    box-shadow: inset 0 0 0 3px var(--warn);
  }
  .selected.uncertain {
    box-shadow: inset 0 0 0 2px var(--accent), inset 0 0 0 5px var(--warn);
  }
  .auto::after {
    content: '';
    position: absolute;
    top: 4px;
    right: 4px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--info);
  }
  .conflict {
    background: var(--danger-bg);
    color: var(--danger);
    text-decoration: underline wavy;
    text-decoration-thickness: 1px;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .solved {
      animation: none;
    }
  }
</style>
