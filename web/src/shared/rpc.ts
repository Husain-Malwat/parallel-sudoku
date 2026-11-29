/**
 * Minimal request/response RPC over postMessage, shared by every engine worker.
 * The worker is created lazily and can be terminated (cancel / timeout) and respawned.
 */
import { AppError } from './errors';

type Reply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };

export class WorkerClient {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  constructor(
    private readonly name: string,
    private readonly create: () => Worker,
  ) {}

  call<T>(payload: unknown, { transfer = [] as Transferable[], timeoutMs = 0 } = {}): Promise<T> {
    const worker = this.ensure();
    const id = ++this.seq;
    return new Promise<T>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = <A>(fn: (a: A) => void) => (a: A) => {
        clearTimeout(timer);
        fn(a);
      };
      this.pending.set(id, { resolve: done(resolve as (v: unknown) => void), reject: done(reject) });
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          this.terminate(new AppError('timeout', 'This is taking too long.', { cause: new Error(`${this.name} worker: no reply after ${timeoutMs} ms`) }));
        }, timeoutMs);
      }
      worker.postMessage({ id, payload }, transfer);
    });
  }

  /** Kill the worker, rejecting in-flight calls. The next call spawns a fresh one. */
  terminate(reason: Error = new AppError('cancelled', 'Cancelled.')): void {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(reason);
    this.pending.clear();
  }

  private ensure(): Worker {
    if (this.worker) return this.worker;
    const w = this.create();
    w.onmessage = (e: MessageEvent<Reply>) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.result);
      else {
        p.reject(new AppError('engine-error', 'Something went wrong while processing.', { cause: new Error(`${this.name} worker: ${e.data.error}`) }));
      }
    };
    w.onerror = (e) => {
      e.preventDefault();
      const detail = `${this.name} worker crashed: ${e.message || 'unknown error'}${e.filename ? ` (${e.filename}:${e.lineno})` : ''}`;
      this.terminate(new AppError('worker-crash', 'A background task stopped unexpectedly.', { cause: new Error(detail) }));
    };
    this.worker = w;
    return w;
  }
}

/** Worker side: answer each request with handler(payload). */
export function serve(
  handler: (payload: any) => Promise<{ result: unknown; transfer?: Transferable[] }> | { result: unknown; transfer?: Transferable[] },
): void {
  const scope = self as unknown as DedicatedWorkerGlobalScope;
  scope.onmessage = async (e: MessageEvent<{ id: number; payload: unknown }>) => {
    const { id, payload } = e.data;
    try {
      const { result, transfer = [] } = await handler(payload);
      scope.postMessage({ id, ok: true, result }, transfer);
    } catch (err) {
      scope.postMessage({ id, ok: false, error: err instanceof Error ? `${err.message}${err.stack ? `\n${err.stack}` : ''}` : String(err) });
    }
  };
}
