import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatEUR, formatDateShort } from '@/lib/format';
import { hasJustificatif, effectiveFraisStatus } from '@/lib/fraisStatus';
import FraisStatusBadge, { HistoryList } from '@/components/frais/FraisStatusBadge';
import JustificatifView from '@/components/frais/JustificatifView';
import FraisReviewActions from '@/components/frais/FraisReviewActions';
import { History } from 'lucide-react';

export default function FraisValidationRow({ frais, memberName, stageLabel, onChanged }) {
  const [histOpen, setHistOpen] = useState(false);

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
        <FraisReviewActions frais={frais} onDone={onChanged} />
      </div>

      {status === 'refuse' && frais.review_comment ? (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          <strong>Refusé par {frais.review_author_name || 'le bureau'} :</strong> {frais.review_comment}
        </p>
      ) : null}

      <Dialog open={histOpen} onOpenChange={setHistOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Historique du frais</DialogTitle></DialogHeader>
          <HistoryList frais={frais} />
        </DialogContent>
      </Dialog>
    </div>
  );
}