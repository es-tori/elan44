import { useState } from 'react';
import { useIsMobile } from '@/hooks/use-mobile';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from '@/components/ui/drawer';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function MobileSelect({ value, onChange, options, placeholder = '—', className, disabled }) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const baseClass = cn('w-full rounded-md border border-slate-200 bg-white px-3 text-sm', disabled && 'opacity-50 cursor-not-allowed', className || 'h-9');

  if (!isMobile) {
    return (
      <select className={baseClass} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }

  const selected = options.find((o) => o.value === value);

  return (
    <>
      <button
        type="button"
        onClick={() => !disabled && setOpen(true)}
        disabled={disabled}
        className={cn(baseClass, 'flex items-center justify-between text-left', !selected && 'text-slate-400')}
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="max-h-[70vh]">
          <DrawerHeader className="pb-2">
            <DrawerTitle className="text-base text-left">{placeholder}</DrawerTitle>
            <DrawerDescription className="sr-only">Choisissez une option</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto px-2 pb-[env(safe-area-inset-bottom)] mb-2">
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => { onChange(o.value); setOpen(false); }}
                className={cn(
                  'w-full flex items-center justify-between px-4 py-3 rounded-lg text-sm text-left',
                  o.value === value ? 'bg-amber-50 text-amber-700 font-medium' : 'text-slate-700 hover:bg-slate-50'
                )}
              >
                <span className="truncate">{o.label}</span>
                {o.value === value && <Check className="w-4 h-4 shrink-0" />}
              </button>
            ))}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}