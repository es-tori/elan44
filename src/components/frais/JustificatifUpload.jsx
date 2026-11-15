import { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Upload, Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { ACCEPT_ATTR, validateJustificatifFile } from '@/lib/fraisStatus';

export default function JustificatifUpload({ fraisId, onDone, label = 'Déposer le justificatif' }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const pick = async (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const error = validateJustificatifFile(file);
    if (error) {
      toast({ title: 'Fichier refusé', description: error, variant: 'destructive' });
      return;
    }
    setBusy(true);
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await base44.functions.invoke('stageFraisJustificatif', {
        action: 'upload',
        frais_id: fraisId,
        file_uri,
        file_name: file.name,
        mime: file.type,
        size: file.size,
      });
      toast({ title: 'Justificatif enregistré', description: 'En attente de vérification par le bureau.' });
      onDone && onDone();
    } catch (e) {
      toast({ title: 'Envoi impossible', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <input ref={inputRef} type="file" accept={ACCEPT_ATTR} className="hidden" onChange={pick} />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current && inputRef.current.click()} className="min-h-[36px]">
        {busy ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Upload className="w-4 h-4 mr-1.5" />}
        {busy ? 'Envoi…' : label}
      </Button>
    </>
  );
}