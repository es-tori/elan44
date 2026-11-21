import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { FileText, PenLine, Loader2, ExternalLink } from 'lucide-react';

function formatSize(bytes) {
  const value = Number(bytes || 0);
  if (!value) return '';
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} Ko`;
  return `${(value / (1024 * 1024)).toFixed(1)} Mo`;
}

/**
 * Pièces et signatures d'un dossier. Les droits sont vérifiés côté serveur à
 * chaque ouverture, et chaque lien n'est délivré que temporairement.
 */
export default function DossierPiecesDialog({ inscription, open, onClose }) {
  const [pieces, setPieces] = useState([]);
  const [links, setLinks] = useState({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !inscription?.id) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    setPieces([]);
    setLinks({});
    (async () => {
      try {
        const res = await base44.functions.invoke('inscriptionFiles', { action: 'list', inscription_id: inscription.id });
        if (res.data?.error) throw new Error(res.data.error);
        if (active) setPieces(res.data.pieces || []);
      } catch (e) {
        if (active) setError(e?.response?.data?.error || e.message || 'Chargement impossible.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [open, inscription?.id]);

  const openPiece = async (piece) => {
    const key = `${piece.field_id}:${piece.index}`;
    setBusy(key);
    setError('');
    try {
      const res = await base44.functions.invoke('inscriptionFiles', {
        action: 'link',
        inscription_id: inscription.id,
        field_id: piece.field_id,
        index: piece.index,
      });
      if (res.data?.error) throw new Error(res.data.error);
      setLinks((current) => ({ ...current, [key]: res.data.url }));
      if (!String(res.data.mime || '').startsWith('image/')) {
        window.open(res.data.url, '_blank', 'noopener');
      }
    } catch (e) {
      setError(e?.response?.data?.error || e.message || 'Ouverture impossible.');
    } finally {
      setBusy('');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pièces du dossier</DialogTitle>
        </DialogHeader>
        <div className="text-sm text-slate-500">
          {inscription ? `${inscription.first_name || ''} ${inscription.last_name || ''} · ${inscription.reference}` : ''}
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-slate-500 py-6">
            <Loader2 className="w-4 h-4 animate-spin" /> Chargement…
          </div>
        )}

        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

        {!loading && !error && pieces.length === 0 && (
          <div className="text-sm text-slate-400 py-6 text-center">Aucune pièce déposée sur ce dossier.</div>
        )}

        <div className="space-y-2">
          {pieces.map((piece) => {
            const key = `${piece.field_id}:${piece.index}`;
            const url = links[key];
            return (
              <div key={key} className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="flex items-start gap-2">
                  {piece.kind === 'signature' ? <PenLine className="w-4 h-4 mt-0.5 text-slate-400" /> : <FileText className="w-4 h-4 mt-0.5 text-slate-400" />}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-800 truncate">{piece.name}</div>
                    <div className="text-xs text-slate-500">
                      {piece.label}{piece.size ? ` · ${formatSize(piece.size)}` : ''}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => openPiece(piece)} disabled={busy === key}>
                    {busy === key ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                    <span className="ml-1.5">Ouvrir</span>
                  </Button>
                </div>
                {url && String(piece.mime || '').startsWith('image/') && (
                  <img src={url} alt={`Signature ${piece.label}`} className="max-h-40 w-full rounded border border-slate-200 bg-white object-contain" />
                )}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-slate-400">Les liens d'accès sont temporaires et délivrés après vérification des droits.</p>
      </DialogContent>
    </Dialog>
  );
}