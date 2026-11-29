import { AppError } from '../shared/errors';

const MAX_BYTES = 25 * 1024 * 1024;
const MAX_SIDE = 1200;

/** A user photo, decoded (EXIF-rotated) and downscaled. Never leaves the device. */
export interface LoadedImage {
  url: string; // object URL for display
  width: number;
  height: number;
  /** Fresh pixel copy (safe to transfer to a worker). */
  getImageData(): ImageData;
  dispose(): void;
}

export async function loadImage(file: Blob): Promise<LoadedImage> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new AppError('bad-file', 'That file isn’t an image. Please choose a JPEG or PNG photo.', { cause: new Error(`type=${file.type}`) });
  }
  if (file.size > MAX_BYTES) {
    throw new AppError('too-large', 'That image is larger than 25 MB. Please use a smaller photo.', { cause: new Error(`size=${file.size}`) });
  }

  const source = await decode(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(source.width, source.height));
  const width = Math.round(source.width * scale);
  const height = Math.round(source.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source.image, 0, 0, width, height);
  source.close();

  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new AppError('bad-file', 'Could not process this image.'))), 'image/jpeg', 0.92),
  );
  const url = URL.createObjectURL(blob);

  return {
    url,
    width,
    height,
    getImageData: () => ctx.getImageData(0, 0, width, height),
    dispose: () => URL.revokeObjectURL(url),
  };
}

async function decode(file: Blob): Promise<{ image: CanvasImageSource; width: number; height: number; close(): void }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { image: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  } catch (firstError) {
    // Fallback (e.g. HEIC on Safari decodes via <img> but not createImageBitmap).
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { image: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
    } catch {
      URL.revokeObjectURL(url);
      throw /hei[cf]/i.test(file.type)
        ? new AppError('heic', 'This browser can’t open HEIC photos. Please export the photo as JPEG or PNG.', { cause: firstError })
        : new AppError('bad-file', 'This image couldn’t be opened. Try a JPEG or PNG.', { cause: firstError });
    }
  }
}
