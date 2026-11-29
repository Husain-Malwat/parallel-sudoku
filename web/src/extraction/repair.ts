import { findConflicts } from '../core/validate';
import type { CellReading } from './types';

const LOW_CONFIDENCE = 0.75;

/**
 * Resolve recognition conflicts using each low-confidence cell's alternative
 * readings — only when the change reduces conflicts. Confident readings are
 * never changed; unresolved low-confidence conflicts are marked "uncertain".
 */
export function repairConflicts(readings: CellReading[]): CellReading[] {
  const out = readings.map((r) => ({ ...r }));
  const values = () => out.map((r) => r.value);
  let conflicts = findConflicts(values());
  if (!conflicts.size) return out;

  const suspects = [...conflicts]
    .filter((i) => out[i].confidence < LOW_CONFIDENCE)
    .sort((a, b) => out[a].confidence - out[b].confidence);

  for (const i of suspects) {
    if (!findConflicts(values()).has(i)) continue;
    const original = out[i].value;
    for (const alt of out[i].alternatives ?? []) {
      out[i].value = alt.value;
      const after = findConflicts(values());
      if (after.size < conflicts.size) {
        out[i] = { ...out[i], value: alt.value, confidence: alt.confidence, autoCorrected: true, originalValue: original };
        conflicts = after;
        break;
      }
      out[i].value = original;
    }
    if (!out[i].autoCorrected && conflicts.has(i)) out[i].kind = 'uncertain';
  }
  return out;
}
