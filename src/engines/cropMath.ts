import type { FitMode, NormalizedCropRect, PipCorner, PipPosition } from '../types';

export const MIN_CROP_SIZE = 0.08;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Ensures crop rectangle stays strictly inside [0, 1] x [0, 1]
 * with at least MIN_CROP_SIZE width and height.
 */
export function clampCropRect(rect: NormalizedCropRect): NormalizedCropRect {
  const width = clamp(rect.width, MIN_CROP_SIZE, 1);
  const height = clamp(rect.height, MIN_CROP_SIZE, 1);
  const x = clamp(rect.x, 0, 1 - width);
  const y = clamp(rect.y, 0, 1 - height);
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    width: Number(width.toFixed(4)),
    height: Number(height.toFixed(4)),
  };
}

export interface CanvasDrawRects {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/**
 * Computes source and destination rectangles for ctx.drawImage so that the cropped
 * sign-language region renders crisply in either 'cover' (full-bleed crop) or
 * 'contain' (letterboxed full region) mode.
 */
export function computeCanvasDrawRects(
  videoWidth: number,
  videoHeight: number,
  cropInput: NormalizedCropRect,
  destWidth: number,
  destHeight: number,
  fitMode: FitMode
): CanvasDrawRects {
  const crop = clampCropRect(cropInput);
  const safeVw = Math.max(videoWidth, 1);
  const safeVh = Math.max(videoHeight, 1);
  const safeDw = Math.max(destWidth, 1);
  const safeDh = Math.max(destHeight, 1);

  let sx = crop.x * safeVw;
  let sy = crop.y * safeVh;
  let sw = crop.width * safeVw;
  let sh = crop.height * safeVh;

  const cropAspect = sw / sh;
  const destAspect = safeDw / safeDh;

  if (fitMode === 'cover') {
    if (cropAspect > destAspect) {
      // Crop is wider than destination -> trim left/right symmetrically
      const targetSw = sh * destAspect;
      sx += (sw - targetSw) / 2;
      sw = targetSw;
    } else {
      // Crop is taller than destination -> trim top/bottom symmetrically
      const targetSh = sw / destAspect;
      sy += (sh - targetSh) / 2;
      sh = targetSh;
    }
    return {
      sx,
      sy,
      sw,
      sh,
      dx: 0,
      dy: 0,
      dw: safeDw,
      dh: safeDh,
    };
  }

  // 'contain': keep entire cropped region visible without trimming
  let dw = safeDw;
  let dh = safeDh;
  let dx = 0;
  let dy = 0;

  if (cropAspect > destAspect) {
    dh = safeDw / cropAspect;
    dy = (safeDh - dh) / 2;
  } else {
    dw = safeDh * cropAspect;
    dx = (safeDw - dw) / 2;
  }

  return { sx, sy, sw, sh, dx, dy, dw, dh };
}

export interface IframeCropCss {
  /** Pixel width of the scaled inner 16:9 YouTube player */
  innerWidthPx: number;
  /** Pixel height of the scaled inner 16:9 YouTube player */
  innerHeightPx: number;
  /** Pixel offset left applied to inner player */
  offsetX: number;
  /** Pixel offset top applied to inner player */
  offsetY: number;
  /** Resulting effective magnification factor */
  zoomFactor: number;
}

/**
 * Computes exact pixel geometry to position a muted secondary YouTube IFrame inside
 * an overflow:hidden magnifier viewport so only the cropped interpreter region shows.
 */
export function computeIframeCropCss(
  cropInput: NormalizedCropRect,
  viewportWidth: number,
  viewportHeight: number,
  videoAspectRatio = 16 / 9,
  fitMode: FitMode = 'cover'
): IframeCropCss {
  const crop = clampCropRect(cropInput);
  const vw = Math.max(viewportWidth, 1);
  const vh = Math.max(viewportHeight, 1);

  // If the full video had width W and height W / videoAspectRatio:
  // Cropped width = W * crop.width, cropped height = (W / videoAspectRatio) * crop.height
  // To match viewport width: W_by_width = vw / crop.width
  // To match viewport height: W_by_height = (vh * videoAspectRatio) / crop.height
  const widthForHorizontalFit = vw / crop.width;
  const widthForVerticalFit = (vh * videoAspectRatio) / crop.height;

  const innerWidthPx =
    fitMode === 'cover'
      ? Math.max(widthForHorizontalFit, widthForVerticalFit)
      : Math.min(widthForHorizontalFit, widthForVerticalFit);
  const innerHeightPx = innerWidthPx / videoAspectRatio;

  const cropCenterX = (crop.x + crop.width / 2) * innerWidthPx;
  const cropCenterY = (crop.y + crop.height / 2) * innerHeightPx;

  const offsetX = vw / 2 - cropCenterX;
  const offsetY = vh / 2 - cropCenterY;

  return {
    innerWidthPx,
    innerHeightPx,
    offsetX,
    offsetY,
    zoomFactor: Number((1 / Math.max(crop.width, crop.height)).toFixed(2)),
  };
}

/**
 * Resolves PiP pixel box coordinates inside a stage container with safe margin.
 */
export function resolvePipBox(
  pip: PipPosition,
  stageWidth: number,
  stageHeight: number,
  margin = 16
): { left: number; top: number; width: number; height: number } {
  const maxW = Math.max(160, stageWidth - margin * 2);
  const maxH = Math.max(140, stageHeight - margin * 2);
  const width = clamp(pip.widthPx, 160, maxW);
  const height = clamp(pip.heightPx, 140, maxH);

  const cornerPositions: Record<Exclude<PipCorner, 'custom'>, { left: number; top: number }> = {
    'top-left': { left: margin, top: margin },
    'top-right': { left: stageWidth - width - margin, top: margin },
    'bottom-left': { left: margin, top: stageHeight - height - margin },
    'bottom-right': {
      left: stageWidth - width - margin,
      top: stageHeight - height - margin,
    },
  };

  if (pip.corner !== 'custom') {
    const pos = cornerPositions[pip.corner];
    return {
      left: clamp(pos.left, margin, Math.max(margin, stageWidth - width - margin)),
      top: clamp(pos.top, margin, Math.max(margin, stageHeight - height - margin)),
      width,
      height,
    };
  }

  const left = clamp(
    pip.xRatio * stageWidth,
    margin,
    Math.max(margin, stageWidth - width - margin)
  );
  const top = clamp(
    pip.yRatio * stageHeight,
    margin,
    Math.max(margin, stageHeight - height - margin)
  );
  return { left, top, width, height };
}
