import { useState, useRef } from 'react';
import { useIsMobile } from '@/hooks/use-mobile';
import { Loader2, ArrowDown } from 'lucide-react';

const THRESHOLD = 60;

export default function PullToRefresh({ onRefresh, children }) {
  const isMobile = useIsMobile();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef(0);
  const pulling = useRef(false);

  const onTouchStart = (e) => {
    if (window.scrollY <= 0 && !refreshing) {
      startY.current = e.touches[0].clientY;
      pulling.current = true;
    }
  };

  const onTouchMove = (e) => {
    if (!pulling.current || refreshing) return;
    const delta = e.touches[0].clientY - startY.current;
    if (delta > 0 && window.scrollY <= 0) {
      setPull(Math.min(delta * 0.4, 100));
    }
  };

  const onTouchEnd = async () => {
    if (!pulling.current) return;
    pulling.current = false;
    if (pull >= THRESHOLD) {
      setRefreshing(true);
      setPull(0);
      try { await onRefresh(); } finally { setRefreshing(false); }
    } else {
      setPull(0);
    }
  };

  if (!isMobile) return children;

  const offset = refreshing ? THRESHOLD : pull;

  return (
    <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      <div
        className="flex items-center justify-center overflow-hidden"
        style={{ height: offset, transition: pulling.current ? 'none' : 'height 0.2s ease' }}
      >
        {refreshing ? (
          <Loader2 className="w-6 h-6 text-amber-500 animate-spin" />
        ) : offset > 5 ? (
          <ArrowDown className={`w-6 h-6 text-slate-400 transition-transform duration-200 ${offset >= THRESHOLD ? 'rotate-180 text-amber-500' : ''}`} />
        ) : null}
      </div>
      {children}
    </div>
  );
}