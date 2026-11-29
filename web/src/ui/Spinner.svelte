<script lang="ts">
  let { size = 20, label = 'Loading' }: { size?: number; label?: string } = $props();
</script>

<svg class="spinner" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={label}>
  <circle class="track" cx="12" cy="12" r="9.5" />
  <circle class="arc" cx="12" cy="12" r="9.5" />
</svg>

<style>
  .spinner {
    flex: none;
    display: inline-block;
    vertical-align: middle;
    animation: rotate 0.9s linear infinite;
  }
  circle {
    fill: none;
    stroke-width: 3;
  }
  .track {
    stroke: currentColor;
    opacity: 0.18;
  }
  .arc {
    stroke: currentColor;
    stroke-linecap: round;
    stroke-dasharray: 60;
    stroke-dashoffset: 42;
  }
  @keyframes rotate {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation-duration: 2.5s;
    }
  }
</style>
