import { useRef, useState } from 'react';
import { clampCropRect, MIN_CROP_SIZE } from '../engines/cropMath';
import { DEFAULT_CROP_RECT, type NormalizedCropRect } from '../types';
import { KubaiIcon } from './KubaiIcon';

type DragKind =
  | 'move'
  | 'draw'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se'
  | 'n'
  | 's'
  | 'w'
  | 'e';

interface CropSelectorOverlayProps {
  crop: NormalizedCropRect;
  onChangeCrop: (next: NormalizedCropRect) => void;
  onConfirm: () => void;
  onCancel?: () => void;
  onboardingStep?: number;
}

export function CropSelectorOverlay({
  crop,
  onChangeCrop,
  onConfirm,
  onCancel,
  onboardingStep,
}: CropSelectorOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<{
    kind: DragKind;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    initialCrop: NormalizedCropRect;
  } | null>(null);

  const getRelativePoint = (clientX: number, clientY: number) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { rx: 0, ry: 0, width: 1, height: 1 };
    }
    return {
      rx: Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1),
      ry: Math.min(Math.max((clientY - rect.top) / rect.height, 0), 1),
      width: rect.width,
      height: rect.height,
    };
  };

  const beginDrag = (e: React.PointerEvent, kind: DragKind) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const pt = getRelativePoint(e.clientX, e.clientY);
    setDragging({
      kind,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: pt.rx,
      originY: pt.ry,
      initialCrop: { ...crop },
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    e.preventDefault();
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    const dx = (e.clientX - dragging.startClientX) / rect.width;
    const dy = (e.clientY - dragging.startClientY) / rect.height;
    const init = dragging.initialCrop;

    if (dragging.kind === 'draw') {
      const pt = getRelativePoint(e.clientX, e.clientY);
      const x = Math.min(dragging.originX, pt.rx);
      const y = Math.min(dragging.originY, pt.ry);
      const width = Math.max(Math.abs(pt.rx - dragging.originX), MIN_CROP_SIZE);
      const height = Math.max(Math.abs(pt.ry - dragging.originY), MIN_CROP_SIZE);
      onChangeCrop(clampCropRect({ x, y, width, height }));
      return;
    }

    if (dragging.kind === 'move') {
      onChangeCrop(
        clampCropRect({
          x: init.x + dx,
          y: init.y + dy,
          width: init.width,
          height: init.height,
        })
      );
      return;
    }

    let left = init.x;
    let right = init.x + init.width;
    let top = init.y;
    let bottom = init.y + init.height;

    if (dragging.kind.includes('w')) left = Math.min(left + dx, right - MIN_CROP_SIZE);
    if (dragging.kind.includes('e')) right = Math.max(right + dx, left + MIN_CROP_SIZE);
    if (dragging.kind.includes('n')) top = Math.min(top + dy, bottom - MIN_CROP_SIZE);
    if (dragging.kind.includes('s')) bottom = Math.max(bottom + dy, top + MIN_CROP_SIZE);

    onChangeCrop(
      clampCropRect({
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
      })
    );
  };

  const handlePointerUp = () => {
    setDragging(null);
  };

  const handleBtnClass =
    'absolute z-20 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0E131B] bg-[var(--reticle-stroke)] shadow-lg';

  return (
    <div
      ref={overlayRef}
      onPointerDown={(e) => beginDrag(e, 'draw')}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="touch-none-surface absolute inset-0 z-30 cursor-crosshair bg-black/55"
      role="region"
      aria-label="手語翻譯員區域框選器"
    >
      {/* Top 3-step guidance bar */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute left-3 right-3 top-3 z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--accent-lens)] bg-[var(--bg-canvas)]/95 px-4 py-2.5 shadow-xl"
      >
        <div className="flex items-center gap-2.5 text-base font-medium text-[var(--ink-primary)]">
          <KubaiIcon name="focus" size={22} className="text-[var(--accent-lens)]" />
          <span>
            {onboardingStep === 2
              ? '步驟 2 / 3：拖曳或拉動四角框住「手語翻譯員」位置'
              : '拖曳畫面或拉動黃色控點，精準框住手語翻譯員'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeCrop({ ...DEFAULT_CROP_RECT })}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-base hover:bg-[var(--bg-elevated)]"
          >
            <KubaiIcon name="rotate-ccw" size={18} />
            預設右下角
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-base hover:bg-[var(--bg-elevated)]"
            >
              取消
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--accent-lens)] px-4 py-1.5 text-base font-bold text-[var(--accent-lens-ink)] hover:brightness-105"
          >
            <KubaiIcon name="check" size={18} />
            完成框選
          </button>
        </div>
      </div>

      {/* Optical Reticle Selection Frame */}
      <div
        onPointerDown={(e) => beginDrag(e, 'move')}
        style={{
          left: `${crop.x * 100}%`,
          top: `${crop.y * 100}%`,
          width: `${crop.width * 100}%`,
          height: `${crop.height * 100}%`,
        }}
        className="absolute z-10 cursor-move border-2 border-[var(--reticle-stroke)] bg-transparent shadow-[0_0_0_9999px_rgba(7,10,16,0.52)]"
      >
        <span className="reticle-corner reticle-tl" />
        <span className="reticle-corner reticle-tr" />
        <span className="reticle-corner reticle-bl" />
        <span className="reticle-corner reticle-br" />

        {/* Center badge */}
        <div className="pointer-events-none flex h-full w-full items-center justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-canvas)]/90 px-3 py-1 text-base font-semibold text-[var(--accent-lens)]">
            <KubaiIcon name="move" size={18} />
            手語放大框
          </span>
        </div>

        {/* 4 large corner drag handles (36px touch-friendly for phone & Apple Pencil) */}
        <button
          type="button"
          aria-label="調整左上角"
          onPointerDown={(e) => beginDrag(e, 'nw')}
          style={{ left: '0%', top: '0%' }}
          className={`${handleBtnClass} cursor-nwse-resize`}
        />
        <button
          type="button"
          aria-label="調整右上角"
          onPointerDown={(e) => beginDrag(e, 'ne')}
          style={{ left: '100%', top: '0%' }}
          className={`${handleBtnClass} cursor-nesw-resize`}
        />
        <button
          type="button"
          aria-label="調整左下角"
          onPointerDown={(e) => beginDrag(e, 'sw')}
          style={{ left: '0%', top: '100%' }}
          className={`${handleBtnClass} cursor-nesw-resize`}
        />
        <button
          type="button"
          aria-label="調整右下角"
          onPointerDown={(e) => beginDrag(e, 'se')}
          style={{ left: '100%', top: '100%' }}
          className={`${handleBtnClass} cursor-nwse-resize`}
        />
      </div>
    </div>
  );
}
