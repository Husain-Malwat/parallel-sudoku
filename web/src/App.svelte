<script lang="ts">
  import { onMount } from 'svelte';
  import { fromHash } from './core/format';
  import { parsePuzzle } from './core/parse';
  import { loadImage, type LoadedImage } from './extraction/image';
  import { DEFAULT_PIPELINE } from './extraction/registry';
  import { extractSudoku, preparePipeline } from './extraction/service';
  import type { Quad, Stage } from './extraction/types';
  import { logError, userMessage } from './shared/errors';
  import ImageReview from './ui/ImageReview.svelte';
  import InputPanel from './ui/InputPanel.svelte';
  import Notice from './ui/Notice.svelte';
  import NumberPad from './ui/NumberPad.svelte';
  import ProcessSteps, { type Step } from './ui/ProcessSteps.svelte';
  import SolvePanel from './ui/SolvePanel.svelte';
  import StatusIcon from './ui/StatusIcon.svelte';
  import SudokuGrid from './ui/SudokuGrid.svelte';
  import { puzzle } from './ui/state.svelte';

  const pipelineId = DEFAULT_PIPELINE;

  type Phase = 'idle' | 'working' | 'done' | 'not-found' | 'error';
  type StepId = 'open' | Stage;
  const LABELS: Record<StepId, string> = {
    open: 'Opening photo',
    engines: 'Loading photo reader',
    detect: 'Finding the grid',
    read: 'Reading digits',
    check: 'Checking for mistakes',
  };

  let image = $state.raw<LoadedImage | null>(null);
  let corners = $state<Quad | null>(null);
  let phase = $state<Phase>('idle');
  let steps = $state<Step[]>([]);
  let failure = $state<{ title: string; message: string; details: string; retry: () => void } | null>(null);
  let messages = $state<string[]>([]);
  let timings = $state<Record<string, number> | null>(null);
  let engines = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
  let toast = $state('');

  const busy = $derived(phase === 'working');
  const totalMs = $derived(timings ? Object.values(timings).reduce((a, b) => a + b, 0) : 0);

  // ---- step tracker -------------------------------------------------------
  function startSteps(ids: StepId[]) {
    steps = ids.map((id) => ({ id, label: LABELS[id], status: 'pending' }));
    phase = 'working';
    failure = null;
    messages = [];
  }
  function advance(id: StepId, detail?: string) {
    for (const s of steps) {
      if (s.id === id) {
        s.status = 'active';
        if (detail) s.detail = detail;
        if (id === 'engines' && engines === 'ready') s.detail = 'cached';
        return;
      }
      if (s.status !== 'error') s.status = 'done';
    }
  }
  const activeStep = () => steps.find((s) => s.status === 'active');

  function fail(title: string, err: unknown, retry: () => void) {
    const step = activeStep();
    const entry = logError('photo', err, { step: step?.id, pipeline: pipelineId });
    if (step) step.status = 'error';
    failure = {
      title,
      message: userMessage(err, 'Something went wrong while reading the photo. Please try again.'),
      details: `[${entry.code}] ${entry.message}\nstep: ${step?.id ?? '-'} · ${entry.time}`,
      retry,
    };
    phase = 'error';
  }

  // ---- photo flow ---------------------------------------------------------
  function prewarm() {
    if (engines === 'loading' || engines === 'ready') return;
    engines = 'loading';
    preparePipeline(pipelineId)
      .then(() => (engines = 'ready'))
      .catch((e) => {
        logError('prewarm', e);
        engines = 'error'; // read() retries the download when a photo is added
      });
  }

  async function handleFile(file: File) {
    if (busy) return;
    startSteps(['open', 'engines', 'detect', 'read', 'check']);
    advance('open');
    try {
      const img = await loadImage(file);
      image?.dispose();
      image = img;
      corners = null;
    } catch (e) {
      fail('Couldn’t open this image', e, () => handleFile(file));
      return;
    }
    await read(undefined, false);
  }

  async function read(manual?: Quad, fresh = true) {
    if (!image) return;
    if (fresh) {
      if (busy) return;
      startSteps(['engines', 'detect', 'read', 'check']);
    }
    try {
      const res = await extractSudoku(pipelineId, image, { corners: manual }, (stage, detail) => advance(stage, detail));
      engines = 'ready';
      timings = res.timings;
      if (res.status === 'ok') {
        for (const s of steps) s.status = 'done';
        corners = res.corners;
        messages = res.messages;
        puzzle.load(
          res.readings.map((r) => r.value),
          res.readings,
        );
        phase = 'done';
      } else {
        const detect = steps.find((s) => s.id === 'detect');
        if (detect) detect.status = 'warn';
        corners = null;
        phase = 'not-found';
      }
    } catch (e) {
      fail('Couldn’t read the photo', e, () => read(manual));
    }
  }

  // ---- paste anywhere -----------------------------------------------------
  function onPaste(e: ClipboardEvent) {
    const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) {
      e.preventDefault();
      handleFile(file);
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('textarea, input, select')) return;
    const text = e.clipboardData?.getData('text') ?? '';
    if (!text.trim()) return;
    const res = parsePuzzle(text);
    e.preventDefault();
    if (res.ok) {
      puzzle.load(res.grid);
      flash('Puzzle pasted.');
    } else flash(`That text isn’t a puzzle: ${res.errors.at(-1)?.message}.`);
  }

  function flash(msg: string) {
    toast = msg;
    setTimeout(() => toast === msg && (toast = ''), 3500);
  }

  onMount(() => {
    const shared = fromHash(location.hash);
    if (shared) {
      const res = parsePuzzle(shared);
      if (res.ok) puzzle.load(res.grid);
    }
    // Last-resort safety net: log anything unexpected, show a calm message.
    const onError = (ev: ErrorEvent | PromiseRejectionEvent) => {
      logError('global', 'reason' in ev ? ev.reason : ev.error ?? ev.message);
      flash('Something unexpected happened. If the page misbehaves, reload it.');
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onError);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onError);
    };
  });
</script>

<svelte:window onpaste={onPaste} />

<header>
  <div class="brand">
    <svg viewBox="0 0 24 24" aria-hidden="true"
      ><path d="M3 3h18v18H3V3Zm2 2v4h4V5H5Zm6 0v4h4V5h-4Zm6 0v4h2V5h-2ZM5 11v4h4v-4H5Zm6 0v4h4v-4h-4Zm6 0v4h2v-4h-2ZM5 17v2h4v-2H5Zm6 0v2h4v-2h-4Zm6 0v2h2v-2h-2Z" /></svg
    >
    <h1>Sudoku Solver</h1>
  </div>
  <span class="badge" title="Photos are processed entirely in your browser and never uploaded.">🔒 Photos never leave your device</span>
  <a class="gh" href="https://github.com/Husain-Malwat/parallel-sudoku" target="_blank" rel="noreferrer">GitHub</a>
</header>

<main>
  <div class="col">
    <InputPanel onFile={handleFile} onPhotoTab={prewarm} {engines} {busy} />

    {#if phase === 'working' || phase === 'error'}
      <section class="card status">
        <ProcessSteps title={phase === 'working' ? 'Reading your photo…' : 'Reading stopped'} {steps} />
        {#if failure}
          <div class="gap">
            <Notice title={failure.title} message={failure.message} details={failure.details} onRetry={failure.retry} />
          </div>
        {/if}
      </section>
    {:else if phase === 'not-found'}
      <Notice
        tone="warn"
        title="No Sudoku grid found"
        message="Drag the four round handles onto the outer corners of the grid, then press “Re-read grid”."
        onDismiss={() => (phase = 'idle')}
      />
    {:else if phase === 'done'}
      <section class="card done" aria-live="polite">
        <StatusIcon status="done" />
        <div>
          <p>
            Read {puzzle.extracted?.filter(Boolean).length ?? 0} digits
            {#if puzzle.needsReview}· <strong>{puzzle.needsReview} to check</strong>{/if}
          </p>
          {#if timings}
            <details class="timings">
              <summary>{Math.round(totalMs)} ms on this device</summary>
              <ul>
                {#each Object.entries(timings) as [stage, ms]}<li>{stage}: {Math.round(ms)} ms</li>{/each}
              </ul>
            </details>
          {/if}
        </div>
      </section>
      {#each messages as m}<Notice tone="warn" title="Please double-check" message={m} />{/each}
    {/if}

    {#if image}
      <ImageReview {image} {corners} {busy} onReread={(q) => read(q)} />
    {/if}
  </div>

  <div class="col">
    <section class="card">
      <div class="grid-head">
        <div class="summary">
          {#if puzzle.extracted && puzzle.needsReview}
            <span class="warn-chip">{puzzle.needsReview} cell{puzzle.needsReview === 1 ? '' : 's'} to check</span>
          {/if}
          <span class="muted">{puzzle.filled} / 81 filled</span>
          {#if puzzle.conflicts.size}<span class="danger-chip">{puzzle.conflicts.size} conflicts</span>{/if}
        </div>
        <div class="tools">
          <button type="button" class="icon" onclick={() => puzzle.undo()} disabled={!puzzle.canUndo} title="Undo (Ctrl/⌘+Z)" aria-label="Undo">↶</button>
          <button type="button" class="icon" onclick={() => puzzle.redo()} disabled={!puzzle.canRedo} title="Redo (Ctrl/⌘+Shift+Z)" aria-label="Redo">↷</button>
          {#if puzzle.extracted}
            <button type="button" onclick={() => puzzle.load(puzzle.extracted!)} title="Restore the digits read from the photo">Reset</button>
          {/if}
          <button type="button" onclick={() => puzzle.clear()}>Clear</button>
        </div>
      </div>
      <SudokuGrid />
      {#if puzzle.extracted && puzzle.needsReview}
        <p class="legend muted">
          <span class="swatch amber"></span> low confidence · <span class="swatch dot"></span> auto-corrected · Tab jumps to the next one
        </p>
      {/if}
      <NumberPad />
    </section>

    <SolvePanel />
  </div>
</main>

{#if toast}<div class="toast" role="status">{toast}</div>{/if}

<footer class="muted">
  Everything runs in your browser — no server. Grid detection: OpenCV.js · Digit reading: Tesseract.js
</footer>

<style>
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
    max-width: 72rem;
    margin: 0 auto;
    padding: 1rem;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-right: auto;
  }
  .brand svg {
    width: 1.6rem;
    height: 1.6rem;
    fill: var(--accent);
  }
  h1 {
    font-size: 1.25rem;
    margin: 0;
  }
  .badge {
    font-size: 0.8rem;
    padding: 0.3rem 0.6rem;
    border-radius: 999px;
    background: var(--success-bg);
    color: var(--success);
  }
  .gh {
    font-size: 0.9rem;
  }
  main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1rem;
    max-width: 72rem;
    margin: 0 auto;
    padding: 0 1rem 1rem;
    align-items: start;
  }
  .col {
    display: grid;
    gap: 1rem;
    min-width: 0;
  }
  @media (max-width: 52rem) {
    main {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .gap {
    margin-top: 0.9rem;
  }
  .done {
    display: flex;
    gap: 0.7rem;
    align-items: flex-start;
  }
  .done p {
    margin: 0;
  }
  .grid-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }
  .summary,
  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.9rem;
  }
  .icon {
    min-width: 2.4rem;
    font-size: 1.1rem;
  }
  .warn-chip,
  .danger-chip {
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 600;
  }
  .warn-chip {
    background: var(--warn-bg);
    color: var(--warn-ink);
  }
  .danger-chip {
    background: var(--danger-bg);
    color: var(--danger);
  }
  .legend {
    font-size: 0.8rem;
    text-align: center;
    margin: 0.5rem 0 0;
  }
  .swatch {
    display: inline-block;
    width: 0.8rem;
    height: 0.8rem;
    vertical-align: -0.1rem;
  }
  .swatch.amber {
    border: 2px solid var(--warn);
    border-radius: 2px;
  }
  .swatch.dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: var(--info);
  }
  .timings {
    font-size: 0.82rem;
    color: var(--ink-soft);
    margin-top: 0.15rem;
  }
  .timings summary {
    cursor: pointer;
  }
  .timings ul {
    margin: 0.25rem 0 0;
    padding-left: 1.2rem;
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: 1.25rem;
    transform: translateX(-50%);
    max-width: calc(100vw - 2rem);
    padding: 0.6rem 1rem;
    border-radius: 8px;
    background: var(--ink);
    color: var(--surface);
    box-shadow: var(--shadow);
  }
  footer {
    text-align: center;
    font-size: 0.8rem;
    padding: 1rem 1rem 2rem;
  }
</style>
