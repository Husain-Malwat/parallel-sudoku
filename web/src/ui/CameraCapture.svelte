<script lang="ts" module>
  /** Live camera is available (secure context + browser support). */
  export const cameraSupported = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
</script>

<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { logError } from '../shared/errors';
  import Notice from './Notice.svelte';
  import Spinner from './Spinner.svelte';

  let { onCapture, onClose }: { onCapture: (f: File) => void; onClose: () => void } = $props();

  type Phase = 'starting' | 'live' | 'capturing' | 'error';
  let phase = $state<Phase>('starting');
  let error = $state<{ title: string; message: string; details: string } | null>(null);
  let cameras = $state<MediaDeviceInfo[]>([]);
  let deviceIndex = $state(-1); // -1 = let the browser pick (prefers the back camera)
  let flash = $state(false);

  let dialog: HTMLDialogElement;
  let video: HTMLVideoElement;
  let shutter = $state<HTMLButtonElement>();
  let stream: MediaStream | null = null;

  onMount(() => {
    dialog.showModal();
    start();
  });

  onDestroy(stop);

  function stop() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  async function start() {
    stop();
    phase = 'starting';
    error = null;
    const deviceId = cameras[deviceIndex]?.deviceId;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      video.srcObject = stream;
      await video.play();
      phase = 'live';
      setTimeout(() => shutter?.focus()); // Enter / Space takes the photo
      // Labels/ids are only available after permission is granted.
      cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
      if (deviceIndex < 0) {
        const active = stream.getVideoTracks()[0]?.getSettings().deviceId;
        deviceIndex = Math.max(0, cameras.findIndex((c) => c.deviceId === active));
      }
    } catch (e) {
      stop();
      logError('camera', e, { deviceId });
      error = explain(e);
      phase = 'error';
    }
  }

  function explain(e: unknown) {
    const name = e instanceof DOMException ? e.name : '';
    const details = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    switch (name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return {
          title: 'Camera access is blocked',
          message: 'Allow camera access for this site in your browser settings (the camera icon in the address bar), then try again. Or upload a photo instead.',
          details,
        };
      case 'NotFoundError':
      case 'OverconstrainedError':
        return { title: 'No camera found', message: 'This device has no camera we can use. Upload a photo instead.', details };
      case 'NotReadableError':
      case 'AbortError':
        return {
          title: 'Camera is busy',
          message: 'Another app or tab may be using the camera. Close it and try again.',
          details,
        };
      default:
        return { title: 'Couldn’t start the camera', message: 'Please try again, or upload a photo instead.', details };
    }
  }

  function switchCamera() {
    if (cameras.length < 2) return;
    deviceIndex = (deviceIndex + 1) % cameras.length;
    start();
  }

  async function capture() {
    if (phase !== 'live' || !video.videoWidth) return;
    phase = 'capturing';
    flash = true;
    setTimeout(() => (flash = false), 180);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d')!.drawImage(video, 0, 0);
      const blob = await new Promise<Blob>((res, rej) =>
        canvas.toBlob((b) => (b ? res(b) : rej(new Error('canvas.toBlob returned null'))), 'image/jpeg', 0.92),
      );
      close();
      onCapture(new File([blob], `sudoku-camera-${Date.now()}.jpg`, { type: 'image/jpeg' }));
    } catch (e) {
      logError('camera', e);
      error = { title: 'Couldn’t capture the photo', message: 'Please try again.', details: String(e) };
      phase = 'error';
    }
  }

  function close() {
    stop();
    if (dialog.open) dialog.close();
  }

  function onKeydown(e: KeyboardEvent) {
    if ((e.key === ' ' || e.key === 'Enter') && phase === 'live' && e.target === dialog) {
      e.preventDefault();
      capture();
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="camera"
  aria-label="Camera"
  onclose={() => {
    stop();
    onClose();
  }}
  onkeydown={onKeydown}
>
  <div class="stage">
    <!-- svelte-ignore a11y_media_has_caption -->
    <video bind:this={video} playsinline muted class:hidden={phase === 'error'}></video>

    {#if phase === 'live' || phase === 'capturing'}
      <div class="guide" aria-hidden="true"><span></span></div>
      <p class="tip">Fit the whole Sudoku inside the square and hold steady</p>
    {/if}
    {#if phase === 'starting'}
      <div class="center"><Spinner size={40} label="Starting camera" /><span>Starting camera…</span></div>
    {/if}
    {#if phase === 'error' && error}
      <div class="center error-box">
        <Notice title={error.title} message={error.message} details={error.details} onRetry={start} />
      </div>
    {/if}
    {#if flash}<div class="flash"></div>{/if}
  </div>

  <div class="bar">
    <button type="button" class="ghost" onclick={close}>Cancel</button>
    <button
      bind:this={shutter}
      type="button"
      class="shutter"
      aria-label="Take photo"
      disabled={phase !== 'live'}
      onclick={capture}
    >
      {#if phase === 'capturing'}<Spinner size={26} label="Capturing" />{/if}
    </button>
    <button
      type="button"
      class="ghost"
      onclick={switchCamera}
      disabled={cameras.length < 2 || phase === 'starting'}
      title={cameras[deviceIndex]?.label || 'Switch camera'}
    >
      Switch
    </button>
  </div>
</dialog>

<style>
  .camera {
    width: min(100vw, 56rem);
    max-width: 100vw;
    height: min(100dvh, 46rem);
    max-height: 100dvh;
    padding: 0;
    border: 0;
    border-radius: 16px;
    background: #000;
    color: #fff;
    overflow: hidden;
  }
  .camera[open] {
    display: grid;
    grid-template-rows: 1fr auto;
  }
  .camera::backdrop {
    background: rgb(0 0 0 / 0.75);
  }
  @media (max-width: 40rem) {
    .camera {
      width: 100vw;
      height: 100dvh;
      border-radius: 0;
    }
  }
  .stage {
    position: relative;
    min-height: 0;
    overflow: hidden;
    container-type: size;
  }
  video {
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: #000;
  }
  .hidden {
    visibility: hidden;
  }
  .guide {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .guide span {
    width: min(80cqw, 80cqh);
    aspect-ratio: 1;
    border: 3px solid rgb(255 255 255 / 0.9);
    border-radius: 10px;
    box-shadow: 0 0 0 100vmax rgb(0 0 0 / 0.35);
  }
  .tip {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0.75rem;
    margin: 0;
    text-align: center;
    font-size: 0.9rem;
    text-shadow: 0 1px 3px #000;
  }
  .center {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 0.75rem;
    padding: 1rem;
  }
  .error-box {
    color: var(--ink);
  }
  .error-box :global(.notice) {
    max-width: 30rem;
    background: var(--surface);
  }
  .flash {
    position: absolute;
    inset: 0;
    background: #fff;
    opacity: 0.7;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.9rem 1.25rem calc(0.9rem + env(safe-area-inset-bottom));
    background: #0b0b0d;
  }
  .ghost {
    min-width: 5.5rem;
    background: transparent;
    color: #fff;
    border-color: rgb(255 255 255 / 0.35);
  }
  .shutter {
    width: 4.25rem;
    height: 4.25rem;
    padding: 0;
    border-radius: 50%;
    border: 4px solid #fff;
    background: rgb(255 255 255 / 0.92);
    box-shadow: inset 0 0 0 3px #0b0b0d;
    color: #0b0b0d;
  }
  .shutter:hover:not(:disabled) {
    background: #fff;
  }
  .shutter:active:not(:disabled) {
    transform: scale(0.94);
  }
</style>
