import type { Quad } from './types';

/** Size of the normalized digit tile the OpenCV worker hands to OCR. */
export const TILE = 48;

export interface CvCell {
  kind: 'empty' | 'digit';
  confidence: number;
  tile?: Uint8Array; // TILE×TILE grayscale, dark digit on white
}

export interface CvResult {
  status: 'ok' | 'grid-not-found';
  corners: Quad | null;
  gridVerified: boolean;
  cells: CvCell[];
  timings: Record<string, number>;
}
