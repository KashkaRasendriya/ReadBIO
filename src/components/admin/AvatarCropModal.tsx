import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface AvatarCropModalProps {
  file: File;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string, filename: string) => void;
}

const DEFAULT_CROP_VIEW_SIZE = 240;
const OUTPUT_SIZE = 400;

function computeCropViewSize(): number {
  if (typeof window === 'undefined') return DEFAULT_CROP_VIEW_SIZE;
  return Math.max(168, Math.min(DEFAULT_CROP_VIEW_SIZE, window.innerWidth - 128));
}

/**
 * Circular avatar crop modal with:
 * - Cancellation guard & guaranteed URL.revokeObjectURL on cleanup (fixes B3)
 * - Catch block & user-facing error banner instead of unhandled promise rejection (fixes B3)
 * - Escape key support & responsive small-screen crop circle
 */
export default function AvatarCropModal({ file, onCancel, onConfirm }: AvatarCropModalProps) {
  const [cropViewSize, setCropViewSize] = useState<number>(computeCropViewSize);
  const [imageUrl, setImageUrl] = useState('');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onResize = () => setCropViewSize(computeCropViewSize());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const objectUrl = URL.createObjectURL(file);
    setImageUrl(objectUrl);
    setNaturalSize(null);
    setError('');

    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    img.onerror = () => {
      if (cancelled) return;
      setError('Failed to decode the selected image. Please choose a valid JPEG, PNG, WebP, or AVIF photo.');
    };
    img.src = objectUrl;

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) {
        onCancel();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [exporting, onCancel]);

  const baseScale = naturalSize
    ? Math.max(cropViewSize / naturalSize.w, cropViewSize / naturalSize.h)
    : 1;
  const displayW = naturalSize ? naturalSize.w * baseScale * zoom : cropViewSize;
  const displayH = naturalSize ? naturalSize.h * baseScale * zoom : cropViewSize;

  const clampOffset = (x: number, y: number, currentZoom = zoom) => {
    if (!naturalSize) return { x: 0, y: 0 };
    const w = naturalSize.w * baseScale * currentZoom;
    const h = naturalSize.h * baseScale * currentZoom;
    const maxX = Math.max(0, (w - cropViewSize) / 2);
    const maxY = Math.max(0, (h - cropViewSize) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.max(1, Math.min(3, nextZoom));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!naturalSize) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: offset.x,
      startY: offset.y,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.pointerX;
    const dy = e.clientY - dragStartRef.current.pointerY;
    setOffset(clampOffset(dragStartRef.current.startX + dx, dragStartRef.current.startY + dy));
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleApply = async () => {
    if (!naturalSize || !imageUrl) return;
    setExporting(true);
    setError('');
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to process image.'));
        img.src = imageUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context is unavailable.');

      const ratio = OUTPUT_SIZE / cropViewSize;
      const drawW = displayW * ratio;
      const drawH = displayH * ratio;
      const dx = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
      const dy = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, dx, dy, drawW, drawH);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      onConfirm(dataUrl, file.name);
    } catch (err: any) {
      setError(err?.message || 'Unable to crop profile photo. Please try another image.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust profile photo"
    >
      <div className="my-auto w-full max-w-sm rounded-2xl border border-border bg-background p-4 sm:p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-border/60 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-headings">Adjust Profile Photo</h3>
            <p className="text-xs text-muted-foreground">
              Drag photo &amp; adjust zoom for 400&times;400px output
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted-foreground/20 hover:text-headings cursor-pointer"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col items-center gap-4">
          <div className="relative flex items-center justify-center rounded-2xl border border-border/60 bg-muted-foreground/10 p-4 w-full">
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ width: cropViewSize, height: cropViewSize }}
              className={`relative overflow-hidden rounded-full border-2 border-headings/60 shadow-inner select-none touch-none ${
                dragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              {imageUrl && naturalSize && (
                <img
                  src={imageUrl}
                  alt="Preview crop"
                  draggable={false}
                  style={{
                    width: displayW,
                    height: displayH,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    left: '50%',
                    top: '50%',
                    transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                  }}
                  className="pointer-events-none absolute select-none"
                />
              )}
            </div>

            <span className="pointer-events-none absolute bottom-2 right-2.5 inline-flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-[10px] text-muted-foreground backdrop-blur-sm">
              <Move className="h-3 w-3" />
              Drag
            </span>
          </div>

          <div className="flex w-full flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Zoom</span>
              <span className="font-mono text-headings">{zoom.toFixed(2)}&times;</span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleZoomChange(zoom - 0.15)}
                className="rounded-full border border-border p-1.5 text-muted-foreground hover:text-headings cursor-pointer"
                aria-label="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.02}
                value={zoom}
                onChange={(e) => handleZoomChange(Number(e.target.value))}
                className="w-full accent-headings cursor-pointer"
              />
              <button
                type="button"
                onClick={() => handleZoomChange(zoom + 0.15)}
                className="rounded-full border border-border p-1.5 text-muted-foreground hover:text-headings cursor-pointer"
                aria-label="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4">
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setOffset({ x: 0, y: 0 });
            }}
            className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-headings cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-foreground hover:text-headings cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={exporting || !naturalSize}
              onClick={handleApply}
              className="rounded-full bg-headings px-4 py-1.5 text-xs font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {exporting ? 'Processing...' : 'Apply Photo'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
