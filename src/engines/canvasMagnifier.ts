import type { FitMode, NormalizedCropRect } from '../types';
import { computeCanvasDrawRects } from './cropMath';

export interface CanvasMagnifierOptions {
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  getCrop: () => NormalizedCropRect;
  getFitMode: () => FitMode;
  mirrorHorizontal?: boolean;
  smoothFactor?: number;
}

export function startCanvasMagnifier(options: CanvasMagnifierOptions): () => void {
  const { video, canvas, getCrop, getFitMode, mirrorHorizontal = false, smoothFactor = 0.25 } =
    options;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return () => {};

  let running = true;
  let rafId = 0;
  let rvfcId = 0;

  let smoothedCrop = { ...getCrop() };

  const syncCanvasResolution = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
  };

  const drawFrame = () => {
    if (!running) return;
    syncCanvasResolution();

    const dw = canvas.width;
    const dh = canvas.height;

    const target = getCrop();
    if (smoothFactor > 0 && smoothFactor < 1) {
      smoothedCrop = {
        x: smoothedCrop.x + (target.x - smoothedCrop.x) * smoothFactor,
        y: smoothedCrop.y + (target.y - smoothedCrop.y) * smoothFactor,
        width: smoothedCrop.width + (target.width - smoothedCrop.width) * smoothFactor,
        height: smoothedCrop.height + (target.height - smoothedCrop.height) * smoothFactor,
      };
    } else {
      smoothedCrop = target;
    }

    ctx.fillStyle = '#090D14';
    ctx.fillRect(0, 0, dw, dh);

    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      const r = computeCanvasDrawRects(
        video.videoWidth,
        video.videoHeight,
        smoothedCrop,
        dw,
        dh,
        getFitMode()
      );
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (mirrorHorizontal) {
        ctx.translate(dw, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
      ctx.restore();
    }
  };

  const scheduleNext = () => {
    if (!running) return;
    if (typeof video.requestVideoFrameCallback === 'function' && !video.paused) {
      rvfcId = video.requestVideoFrameCallback(() => {
        drawFrame();
        scheduleNext();
      });
    } else {
      rafId = requestAnimationFrame(() => {
        drawFrame();
        scheduleNext();
      });
    }
  };

  const ro = new ResizeObserver(() => {
    drawFrame();
  });
  ro.observe(canvas);

  const onPlay = () => {
    drawFrame();
  };
  video.addEventListener('play', onPlay);
  video.addEventListener('seeked', onPlay);

  drawFrame();
  scheduleNext();

  return () => {
    running = false;
    ro.disconnect();
    video.removeEventListener('play', onPlay);
    video.removeEventListener('seeked', onPlay);
    if (rafId) cancelAnimationFrame(rafId);
    if (rvfcId && typeof video.cancelVideoFrameCallback === 'function') {
      video.cancelVideoFrameCallback(rvfcId);
    }
  };
}
