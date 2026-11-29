/**
 * Digit recognition with Tesseract.js (self-hosted worker, core and language data).
 * All digit tiles are laid out on one strip and recognized in a single pass;
 * only slots that come back missing or low-confidence are re-read one by one.
 */
import { createWorker, OEM, PSM, type Worker as OcrWorker } from 'tesseract.js';
import { TILE } from './cv-types';

export interface DigitRead {
  value: number; // 0 = unreadable
  confidence: number; // 0..1
  alternatives: { value: number; confidence: number }[];
}

const GAP = 24;
const PAD = 16;
const LOW = 0.6;

let ocr: Promise<OcrWorker> | null = null;

export function initOcr(vendorUrl: string): Promise<OcrWorker> {
  ocr ??= createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: new URL('tesseract/worker.min.js', vendorUrl).href,
    corePath: new URL('tesseract/core/', vendorUrl).href,
    langPath: new URL('tesseract/lang', vendorUrl).href,
    workerBlobURL: false,
    gzip: true,
  }).then(async (w) => {
    await w.setParameters({ tessedit_char_whitelist: '123456789' });
    return w;
  });
  ocr.catch(() => (ocr = null));
  return ocr;
}

export async function recognizeTiles(tiles: Uint8Array[], vendorUrl: string): Promise<DigitRead[]> {
  const w = await initOcr(vendorUrl);
  if (!tiles.length) return [];
  const step = TILE + GAP;
  const strip = makeCanvas(PAD * 2 + tiles.length * step - GAP, TILE + PAD * 2);
  tiles.forEach((t, i) => drawTile(strip, t, PAD + i * step, PAD));

  await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
  const { data } = await w.recognize(strip, {}, { text: true, tsv: true });

  // Map each recognized character back to the tile whose centre it falls on.
  const fromStrip: ({ value: number; confidence: number } | null | 'collision')[] = tiles.map(() => null);
  for (const word of parseTsvWords(data.tsv ?? '')) {
    const digits = word.text.replace(/[^1-9]/g, '');
    digits.split('').forEach((ch, k) => {
      const cx = word.left + ((k + 0.5) * word.width) / digits.length;
      const slot = Math.round((cx - PAD - TILE / 2) / step);
      if (slot < 0 || slot >= tiles.length || Math.abs(cx - (PAD + slot * step + TILE / 2)) > step / 2) return;
      fromStrip[slot] = fromStrip[slot] === null ? { value: Number(ch), confidence: word.conf / 100 } : 'collision';
    });
  }

  const out: DigitRead[] = [];
  let singleMode = false;
  for (let i = 0; i < tiles.length; i++) {
    const s = fromStrip[i];
    const first = s && s !== 'collision' ? s : null;
    if (first && first.confidence >= LOW) {
      out.push({ ...first, alternatives: [] });
      continue;
    }
    // Re-read this tile on its own.
    if (!singleMode) {
      await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_CHAR });
      singleMode = true;
    }
    const one = makeCanvas(TILE + PAD * 2, TILE + PAD * 2);
    drawTile(one, tiles[i], PAD, PAD);
    const r = await w.recognize(one);
    const ch = (r.data.text ?? '').replace(/[^1-9]/g, '')[0];
    const second = ch ? { value: Number(ch), confidence: (r.data.confidence ?? 0) / 100 } : null;

    const reads = [first, second].filter((x): x is { value: number; confidence: number } => !!x);
    reads.sort((a, b) => b.confidence - a.confidence);
    const best = reads[0];
    out.push(
      best
        ? { ...best, alternatives: reads.slice(1).filter((a) => a.value !== best.value) }
        : { value: 0, confidence: 0, alternatives: [] },
    );
  }
  return out;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  return c;
}

function drawTile(canvas: HTMLCanvasElement, tile: Uint8Array, x: number, y: number) {
  const img = new ImageData(TILE, TILE);
  for (let i = 0; i < tile.length; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = tile[i];
    img.data[i * 4 + 3] = 255;
  }
  canvas.getContext('2d')!.putImageData(img, x, y);
}

/** Word rows (level 5) of Tesseract's TSV output. */
function parseTsvWords(tsv: string) {
  const words: { left: number; width: number; conf: number; text: string }[] = [];
  for (const line of tsv.split('\n')) {
    const f = line.split('\t');
    if (f.length < 12 || f[0] !== '5') continue;
    const text = f.slice(11).join('\t').trim();
    if (text) words.push({ left: +f[6], width: +f[8], conf: Math.max(0, +f[10]), text });
  }
  return words;
}
