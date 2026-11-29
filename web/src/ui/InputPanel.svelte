<script lang="ts">
  import { parsePuzzle } from '../core/parse';
  import { logError } from '../shared/errors';
  import CameraCapture, { cameraSupported } from './CameraCapture.svelte';
  import Spinner from './Spinner.svelte';
  import StatusIcon from './StatusIcon.svelte';
  import { puzzle } from './state.svelte';

  let {
    onFile,
    onPhotoTab,
    engines,
    busy,
  }: {
    onFile: (f: File) => void;
    onPhotoTab: () => void;
    engines: 'idle' | 'loading' | 'ready' | 'error';
    busy: boolean;
  } = $props();

  type Tab = 'photo' | 'type' | 'paste' | 'sample';
  const TABS: { id: Tab; label: string }[] = [
    { id: 'photo', label: 'Photo' },
    { id: 'type', label: 'Type it in' },
    { id: 'paste', label: 'Paste text' },
    { id: 'sample', label: 'Sample' },
  ];
  let tab = $state<Tab>('photo');
  let dragging = $state(false);
  let text = $state('');
  const parsed = $derived(text.trim() ? parsePuzzle(text) : null);

  const LEVELS = [
    { id: 'easy', label: 'Easy' },
    { id: 'med', label: 'Medium' },
    { id: 'hard', label: 'Hard' },
  ];
  let sampleName = $state('');

  let sampleError = $state('');

  async function loadSample(level: string) {
    sampleLoading = true;
    sampleError = '';
    try {
      const { randomSample } = await import('./samples');
      const sample = randomSample(level);
      const res = sample && parsePuzzle(sample.text);
      if (!res?.ok) throw new Error(`sample ${sample?.name ?? level} failed to parse`);
      puzzle.load(res.grid);
      sampleName = sample!.name;
    } catch (e) {
      logError('samples', e);
      sampleError = 'Couldn’t load a sample puzzle. Please try again.';
    } finally {
      sampleLoading = false;
    }
  }

  let sampleLoading = $state(false);
  let cameraOpen = $state(false);
  let nativeCamera = $state<HTMLInputElement>();

  /** Live in-page camera when available; otherwise the device's own camera app. */
  function openCamera() {
    if (busy) return;
    onPhotoTab(); // start loading the photo reader while the user frames the shot
    if (cameraSupported()) cameraOpen = true;
    else nativeCamera?.click();
  }

  function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    if (f && !busy) onFile(f);
    input.value = '';
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    const f = [...(e.dataTransfer?.files ?? [])].find((x) => x.type.startsWith('image/')) ?? e.dataTransfer?.files[0];
    if (f && !busy) onFile(f);
  }

  function onTabKey(e: KeyboardEvent) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = TABS.findIndex((t) => t.id === tab);
    tab = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length].id;
    if (tab === 'photo') onPhotoTab();
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`#tab-${tab}`)?.focus();
  }
</script>

<section class="card">
  <div class="tabs" role="tablist" aria-label="How to enter the puzzle" tabindex="-1" onkeydown={onTabKey}>
    {#each TABS as t}
      <button
        id={`tab-${t.id}`}
        type="button"
        role="tab"
        aria-selected={tab === t.id}
        aria-controls="input-panel"
        tabindex={tab === t.id ? 0 : -1}
        class:active={tab === t.id}
        onclick={() => {
          tab = t.id;
          if (t.id === 'photo') onPhotoTab();
        }}>{t.label}</button
      >
    {/each}
  </div>

  <div id="input-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} class="panel">
    {#if tab === 'photo'}
      <label
        class="drop"
        class:dragging
        class:disabled={busy}
        aria-disabled={busy}
        onpointerenter={onPhotoTab}
        onfocusin={onPhotoTab}
        ondragover={(e) => {
          e.preventDefault();
          dragging = true;
        }}
        ondragleave={() => (dragging = false)}
        ondrop={drop}
      >
        <input type="file" accept="image/*" onchange={pick} disabled={busy} />
        <svg viewBox="0 0 24 24" aria-hidden="true"
          ><path
            d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm8 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"
          /></svg
        >
        <strong>Drop a Sudoku photo or click to choose a file</strong>
        <span class="muted">You can also paste an image with Ctrl/⌘+V</span>
      </label>
      <div class="photo-foot">
        <button type="button" class="camera" disabled={busy} onclick={openCamera}>
          <svg viewBox="0 0 24 24" aria-hidden="true"
            ><path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm8 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" /></svg
          >
          Use camera
        </button>
        <input bind:this={nativeCamera} type="file" accept="image/*" capture="environment" onchange={pick} tabindex="-1" aria-hidden="true" />
        <span class="engine" aria-live="polite">
          {#if engines === 'loading'}
            <Spinner size={14} label="Preparing" /> Preparing the photo reader…
          {:else if engines === 'ready'}
            <StatusIcon status="done" size={14} /> Photo reader ready
          {:else if engines === 'error'}
            <StatusIcon status="warn" size={14} /> Couldn’t preload — will retry with your photo
          {/if}
        </span>
      </div>
    {:else if tab === 'type'}
      <p>Click a cell on the grid and type digits. Arrow keys move; Backspace or 0 clears.</p>
      <button type="button" onclick={() => puzzle.clear()}>Start with an empty grid</button>
    {:else if tab === 'paste'}
      <label for="paste-box">Paste 81 digits (0 or . for blanks), or 9 lines of 9:</label>
      <textarea
        id="paste-box"
        rows="6"
        spellcheck="false"
        placeholder="530070000600195000098000060…"
        bind:value={text}
        aria-describedby="paste-status"
      ></textarea>
      <div id="paste-status" class="status" aria-live="polite">
        {#if parsed?.ok}
          <span class="ok">81 / 81 cells ✓</span>
        {:else if parsed}
          <span class="count">{parsed.cellCount} / 81 cells</span>
          <ul class="errors">
            {#each parsed.errors as err}
              <li>{err.line ? `Line ${err.line}, col ${err.col}: ` : ''}{err.message}</li>
            {/each}
          </ul>
        {/if}
      </div>
      <button type="button" class="primary" disabled={!parsed?.ok} onclick={() => parsed?.ok && puzzle.load(parsed.grid)}>
        Load puzzle
      </button>
    {:else}
      <p>Load a random puzzle from this project’s test set:</p>
      <div class="row">
        {#each LEVELS as l}
          <button type="button" disabled={sampleLoading} onclick={() => loadSample(l.id)}>{l.label}</button>
        {/each}
        {#if sampleLoading}<Spinner size={16} label="Loading sample" />{/if}
      </div>
      {#if sampleError}<p class="error-text">{sampleError}</p>{/if}
      {#if sampleName}<p class="muted">Loaded <code>{sampleName}</code></p>{/if}
    {/if}
  </div>
</section>

{#if cameraOpen}
  <CameraCapture onCapture={(f) => onFile(f)} onClose={() => (cameraOpen = false)} />
{/if}

<style>
  .tabs {
    display: flex;
    gap: 0.25rem;
    border-bottom: 1px solid var(--border);
    margin: -0.25rem -0.25rem 1rem;
    overflow-x: auto;
  }
  .tabs button {
    background: none;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    padding: 0.6rem 0.8rem;
    color: var(--ink-soft);
    white-space: nowrap;
  }
  .tabs button.active {
    color: var(--ink);
    border-bottom-color: var(--accent);
    font-weight: 600;
  }
  .panel {
    display: grid;
    gap: 0.75rem;
  }
  .drop {
    display: grid;
    justify-items: center;
    gap: 0.35rem;
    padding: 2rem 1rem;
    border: 2px dashed var(--border-strong);
    border-radius: 12px;
    text-align: center;
    cursor: pointer;
    transition: background 0.15s, border-color 0.15s;
  }
  .drop:hover,
  .drop.dragging,
  .drop:focus-within {
    background: var(--cell-peer);
    border-color: var(--accent);
  }
  .drop svg {
    width: 2.2rem;
    height: 2.2rem;
    fill: var(--accent);
  }
  input[type='file'] {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .drop.disabled {
    opacity: 0.55;
    pointer-events: none;
  }
  .camera svg {
    width: 1.15rem;
    height: 1.15rem;
    fill: currentColor;
  }
  .photo-foot {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    align-items: center;
  }
  .engine {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.85rem;
    color: var(--ink-soft);
  }
  .error-text {
    color: var(--danger);
    font-size: 0.9rem;
  }
  textarea {
    width: 100%;
    font-family: var(--mono);
    font-size: 0.9rem;
    resize: vertical;
  }
  .status {
    font-size: 0.9rem;
    min-height: 1.2rem;
  }
  .ok {
    color: var(--success);
  }
  .count {
    color: var(--ink-soft);
  }
  .errors {
    margin: 0.25rem 0 0;
    padding-left: 1.1rem;
    color: var(--danger);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  p {
    margin: 0;
  }
</style>
