import type { Pt, Quad } from './types';

/** Order 4 points as TL, TR, BR, BL using x+y and x−y extremes. */
export function orderQuad(pts: Pt[]): Quad {
  const bySum = [...pts].sort((a, b) => a.x + a.y - (b.x + b.y));
  const byDiff = [...pts].sort((a, b) => a.x - a.y - (b.x - b.y));
  return [bySum[0], byDiff[3], bySum[3], byDiff[0]];
}

export function quadArea(q: Quad): number {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export interface QuadCheck {
  ok: boolean;
  reason?: string;
}

/**
 * Structural sanity checks so we never treat an arbitrary 4-sided shape as the
 * Sudoku: convex, roughly square corners, similar opposite sides, big enough,
 * inside the image.
 */
export function checkQuad(q: Quad, width: number, height: number, minAreaFrac = 0.12): QuadCheck {
  const tol = 2;
  for (const p of q) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return { ok: false, reason: 'invalid corner' };
    if (p.x < -tol || p.y < -tol || p.x > width + tol || p.y > height + tol) return { ok: false, reason: 'corner outside image' };
  }
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const s = Math.sign(cross);
    if (s === 0 || (sign && s !== sign)) return { ok: false, reason: 'not convex' };
    sign = s;
    const v1 = { x: a.x - b.x, y: a.y - b.y };
    const v2 = { x: c.x - b.x, y: c.y - b.y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
    const deg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    if (deg < 55 || deg > 125) return { ok: false, reason: 'corner angle too skewed' };
  }
  const ratio = (a: number, b: number) => Math.max(a, b) / Math.max(1e-6, Math.min(a, b));
  if (ratio(dist(q[0], q[1]), dist(q[3], q[2])) > 1.6 || ratio(dist(q[0], q[3]), dist(q[1], q[2])) > 1.6) {
    return { ok: false, reason: 'sides too uneven' };
  }
  if (quadArea(q) < minAreaFrac * width * height) return { ok: false, reason: 'too small' };
  return { ok: true };
}

/** Default corners for manual placement: a centred square-ish inset. */
export function defaultQuad(width: number, height: number): Quad {
  const m = 0.1;
  return [
    { x: width * m, y: height * m },
    { x: width * (1 - m), y: height * m },
    { x: width * (1 - m), y: height * (1 - m) },
    { x: width * m, y: height * (1 - m) },
  ];
}
