<script lang="ts" module>
  export type Status = 'pending' | 'active' | 'done' | 'warn' | 'error';
</script>

<script lang="ts">
  import Spinner from './Spinner.svelte';

  let { status, size = 20 }: { status: Status; size?: number } = $props();
</script>

{#if status === 'active'}
  <span class="icon active"><Spinner {size} label="In progress" /></span>
{:else}
  <span class="icon {status}" style:width={`${size}px`} style:height={`${size}px`} aria-hidden="true">
    {#if status === 'done'}
      <svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" /></svg>
    {:else if status === 'error'}
      <svg viewBox="0 0 24 24"><path d="M8 8l8 8M16 8l-8 8" /></svg>
    {:else if status === 'warn'}
      <svg viewBox="0 0 24 24"><path d="M12 7v6M12 16.5v.5" /></svg>
    {/if}
  </span>
{/if}

<style>
  .icon {
    flex: none;
    display: inline-grid;
    place-items: center;
    border-radius: 50%;
  }
  .active {
    color: var(--accent);
  }
  .pending {
    border: 2px solid var(--border-strong);
  }
  .done {
    background: var(--success);
  }
  .error {
    background: var(--danger);
  }
  .warn {
    background: var(--warn);
  }
  svg {
    width: 70%;
    height: 70%;
    fill: none;
    stroke: var(--surface);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
