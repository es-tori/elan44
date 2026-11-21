import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Eraser } from 'lucide-react';

const EXPORT_WIDTH = 900;
const EXPORT_HEIGHT = 300;

// Les tracés sont mémorisés en coordonnées relatives (0 → 1) : ils survivent
// à une rotation du téléphone ou à un redimensionnement, puis sont redessinés.
function paint(ctx, strokes, width, height, lineWidth) {
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#0f172a';
  strokes.forEach((stroke) => {
    if (!stroke.length) return;
    if (stroke.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke[0].x * width, stroke[0].y * height, lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    stroke.forEach((point, index) => {
      const x = point.x * width;
      const y = point.y * height;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
}

export default function SignaturePad({ value, onChange, disabled = false }) {
  const canvasRef = useRef(null);
  const strokesRef = useRef([]);
  const drawingRef = useRef(null);
  const [hasInk, setHasInk] = useState(Boolean(value));

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rect.width, rect.height);
    paint(ctx, strokesRef.current, rect.width, rect.height, 2);
  }, []);

  useEffect(() => {
    redraw();
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => redraw());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [redraw]);

  useEffect(() => {
    if (!value && strokesRef.current.length) {
      strokesRef.current = [];
      drawingRef.current = null;
      setHasInk(false);
      redraw();
    }
  }, [value, redraw]);

  const exportDataUrl = () => {
    if (!strokesRef.current.length) return null;
    const canvas = document.createElement('canvas');
    canvas.width = EXPORT_WIDTH;
    canvas.height = EXPORT_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);
    paint(ctx, strokesRef.current, EXPORT_WIDTH, EXPORT_HEIGHT, 3);
    return canvas.toDataURL('image/png');
  };

  const pointFrom = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1),
      y: Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1),
    };
  };

  const start = (event) => {
    if (disabled) return;
    event.preventDefault();
    canvasRef.current?.setPointerCapture?.(event.pointerId);
    const stroke = [pointFrom(event)];
    drawingRef.current = stroke;
    strokesRef.current = [...strokesRef.current, stroke];
    redraw();
  };

  const move = (event) => {
    if (!drawingRef.current || disabled) return;
    event.preventDefault();
    drawingRef.current.push(pointFrom(event));
    redraw();
  };

  const end = () => {
    if (!drawingRef.current) return;
    drawingRef.current = null;
    setHasInk(true);
    onChange(exportDataUrl());
  };

  const clear = () => {
    strokesRef.current = [];
    drawingRef.current = null;
    setHasInk(false);
    redraw();
    onChange(null);
  };

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-lg border border-slate-300 bg-white">
        <canvas
          ref={canvasRef}
          className="block h-40 w-full touch-none cursor-crosshair"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          onPointerCancel={end}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500">
          {hasInk ? 'Signature enregistrée' : 'Signez avec le doigt, un stylet ou la souris'}
        </span>
        <Button type="button" variant="outline" size="sm" onClick={clear} disabled={disabled || !hasInk}>
          <Eraser className="w-4 h-4 mr-1.5" />Effacer
        </Button>
      </div>
    </div>
  );
}