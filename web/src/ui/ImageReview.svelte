<script lang="ts">
  import { defaultQuad } from '../extraction/geometry';
  import type { LoadedImage } from '../extraction/image';
  import type { Quad } from '../extraction/types';
  import Spinner from './Spinner.svelte';

  let {
    image,
    corners,
    busy,
    onReread,
  }: { image: LoadedImage; corners: Quad | null; busy: boolean; onReread: (q: Quad) => void } = $props();

  const LABELS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  let edit = $state<Quad>(defaultQuad(1, 1));
  let dirty = $state(false);
  let svg: SVGSVGElement;
  let dragIndex = -1;

  // Reset the editable corners whenever a new detection arrives.
  $effect(() => {
    edit = (corners ?? defaultQuad(image.width, image.height)).map((p) => ({ ...p })) as Quad;
    dirty = !corners;
  });

  const r = $derived(Math.max(image.width, image.height) * 0.022);
  const points = $derived(edit.map((p) => `${p.x},${p.y}`).join(' '));

  function toImage(e: PointerEvent) {
    const rect = svg.getBoundingClientRect();
    return {
      x: Math.min(image.width, Math.max(0, ((e.clientX - rect.left) / rect.width) * image.width)),
      y: Math.min(image.height, Math.max(0, ((e.clientY - rect.top) / rect.height) * image.height)),
    };
  }

  function down(e: PointerEvent, i: number) {
    dragIndex = i;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function move(e: PointerEvent) {
    if (dragIndex < 0) return;
    edit[dragIndex] = toImage(e);
    dirty = true;
  }
  function up() {
    dragIndex = -1;
  }
  function key(e: KeyboardEvent, i: number) {
    const step = e.shiftKey ? 10 : 2;
    const d: Record<string, [number, number]> = {
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
    };
    if (!d[e.key]) return;
    e.preventDefault();
    edit[i] = {
      x: Math.min(image.width, Math.max(0, edit[i].x + d[e.key][0])),
      y: Math.min(image.height, Math.max(0, edit[i].y + d[e.key][1])),
    };
    dirty = true;
  }
</script>

<section class="card review">
  <div
    class="frame"
    style:aspect-ratio={`${image.width} / ${image.height}`}
    style:max-width={`calc(60vh * ${image.width / image.height})`}
  >
    <img src={image.url} alt="Uploaded Sudoku" draggable="false" />
    <svg
      bind:this={svg}
      viewBox={`0 0 ${image.width} ${image.height}`}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      role="application"
      aria-label="Grid corners. Drag the handles, or focus one and use arrow keys."
    >
      {#if !busy}
        <polygon {points} class="quad" style:stroke-width={r * 0.25} />
        {#each edit as p, i}
          <circle
            cx={p.x}
            cy={p.y}
            {r}
            class="handle"
            style:stroke-width={r * 0.25}
            role="slider"
            tabindex="0"
            aria-label={`${LABELS[i]} corner`}
            aria-valuetext={`${Math.round(p.x)}, ${Math.round(p.y)}`}
            aria-valuenow={Math.round(p.x)}
            onpointerdown={(e) => down(e, i)}
            onkeydown={(e) => key(e, i)}
          />
        {/each}
      {/if}
    </svg>
    {#if busy}
      <div class="overlay"><Spinner size={44} label="Reading the photo" /></div>
    {/if}
  </div>
  <div class="actions">
    <span class="muted">Drag the 4 corners onto the grid’s outer border if the outline is off.</span>
    <button type="button" class:primary={dirty} disabled={busy} onclick={() => onReread(edit)}>Re-read grid</button>
  </div>
</section>

<style>
  .review {
    display: grid;
    gap: 0.75rem;
  }
  .frame {
    position: relative;
    width: 100%;
    margin-inline: auto;
    border-radius: 8px;
    overflow: hidden;
    background: var(--cell-peer);
  }
  img,
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  img {
    object-fit: fill;
    user-select: none;
  }
  svg {
    touch-action: none;
  }
  .overlay {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: #fff;
    background: rgb(0 0 0 / 0.35);
    backdrop-filter: blur(1px);
  }
  .quad {
    fill: color-mix(in srgb, var(--accent) 12%, transparent);
    stroke: var(--accent);
    stroke-linejoin: round;
  }
  .handle {
    fill: var(--surface);
    stroke: var(--accent);
    cursor: grab;
    outline: none;
  }
  .handle:focus-visible {
    fill: var(--accent);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
    justify-content: space-between;
  }
</style>
