import { serve } from '../shared/rpc';
import { SOLVERS } from './registry';

const ready = new Map<string, Promise<void>>();

serve(async ({ engineId, puzzle, maxSolutions }: { engineId: string; puzzle: Uint8Array; maxSolutions: number }) => {
  const engine = SOLVERS.find((s) => s.meta.id === engineId);
  if (!engine) throw new Error(`Unknown solver “${engineId}”`);
  if (!ready.has(engineId)) ready.set(engineId, engine.init?.() ?? Promise.resolve());
  await ready.get(engineId);

  const t0 = performance.now();
  const out = await engine.solve(puzzle, { maxSolutions });
  const ms = performance.now() - t0;
  // Copy to a plain array without coercion so the service can validate the raw values.
  const grid = out?.grid == null ? null : Array.from(out.grid as ArrayLike<number>);
  return { result: { grid, solutions: out?.solutions, stats: out?.stats, ms } };
});
