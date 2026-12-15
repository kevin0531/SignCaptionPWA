import { describe, expect, it } from 'vitest';
import {
  clampCropRect,
  computeCanvasDrawRects,
  computeIframeCropCss,
  MIN_CROP_SIZE,
  resolvePipBox,
} from '../src/engines/cropMath';

describe('cropMath', () => {
  it('clamps out-of-bounds and too-small crop rectangles safely inside [0,1]', () => {
    const clamped = clampCropRect({ x: -0.2, y: 0.96, width: 0.02, height: 0.03 });
    expect(clamped.x).toBe(0);
    expect(clamped.width).toBe(MIN_CROP_SIZE);
    expect(clamped.height).toBe(MIN_CROP_SIZE);
    expect(clamped.y + clamped.height).toBeLessThanOrEqual(1);
  });

  it('computes cover canvas draw rects filling full destination with symmetric trim', () => {
    const r = computeCanvasDrawRects(
      1920,
      1080,
      { x: 0.7, y: 0.5, width: 0.3, height: 0.5 },
      400,
      400,
      'cover'
    );
    expect(r.dx).toBe(0);
    expect(r.dy).toBe(0);
    expect(r.dw).toBe(400);
    expect(r.dh).toBe(400);
    expect(Math.abs(r.sw / r.sh - 1)).toBeLessThan(0.01);
  });

  it('computes contain canvas draw rects preserving entire crop without trimming', () => {
    const r = computeCanvasDrawRects(
      1280,
      720,
      { x: 0.75, y: 0.5, width: 0.25, height: 0.5 },
      600,
      300,
      'contain'
    );
    expect(r.sw).toBeCloseTo(320, 1);
    expect(r.sh).toBeCloseTo(360, 1);
    expect(r.dh).toBeCloseTo(300, 1);
    expect(r.dx).toBeGreaterThan(0);
  });

  it('computes YouTube dual-iframe CSS crop offsets centering the interpreter box', () => {
    const css = computeIframeCropCss(
      { x: 0.72, y: 0.56, width: 0.25, height: 0.4 },
      400,
      320,
      16 / 9,
      'cover'
    );
    expect(css.innerWidthPx).toBeGreaterThan(400);
    expect(css.innerHeightPx).toBeGreaterThan(320);
    // Center of cropped region maps exactly to center of viewport (200, 160)
    const mappedCenterX = css.offsetX + (0.72 + 0.25 / 2) * css.innerWidthPx;
    const mappedCenterY = css.offsetY + (0.56 + 0.4 / 2) * css.innerHeightPx;
    expect(mappedCenterX).toBeCloseTo(200, 1);
    expect(mappedCenterY).toBeCloseTo(160, 1);
    expect(css.zoomFactor).toBeGreaterThan(2);
  });

  it('resolves PiP corner snapping inside stage bounds with margin', () => {
    const box = resolvePipBox(
      { corner: 'bottom-right', xRatio: 0, yRatio: 0, widthPx: 300, heightPx: 240 },
      1000,
      600,
      16
    );
    expect(box.left).toBe(1000 - 300 - 16);
    expect(box.top).toBe(600 - 240 - 16);
  });
});
