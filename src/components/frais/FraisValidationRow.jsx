import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { formatEUR, formatDateShort } from '@/lib/format';
import { hasJustificatif, effectiveFraisStatus } from '@/lib/fraisStatus';
import FraisStatusBadge, { HistoryList } from '@/components/frais/FraisStatusBadge';
import JustificatifView from '@/components/frais/JustificatifView';
import { CheckCircle2, History, MessageSquareWarning } from 'lucide-react';

export default function FraisValidationRow({ frais, memberName, stageLabel, onChanged }) {
  const [comment, setComment] = useState('');
  const [askOpen, setAskOpen] = useState(false);
  const [histOpen, setHistOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const call = async (payload, successTitle) => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('stageFraisJustificatif', payload);
      if (res?.data?.deduplicated) toast({ title: 'Déjà enregistré', description: 'Aucune nouvelle notification envoyée.' });
      else toast({ title: successTitle });
      setAskOpen(false);
      setComment('');
      onChanged && onChanged();
    } catch (e) {
      toast({ title: 'Action impossible', description: e.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const status = effectiveFraisStatus(frais);
  const proof = hasJustificatif(frais);

  return (
    <div className="px-5 py-4 space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium text-slate-900">
            {memberName} <span className="text-slate-400 font-normal">·</span> <span className="font-mono text-sm text-slate-600">{stageLabel}</span>
          </div>
          <div className="text-sm text-slate-500">
            {formatDateShort(frais.ticket_date)} · {frais.category}
            {frais.designation ? ` · ${frais.designation}` : ''}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-medium tabular-nums text-slate-900">{formatEUR(frais.amount)}</span>
          <FraisStatusBadge frais={frais} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {proof ? <JustificatifView fraisId={frais.id} /> : <span className="text-sm text-slate-400">Aucun justificatif</span>}
        <Button size="sm" variant="outline" onClick={() => setHistOpen(true)} className="min-h-[36px]">
          <History className="w-4 h-4 mr-1.5" /> Historique
        </Button>
        <Button size="sm" disabled={busy || !proof || status === 'valide'} onClick={() => call({ action: 'validate', frais_id: frais.id }, 'Frais validé')} className="min-h-[36px]">
          <CheckCircle2 className="w-4 h-4 mr-1.5" /> Valider
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setAskOpen(true)} className="min-h-[36px] text-red-700 border-red-200 hover:bg-red-50">
          <MessageSquareWarning className="w-4 h-4 mr-1.5" /> Demander un justificatif
        </Button>
      </div>

      {status === 'remplacement_demande' && frais.review_comment ? (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          <strong>Demandé par {frais.review_author_name || 'le bureau'} :</strong> {frais.review_comment}
        </p>
      ) : null}

      <Dialog open={askOpen} onOpenChange={setAskOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Demander un nouveau justificatif</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <p className="text-sm text-slate-500">Ce commentaire sera visible par le formateur et envoyé par e-mail.</p>
            <Textarea rows={4} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Motif de la demande (obligatoire)" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAskOpen(false)}>Annuler</Button>
            <Button
              disabled={busy || comment.trim().length < 3}
              onClick={() => call({ action: 'request_replacement', frais_id: frais.id, comment: comment.trim() }, 'Demande envoyée au formateur')}
            >
              Envoyer la demande
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={histOpen} onOpenChange={setHistOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Historique du frais</DialogTitle></DialogHeader>
          <HistoryList frais={frais} />
        </DialogContent>
      </Dialog>
    </div>
  );
}