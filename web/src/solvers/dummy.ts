import type { SolverEngine } from './types';

/** Placeholder engine: always answers with 81 zeros (the service rejects it as invalid output). */
export const dummy: SolverEngine = {
  meta: {
    id: 'dummy',
    name: 'Dummy (returns zeros)',
    description: 'Placeholder that returns an all-zero grid. Useful for testing the plumbing.',
  },
  solve: () => ({ grid: new Array(81).fill(0) }),
};
