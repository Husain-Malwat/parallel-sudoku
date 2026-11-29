<script lang="ts">
  /** A friendly error / warning card; technical details stay folded away. */
  let {
    tone = 'error',
    title,
    message,
    details,
    retryLabel = 'Try again',
    onRetry,
    onDismiss,
  }: {
    tone?: 'error' | 'warn' | 'info';
    title: string;
    message?: string;
    details?: string;
    retryLabel?: string;
    onRetry?: () => void;
    onDismiss?: () => void;
  } = $props();

  let copied = $state(false);
  async function copyDetails() {
    try {
      await navigator.clipboard.writeText(details ?? '');
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      /* clipboard blocked: the text is still visible to select */
    }
  }
</script>

<div class="notice {tone}" role={tone === 'error' ? 'alert' : 'status'}>
  <div class="head">
    <span class="badge" aria-hidden="true">{tone === 'error' ? '!' : tone === 'warn' ? '!' : 'i'}</span>
    <div class="text">
      <p class="title">{title}</p>
      {#if message}<p class="message">{message}</p>{/if}
    </div>
    {#if onDismiss}
      <button type="button" class="close" aria-label="Dismiss" onclick={onDismiss}>×</button>
    {/if}
  </div>
  {#if onRetry || details}
    <div class="actions">
      {#if onRetry}<button type="button" onclick={onRetry}>{retryLabel}</button>{/if}
      {#if details}
        <details>
          <summary>Technical details</summary>
          <pre>{details}</pre>
          <button type="button" class="link" onclick={copyDetails}>{copied ? 'Copied ✓' : 'Copy details'}</button>
        </details>
      {/if}
    </div>
  {/if}
</div>

<style>
  .notice {
    --tone: var(--danger);
    --tone-bg: var(--danger-bg);
    border: 1px solid color-mix(in srgb, var(--tone) 35%, transparent);
    background: var(--tone-bg);
    border-radius: 12px;
    padding: 0.8rem 0.9rem;
    display: grid;
    gap: 0.6rem;
  }
  .warn {
    --tone: var(--warn);
    --tone-bg: var(--warn-bg);
  }
  .info {
    --tone: var(--info);
    --tone-bg: var(--cell-peer);
  }
  .head {
    display: flex;
    gap: 0.65rem;
    align-items: flex-start;
  }
  .badge {
    flex: none;
    display: grid;
    place-items: center;
    width: 1.35rem;
    height: 1.35rem;
    margin-top: 0.1rem;
    border-radius: 50%;
    background: var(--tone);
    color: var(--surface);
    font-weight: 700;
    font-size: 0.85rem;
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  p {
    margin: 0;
  }
  .title {
    font-weight: 600;
  }
  .message {
    font-size: 0.92rem;
    color: var(--ink-soft);
    margin-top: 0.15rem;
  }
  .close {
    min-height: auto;
    padding: 0 0.4rem;
    border: 0;
    background: none;
    font-size: 1.3rem;
    line-height: 1;
    color: var(--ink-soft);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
    align-items: flex-start;
    padding-left: 2rem;
  }
  details {
    flex: 1 1 14rem;
    font-size: 0.82rem;
    color: var(--ink-soft);
    padding-top: 0.55rem;
  }
  summary {
    cursor: pointer;
  }
  pre {
    margin: 0.4rem 0;
    padding: 0.5rem;
    max-height: 10rem;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-word;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    font-family: var(--mono);
    font-size: 0.78rem;
  }
</style>
