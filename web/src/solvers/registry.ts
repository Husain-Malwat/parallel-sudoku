import type { SolverEngine } from './types';
import { bitmask } from './bitmask';
import { dummy } from './dummy';

/**
 * Every available solver. To add one: create an engine file implementing
 * SolverEngine and list it here. (Heavy engines, e.g. a WASM build of the C++
 * solver, should load their binary lazily inside init().)
 */
export const SOLVERS: SolverEngine[] = [bitmask, dummy];

export const SOLVER_METAS = SOLVERS.map((s) => s.meta);
export const DEFAULT_SOLVER = SOLVERS[0].meta.id;
