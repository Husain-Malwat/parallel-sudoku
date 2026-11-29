/**
 * OpenCV worker: locate the Sudoku, warp it to a square, find the real grid lines,
 * and cut each cell into "empty" or a normalized digit tile for OCR.
 * Runs as a module worker; the self-hosted UMD opencv.js is fetched and evaluated
 * in global scope (module workers cannot use importScripts).
 */
import { serve } from '../shared/rpc';
import { checkQuad, orderQuad } from './geometry';
import type { Pt, Quad } from './types';
import { TILE, type CvCell, type CvResult } from './cv-types';

declare const self: DedicatedWorkerGlobalScope & { cv?: any };

const WARP = 576; // 64 px per cell
const CELL = WARP / 9;

let cvPromise: Promise<any> | null = null;
let attempts = 0;

function loadCv(vendorUrl: string): Promise<any> {
  cvPromise ??= (async () => {
    const url = new URL('opencv/opencv.js', vendorUrl).href;
    // On a retry, bypass the HTTP cache in case a bad response was cached.
    const res = await fetch(url, attempts++ ? { cache: 'reload' } : {});
    if (!res.ok) throw new Error(`Could not download ${url} (HTTP ${res.status})`);
    if (res.headers.get('content-type')?.includes('text/html')) {
      throw new Error(`${url} returned an HTML page instead of JavaScript (file missing? run "npm run build" or "npm run dev" to copy vendor files)`);
    }
    const code = await res.text();
    (0, eval)(`${code}\n//# sourceURL=${url}`); // indirect eval → runs as a global script, sets self.cv
    let cv = self.cv;
    if (!cv) throw new Error('opencv.js loaded but did not define cv');
    if (cv instanceof Promise) cv = await cv;
    else if (!cv?.Mat) {
      cv = await new Promise((resolve) => {
        if (typeof cv.then === 'function') {
          cv.then((m: any) => {
            delete m.then; // avoid thenable recursion when resolving
            resolve(m);
          });
        } else cv.onRuntimeInitialized = () => resolve(cv);
      });
    }
    return cv;
  })();
  cvPromise.catch(() => (cvPromise = null));
  return cvPromise;
}

serve(async (msg: { type: 'init' | 'process'; vendorUrl: string; image?: ImageData; corners?: Quad }) => {
  const cv = await loadCv(msg.vendorUrl);
  if (msg.type === 'init') return { result: true };
  const result = run(cv, msg.image!, msg.corners);
  return { result, transfer: result.cells.flatMap((c) => (c.tile ? [c.tile.buffer as ArrayBuffer] : [])) };
});

function run(cv: any, image: ImageData, manual: Quad | undefined): CvResult {
  const timings: Record<string, number> = {};
  const mats: any[] = [];
  const keep = <T>(m: T) => (mats.push(m), m);
  let t = performance.now();
  const lap = (name: string) => {
    const now = performance.now();
    timings[name] = now - t;
    t = now;
  };

  try {
    const src = keep(cv.matFromImageData(image));
    const gray = keep(new cv.Mat());
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    lap('preprocess');

    const candidates = manual ? [manual] : findCandidates(cv, gray, keep);
    lap('locate');
    if (!candidates.length) return { status: 'grid-not-found', corners: null, gridVerified: false, cells: [], timings };

    // Score every candidate by how well a 9×9 grid fits it (border lines at the
    // edges, inner lines evenly spaced) and keep the best, so a page border or
    // photo frame around the puzzle is never mistaken for the grid itself.
    let chosen: { corners: Quad; warped: any; lines: ReturnType<typeof findGridLines> } | null = null;
    for (const q of candidates) {
      const warped = warp(cv, gray, q, keep);
      const lines = findGridLines(cv, warped, keep);
      if (!chosen || lines.score > chosen.lines.score) chosen = { corners: q, warped, lines };
    }
    const { corners, warped } = chosen!;
    const { xs, ys, verified } = chosen!.lines;
    lap('verify');

    const cells = cutCells(warped.data as Uint8Array, xs, ys);
    lap('cells');

    return { status: 'ok', corners, gridVerified: verified, cells, timings };
  } finally {
    for (const m of mats) m.delete();
  }
}

/**
 * Convex quadrilaterals that pass the structural checks, largest first.
 * Nested contours are included so a grid printed inside a page is found too.
 */
function findCandidates(cv: any, gray: any, keep: (m: any) => any, max = 6): Quad[] {
  const w = gray.cols, h = gray.rows;
  const blur = keep(new cv.Mat());
  cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
  const bin = keep(new cv.Mat());
  const block = Math.max(11, Math.round(Math.min(w, h) / 40) | 1);
  cv.adaptiveThreshold(blur, bin, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, block, 2);
  cv.dilate(bin, bin, keep(cv.Mat.ones(3, 3, cv.CV_8U)));

  const contours = keep(new cv.MatVector());
  const hierarchy = keep(new cv.Mat());
  cv.findContours(bin, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

  const ranked: { i: number; area: number }[] = [];
  for (let i = 0; i < contours.size(); i++) {
    const c = contours.get(i);
    const area = cv.contourArea(c);
    if (area >= 0.12 * w * h) ranked.push({ i, area });
    c.delete();
  }
  ranked.sort((a, b) => b.area - a.area);

  const found: Quad[] = [];
  const same = (a: Quad, b: Quad) => a.every((p, k) => Math.hypot(p.x - b[k].x, p.y - b[k].y) < 0.02 * Math.max(w, h));
  for (const { i } of ranked.slice(0, 16)) {
    if (found.length >= max) break;
    const c = contours.get(i);
    const hull = new cv.Mat();
    cv.convexHull(c, hull, false, true);
    const peri = cv.arcLength(hull, true);
    for (const eps of [0.02, 0.04, 0.06]) {
      const approx = new cv.Mat();
      cv.approxPolyDP(hull, approx, eps * peri, true);
      let q: Quad | null = null;
      if (approx.rows === 4) {
        const d = approx.data32S;
        q = orderQuad([0, 1, 2, 3].map((k): Pt => ({ x: d[k * 2], y: d[k * 2 + 1] })));
      }
      approx.delete();
      if (q && checkQuad(q, w, h).ok) {
        if (!found.some((f) => same(f, q))) found.push(q);
        break;
      }
    }
    hull.delete();
    c.delete();
  }
  return found;
}

function warp(cv: any, gray: any, q: Quad, keep: (m: any) => any) {
  const srcPts = keep(cv.matFromArray(4, 1, cv.CV_32FC2, q.flatMap((p) => [p.x, p.y])));
  const dstPts = keep(cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, WARP, 0, WARP, WARP, 0, WARP]));
  const M = keep(cv.getPerspectiveTransform(srcPts, dstPts));
  const out = keep(new cv.Mat());
  cv.warpPerspective(gray, out, M, new cv.Size(WARP, WARP), cv.INTER_LINEAR, cv.BORDER_REPLICATE, new cv.Scalar());
  return out;
}

/**
 * Find the 10 horizontal and 10 vertical grid lines near their expected
 * positions. If enough are found with regular spacing the grid is "verified"
 * and cells are cut at the real lines; otherwise fall back to a uniform split.
 */
function findGridLines(cv: any, warped: any, keep: (m: any) => any) {
  const bin = keep(new cv.Mat());
  cv.adaptiveThreshold(warped, bin, 255, cv.ADAPTIVE_THRESH_MEAN_C, cv.THRESH_BINARY_INV, 15, 5);
  const len = Math.round(WARP / 12);
  const horiz = keep(new cv.Mat());
  const vert = keep(new cv.Mat());
  cv.morphologyEx(bin, horiz, cv.MORPH_OPEN, keep(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(len, 1))));
  cv.morphologyEx(bin, vert, cv.MORPH_OPEN, keep(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(1, len))));

  const rowProfile = new Float32Array(WARP);
  const colProfile = new Float32Array(WARP);
  const hd = horiz.data as Uint8Array, vd = vert.data as Uint8Array;
  for (let y = 0; y < WARP; y++) {
    for (let x = 0; x < WARP; x++) {
      const k = y * WARP + x;
      if (hd[k]) rowProfile[y]++;
      if (vd[k]) colProfile[x]++;
    }
  }
  const ys = fitLines(rowProfile);
  const xs = fitLines(colProfile);
  const verified = ys.verified && xs.verified;
  // Higher is better: verified first, then more lines found, then tighter fit.
  const score = (verified ? 1000 : 0) + (xs.found + ys.found) * 10 - (xs.offset + ys.offset);
  return { xs: verified ? xs.pos : uniform(), ys: verified ? ys.pos : uniform(), verified, score };
}

const uniform = () => Array.from({ length: 10 }, (_, k) => k * CELL);

function fitLines(profile: Float32Array) {
  const minStrength = WARP * 0.3; // a line must cover ≥30% of the grid
  const pos: (number | null)[] = [];
  for (let k = 0; k <= 9; k++) {
    const expected = k * CELL;
    const lo = Math.max(0, Math.floor(expected - 0.35 * CELL));
    const hi = Math.min(WARP - 1, Math.ceil(expected + 0.35 * CELL));
    let max = 0;
    for (let i = lo; i <= hi; i++) max = Math.max(max, profile[i]);
    if (max < minStrength) {
      pos.push(null);
      continue;
    }
    // Centre of mass of the strong part of the peak (thick lines span several px).
    let s = 0, m = 0;
    for (let i = lo; i <= hi; i++) if (profile[i] >= max * 0.5) (s += profile[i]), (m += profile[i] * i);
    pos.push(m / s);
  }
  const found = pos.filter((p) => p !== null).length;

  // Interpolate missing lines from their found neighbours (or the expected spacing).
  const filled = pos.map((p, k) => {
    if (p !== null) return p;
    let a = k - 1;
    while (a >= 0 && pos[a] === null) a--;
    let b = k + 1;
    while (b <= 9 && pos[b] === null) b++;
    if (a >= 0 && b <= 9) return pos[a]! + ((pos[b]! - pos[a]!) * (k - a)) / (b - a);
    if (a >= 0) return pos[a]! + (k - a) * CELL;
    if (b <= 9) return pos[b]! - (b - k) * CELL;
    return k * CELL;
  });

  const gaps = filled.slice(1).map((p, i) => p - filled[i]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
  // The outer border must sit at the warp edges: if the candidate is a page or
  // frame around the grid, the real border is inset and this check fails.
  const bordersFound = pos[0] !== null && pos[9] !== null;
  const verified = found >= 8 && bordersFound && mean > 0 && sd / mean < 0.15;
  // Mean distance (px) of found lines from where a perfect grid would put them.
  const offsets = pos.flatMap((p, k) => (p === null ? [] : [Math.abs(p - k * CELL)]));
  const offset = offsets.length ? offsets.reduce((a, b) => a + b, 0) / offsets.length : CELL;
  return { pos: filled.map((p) => Math.max(0, Math.min(WARP, p))), verified, found, offset };
}

/** Decide empty vs digit for each cell and normalize digit crops. */
function cutCells(gray: Uint8Array, xs: number[], ys: number[]): CvCell[] {
  const cells: CvCell[] = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const x0 = xs[c], x1 = xs[c + 1], y0 = ys[r], y1 = ys[r + 1];
      const insetX = (x1 - x0) * 0.1, insetY = (y1 - y0) * 0.1;
      cells.push(
        analyseCell(gray, Math.round(x0 + insetX), Math.round(y0 + insetY), Math.round(x1 - insetX), Math.round(y1 - insetY)),
      );
    }
  }
  return cells;
}

function analyseCell(gray: Uint8Array, x0: number, y0: number, x1: number, y1: number): CvCell {
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const px = new Uint8Array(w * h);
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = gray[(y0 + y) * WARP + (x0 + x)];
      px[y * w + x] = v;
      hist[v]++;
    }
  }

  // Low contrast → nothing printed here.
  const lo = percentile(hist, w * h, 0.05), hi = percentile(hist, w * h, 0.95);
  if (hi - lo < 40) return { kind: 'empty', confidence: 0.97 };

  const thr = otsu(hist, w * h);
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < px.length; i++) ink[i] = px[i] < thr ? 1 : 0;

  // 8-connected components; keep the one that looks like a digit.
  const labels = new Int32Array(w * h);
  const stack: number[] = [];
  let best: { label: number; x0: number; y0: number; x1: number; y1: number; area: number } | null = null;
  let next = 0;
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || labels[start]) continue;
    const label = ++next;
    let bx0 = w, by0 = h, bx1 = 0, by1 = 0, area = 0;
    labels[start] = label;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w, y = (p / w) | 0;
      area++;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (ink[q] && !labels[q]) {
            labels[q] = label;
            stack.push(q);
          }
        }
      }
    }
    const cw = bx1 - bx0 + 1, ch = by1 - by0 + 1;
    const cx = (bx0 + bx1) / 2 / w, cy = (by0 + by1) / 2 / h;
    const touches = bx0 === 0 || by0 === 0 || bx1 === w - 1 || by1 === h - 1;
    const looksLikeDigit =
      ch >= 0.35 * h && ch <= 0.98 * h && cw >= 0.06 * w && cw <= 0.9 * w &&
      cx > 0.2 && cx < 0.8 && cy > 0.2 && cy < 0.8 &&
      area >= 0.02 * w * h &&
      !(touches && (cw > 0.85 * w || ch > 0.95 * h)); // long grid-line remnant
    if (looksLikeDigit && (!best || area > best.area)) best = { label, x0: bx0, y0: by0, x1: bx1, y1: by1, area };
  }

  if (!best) return { kind: 'empty', confidence: next === 0 ? 0.95 : 0.8 };
  return { kind: 'digit', confidence: 1, tile: makeTile(labels, w, best) };
}

/** Scale the digit to 32 px tall, centred on a 48×48 white tile, dark ink. */
function makeTile(labels: Int32Array, w: number, b: { label: number; x0: number; y0: number; x1: number; y1: number }) {
  const tile = new Uint8Array(TILE * TILE).fill(255);
  const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
  const scale = Math.min(32 / bh, 40 / bw);
  const tw = Math.max(1, Math.round(bw * scale)), th = Math.max(1, Math.round(bh * scale));
  const ox = ((TILE - tw) / 2) | 0, oy = ((TILE - th) / 2) | 0;
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      // 2×2 supersampling for smooth edges.
      let hits = 0;
      for (const sy of [0.25, 0.75]) {
        for (const sx of [0.25, 0.75]) {
          const srcX = b.x0 + Math.min(bw - 1, Math.floor((x + sx) / scale));
          const srcY = b.y0 + Math.min(bh - 1, Math.floor((y + sy) / scale));
          if (labels[srcY * w + srcX] === b.label) hits++;
        }
      }
      tile[(oy + y) * TILE + ox + x] = 255 - hits * 63;
    }
  }
  return tile;
}

function percentile(hist: Uint32Array, total: number, p: number) {
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= total * p) return v;
  }
  return 255;
}

function otsu(hist: Uint32Array, total: number) {
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  let sumB = 0, wB = 0, best = 0, thr = 127;
  for (let v = 0; v < 256; v++) {
    wB += hist[v];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += v * hist[v];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) (best = between), (thr = v + 1);
  }
  return thr;
}
