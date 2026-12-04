import BinaryBitmap from '@zxing/library/esm/core/BinaryBitmap';
import DecodeHintType from '@zxing/library/esm/core/DecodeHintType';
import NotFoundException from '@zxing/library/esm/core/NotFoundException';
import HybridBinarizer from '@zxing/library/esm/core/common/HybridBinarizer';
import EAN13Reader from '@zxing/library/esm/core/oned/EAN13Reader';
import { HTMLCanvasElementLuminanceSource } from '@zxing/library/esm/browser/HTMLCanvasElementLuminanceSource';
import { isbn13 } from './catalog';

export function createImageReader() {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('바코드 이미지를 읽을 수 없습니다.');
  const reader = new EAN13Reader();
  const photoHints = new Map([[DecodeHintType.TRY_HARDER, true]]);

  return (source: HTMLImageElement | HTMLVideoElement) => {
    const isPhoto = source instanceof HTMLImageElement;
    const width = isPhoto ? source.naturalWidth : source.videoWidth;
    const height = isPhoto ? source.naturalHeight : source.videoHeight;
    if (!width || !height) return null;
    const scale = Math.min(1, (isPhoto ? 1800 : 960) / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    context.drawImage(source, 0, 0, w, h);
    const luminance = new HTMLCanvasElementLuminanceSource(canvas);
    try {
      const result = reader.decode(new BinaryBitmap(new HybridBinarizer(luminance)), isPhoto ? photoHints : undefined);
      return isbn13(result.getText());
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  };
}
