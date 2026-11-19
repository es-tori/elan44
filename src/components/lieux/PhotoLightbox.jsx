import { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { Image } from '@/components/ui/image';

export default function PhotoLightbox({ photos, startIndex = 0, onClose }) {
  const [index, setIndex] = useState(startIndex);
  const touchStartX = useRef(null);
  const count = photos.length;
  const multiple = count > 1;

  const go = (dir) => setIndex((i) => (i + dir + count) % count);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1) % count);
      if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 + count) % count);
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [count, onClose]);

  if (!count) return null;

  const onTouchStart = (e) => { touchStartX.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (touchStartX.current === null) return;
    const delta = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) > 40) go(delta < 0 ? 1 : -1);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-slate-950/95"
      role="dialog"
      aria-modal="true"
      aria-label="Photo agrandie"
      onClick={onClose}
    >
      <div className="flex items-center justify-between px-4 pb-2 pt-[calc(env(safe-area-inset-top)+0.75rem)] text-white/70">
        <span className="text-sm tabular-nums">{multiple ? `${index + 1} / ${count}` : ''}</span>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onClose(); }}
          aria-label="Fermer"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full hover:bg-white/10 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {multiple && (
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Photo précédente"
            className="absolute left-2 z-10 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-slate-900/60 text-white hover:bg-slate-900/80"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        <Image
          src={photos[index].file_url}
          alt=""
          fittingType="fit"
          className="max-h-full max-w-full rounded-lg object-contain"
        />

        {multiple && (
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="Photo suivante"
            className="absolute right-2 z-10 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-slate-900/60 text-white hover:bg-slate-900/80"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>
    </div>
  );
}