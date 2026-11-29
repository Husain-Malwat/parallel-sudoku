<script lang="ts" module>
  import type { Status } from './StatusIcon.svelte';

  export interface Step {
    id: string;
    label: string;
    status: Status;
    detail?: string;
  }
</script>

<script lang="ts">
  import StatusIcon from './StatusIcon.svelte';

  let { title, steps }: { title: string; steps: Step[] } = $props();
</script>

<div class="steps" aria-live="polite">
  <p class="title">{title}</p>
  <ol>
    {#each steps as s (s.id)}
      <li class={s.status}>
        <StatusIcon status={s.status} size={18} />
        <span class="label">{s.label}</span>
        {#if s.detail}<span class="detail">{s.detail}</span>{/if}
      </li>
    {/each}
  </ol>
</div>

<style>
  .title {
    margin: 0 0 0.6rem;
    font-weight: 600;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.55rem;
  }
  li {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.92rem;
  }
  li.pending .label {
    color: var(--ink-soft);
  }
  li.active .label {
    font-weight: 600;
  }
  li.error .label {
    color: var(--danger);
  }
  .detail {
    margin-left: auto;
    font-size: 0.8rem;
    color: var(--ink-soft);
  }
</style>
