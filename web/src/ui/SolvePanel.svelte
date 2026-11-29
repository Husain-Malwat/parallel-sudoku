<script lang="ts">
  import { toFileText, toHash, toLine } from '../core/format';
  import { DEFAULT_SOLVER, SOLVER_METAS } from '../solvers/registry';
  import { solve, type SolveJob } from '../solvers/service';
  import type { SolveOutcome } from '../solvers/types';
  import Notice from './Notice.svelte';
  import Spinner from './Spinner.svelte';
  import StatusIcon from './StatusIcon.svelte';
  import { puzzle, settings } from './state.svelte';

  let job = $state<SolveJob | null>(null);
  let showLoader = $state(false); // delayed so instant solves don't flicker
  let showCancel = $state(false);
  let note = $state('');
  let ranWith = $state(SOLVER_METAS[0]); // the solver that produced the current result

  const meta = $derived(SOLVER_METAS.find((m) => m.id === settings.solverId) ?? SOLVER_METAS[0]);
  const defaultMeta = SOLVER_METAS.find((m) => m.id === DEFAULT_SOLVER)!;
  const blocked = $derived(
    puzzle.conflicts.size ? 'Fix the highlighted repeated digits first.' : puzzle.filled === 0 ? 'Enter a puzzle first.' : '',
  );

  async function run() {
    if (job || blocked) return;
    puzzle.outcome = null;
    note = '';
    ranWith = meta;
    const j = solve(Uint8Array.from(puzzle.cells), settings.solverId);
    job = j;
    const t1 = setTimeout(() => (showLoader = true), 150);
    const t2 = setTimeout(() => (showCancel = true), 600);
    const outcome = await j.promise;
    clearTimeout(t1);
    clearTimeout(t2);
    showLoader = showCancel = false;
    job = null;
    puzzle.outcome = outcome;
  }

  function useDefaultSolver() {
    settings.setSolver(DEFAULT_SOLVER);
    run();
  }

  /** Friendly title + tone + recovery action for each failure. */
  function present(o: Exclude<SolveOutcome, { status: 'solved' }>) {
    switch (o.status) {
      case 'invalid-input':
        return { tone: 'warn' as const, title: 'Check the puzzle', message: o.message };
      case 'unsolvable':
        return {
          tone: 'warn' as const,
          title: 'No solution',
          message: 'This puzzle can’t be solved — a digit is probably wrong. Double-check the cells read from the photo.',
        };
      case 'invalid-output':
        return {
          tone: 'error' as const,
          title: `“${ranWith.name}” gave an invalid answer`,
          message: 'Its result was rejected. Try a different solver.',
          retryLabel: ranWith.id === DEFAULT_SOLVER ? 'Try again' : `Use ${defaultMeta.name}`,
          onRetry: ranWith.id === DEFAULT_SOLVER ? run : useDefaultSolver,
        };
      case 'timeout':
        return { tone: 'error' as const, title: 'Took too long', message: o.message, onRetry: run };
      case 'cancelled':
        return { tone: 'info' as const, title: 'Cancelled', message: 'Solving was stopped.' };
      default:
        return { tone: 'error' as const, title: 'Couldn’t solve', message: `${o.message} Please try again or pick another solver.`, onRetry: run };
    }
  }

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      note = `${what} copied.`;
    } catch {
      note = 'Copy failed — your browser blocked clipboard access.';
    }
  }

  function download() {
    if (!puzzle.solution) return;
    const url = URL.createObjectURL(new Blob([toFileText(puzzle.solution)], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'sudoku-solution.txt' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function shareLink() {
    const url = new URL(location.href);
    url.hash = toHash(puzzle.cells);
    history.replaceState(null, '', url);
    copy(url.href, 'Share link');
  }

  const fmt = (ms: number) => (ms < 1 ? `${ms.toFixed(2)} ms` : ms < 1000 ? `${ms.toFixed(1)} ms` : `${(ms / 1000).toFixed(2)} s`);
</script>

<section class="card solve">
  <div class="controls">
    <label class="picker">
      <span>Solver</span>
      <select
        value={settings.solverId}
        onchange={(e) => {
          settings.setSolver(e.currentTarget.value);
          puzzle.outcome = null; // a result belongs to the solver that produced it
        }}
        disabled={!!job}
      >
        {#each SOLVER_METAS as m}
          <option value={m.id}>{m.name}</option>
        {/each}
      </select>
    </label>
    {#if job && showCancel}
      <button type="button" class="cancel" onclick={() => job?.cancel()}>Cancel</button>
    {:else}
      <button type="button" class="primary solve-btn" disabled={!!blocked || !!job} onclick={run} aria-describedby="solve-hint">
        {#if job}<Spinner size={16} label="Solving" /> Solving…{:else}Solve{/if}
      </button>
    {/if}
  </div>
  <p class="muted small">{meta.description}</p>
  {#if blocked}<p id="solve-hint" class="hint">{blocked}</p>{/if}

  <div class="result" aria-live="polite">
    {#if job && showLoader}
      <div class="running">
        <Spinner size={22} label="Solving" />
        <span>Solving with {meta.name}…</span>
      </div>
    {:else if puzzle.outcome?.status === 'solved'}
      {@const o = puzzle.outcome}
      <div class="solved">
        <StatusIcon status="done" />
        <p>
          <strong>Solved</strong> in {fmt(o.ms)}
          {#if o.unique === true}· unique solution{:else if o.unique === false}· <strong>more than one solution</strong> (showing one){/if}
          {#if o.stats?.nodes != null}· {o.stats.nodes.toLocaleString()} search steps{/if}
        </p>
      </div>
      <div class="row">
        <button type="button" onclick={() => copy(toLine(puzzle.solution!), 'Solution')}>Copy solution</button>
        <button type="button" onclick={download}>Download .txt</button>
        <button type="button" onclick={() => (puzzle.outcome = null)}>Edit puzzle</button>
      </div>
    {:else if puzzle.outcome}
      {@const p = present(puzzle.outcome)}
      <Notice
        tone={p.tone}
        title={p.title}
        message={p.message}
        details={puzzle.outcome.details}
        retryLabel={p.retryLabel}
        onRetry={p.onRetry}
        onDismiss={() => (puzzle.outcome = null)}
      />
    {/if}
  </div>

  <div class="row">
    <button type="button" class="link" onclick={shareLink} disabled={puzzle.filled === 0}>Copy share link</button>
    {#if note}<span class="muted small" role="status">{note}</span>{/if}
  </div>
</section>

<style>
  .solve {
    display: grid;
    gap: 0.6rem;
  }
  .controls {
    display: flex;
    gap: 0.6rem;
    align-items: end;
  }
  .picker {
    display: grid;
    gap: 0.25rem;
    flex: 1;
    font-size: 0.85rem;
    color: var(--ink-soft);
  }
  select {
    width: 100%;
  }
  .solve-btn,
  .cancel {
    min-width: 7.5rem;
  }
  p {
    margin: 0;
  }
  .small {
    font-size: 0.85rem;
  }
  .hint {
    font-size: 0.9rem;
    color: var(--warn-ink);
  }
  .result {
    display: grid;
    gap: 0.6rem;
  }
  .running,
  .solved {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }
  .running {
    color: var(--accent);
  }
  .solved {
    color: var(--success);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
</style>
