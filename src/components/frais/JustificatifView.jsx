import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Paperclip, Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function JustificatifView({ fraisId, label = 'Consulter le justificatif' }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const open = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await base44.functions.invoke('stageFraisJustificatif', { action: 'sign', frais_id: fraisId });
      const url = res?.data?.signed_url;
      if (!url) throw new Error('Lien indisponible');
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      toast({ title: 'Justificatif inaccessible', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={open}
      disabled={busy}
      className="min-h-[36px] inline-flex items-center gap-1.5 text-sm text-amber-700 hover:underline disabled:opacity-60"
    >
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
      {label}
    </button>
  );
}