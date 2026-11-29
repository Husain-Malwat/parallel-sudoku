<script lang="ts">
  import { puzzle } from './state.svelte';
  const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
</script>

<div class="pad" aria-label="Number pad">
  {#each DIGITS as d}
    <button type="button" onclick={() => puzzle.set(puzzle.selected, d)} aria-label={`Enter ${d}`}>{d}</button>
  {/each}
  <button type="button" class="wide" onclick={() => puzzle.set(puzzle.selected, 0)}>Erase</button>
</div>

<style>
  .pad {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 0.4rem;
    width: min(100%, 30rem);
    margin: 0.75rem auto 0;
  }
  button {
    min-height: 44px;
    font-size: 1.15rem;
    font-variant-numeric: tabular-nums;
  }
  .wide {
    font-size: 0.95rem;
  }
</style>
