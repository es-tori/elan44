import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { useCollection } from '@/lib/useCollection';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { formatDateShort } from '@/lib/format';
import { logAction } from '@/lib/audit';
import { FileSignature, Eraser, Check } from 'lucide-react';

const AGREEMENT = "J'ai lu et j'accepte le contenu de ce document, et je le signe électroniquement en mon nom.";

export default function Signer() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const { items: docs } = useCollection('SignatureDocument', { is_active: true }, '-created_date', 100);
  const { items: versions } = useCollection('SignatureDocumentVersion', {}, '-published_date', 200);
  const { items: targets } = useCollection('SignatureDocumentTarget', {}, '-assigned_date', 200);
  const { items: signatures, reload } = useCollection('DocumentSignature', { member_id: profile?.id }, '-signed_at', 200);
  const { toast } = useToast();
  const [active, setActive] = useState(null);

  useEffect(() => {
    if (!user) return;
    base44.entities.Profile.filter({ created_by_id: user.id }, '-created_date', 1).then((r) => setProfile(r[0] || null));
  }, [user]);

  const myDocs = docs.filter((d) => {
    const latest = versions.filter((v) => v.document_id === d.id).sort((a, b) => b.version_number - a.version_number)[0];
    if (!latest) return false;
    const already = signatures.some((s) => s.version_id === latest.id);
    if (already) return false;
    if (d.assignment_mode === 'all') return true;
    return targets.some((t) => t.version_id === latest.id && t.member_id === profile?.id);
  });

  const signedDocs = docs.filter((d) => {
    const latest = versions.filter((v) => v.document_id === d.id).sort((a, b) => b.version_number - a.version_number)[0];
    return latest && signatures.some((s) => s.version_id === latest.id);
  });

  const sign = async (versionId, sigDataUrl) => {
    try {
      const latest = versions.find((v) => v.id === versionId);
      let target = targets.find((t) => t.version_id === versionId && t.member_id === profile.id);
      if (!target) target = await base44.entities.SignatureDocumentTarget.create({ version_id: versionId, member_id: profile.id, assigned_date: new Date().toISOString(), origin: 'self' });
      await base44.entities.DocumentSignature.create({
        target_id: target.id, version_id: versionId, member_id: profile.id,
        name: `${profile.first_name} ${profile.last_name}`, email: profile.email,
        agreement_text: AGREEMENT, signed_at: new Date().toISOString(), signature_url: sigDataUrl,
      });
      await logAction('signature.signed', `version:${versionId}`);
      toast({ title: 'Document signé' });
      setActive(null);
      reload();
    } catch (e) { toast({ title: 'Erreur', description: e.message, variant: 'destructive' }); }
  };

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold text-slate-900">Documents à signer</h1><p className="text-slate-500 mt-1">Vos documents en attente et signés.</p></div>
      <section className="space-y-3">
        <h2 className="font-semibold text-slate-900">À signer ({myDocs.length})</h2>
        {myDocs.map((d) => {
          const latest = versions.filter((v) => v.document_id === d.id).sort((a, b) => b.version_number - a.version_number)[0];
          return (
            <div key={d.id} className="bg-white border border-amber-200 rounded-xl p-5 shadow-sm flex items-center justify-between gap-4 ring-2 ring-amber-400/20">
              <div>
                <div className="font-semibold text-slate-900">{d.title}</div>
                {d.description && <p className="text-sm text-slate-500 mt-0.5">{d.description}</p>}
                <div className="text-xs text-slate-400 mt-1">Version {d.current_version}{d.deadline ? ` · échéance ${formatDateShort(d.deadline)}` : ''}</div>
              </div>
              <Button onClick={() => setActive({ doc: d, version: latest })}><FileSignature className="w-4 h-4 mr-2" />Signer</Button>
            </div>
          );
        })}
        {myDocs.length === 0 && <div className="text-slate-400 text-sm">Aucun document en attente.</div>}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold text-slate-900">Signés ({signedDocs.length})</h2>
        {signedDocs.map((d) => {
          const latest = versions.filter((v) => v.document_id === d.id).sort((a, b) => b.version_number - a.version_number)[0];
          const sig = signatures.find((s) => s.version_id === latest?.id);
          return (
            <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex items-center justify-between">
              <div><div className="font-medium text-slate-900">{d.title}</div><div className="text-xs text-slate-400">Signé le {formatDateShort(sig?.signed_at)}</div></div>
              <Check className="w-5 h-5 text-green-600" />
            </div>
          );
        })}
        {signedDocs.length === 0 && <div className="text-slate-400 text-sm">Aucun document signé.</div>}
      </section>
      {active && <SignDialog item={active} onClose={() => setActive(null)} onSign={sign} />}
    </div>
  );
}

function SignDialog({ item, onClose, onSign }) {
  const canvasRef = useRef(null);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvasRef.current; const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  }, []);

  const pos = (e) => {
    const c = canvasRef.current; const r = c.getBoundingClientRect();
    const p = e.touches ? e.touches[0] : e;
    return { x: p.clientX - r.left, y: p.clientY - r.top };
  };
  const start = (e) => { drawing.current = true; const ctx = canvasRef.current.getContext('2d'); const { x, y } = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
  const move = (e) => { if (!drawing.current) return; e.preventDefault(); const ctx = canvasRef.current.getContext('2d'); const { x, y } = pos(e); ctx.lineTo(x, y); ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 2; ctx.stroke(); };
  const end = () => { drawing.current = false; };
  const clear = () => { const c = canvasRef.current; const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); };

  const submit = () => {
    if (!agreed) return;
    setSaving(true);
    onSign(item.version.id, canvasRef.current.toDataURL('image/png'));
    setSaving(false);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{item.doc.title}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          {item.version.file_url && (
            <a href={item.version.file_url} target="_blank" rel="noreferrer" className="text-sm text-amber-600 hover:underline">Consulter le document</a>
          )}
          <div>
            <Label>Signature</Label>
            <canvas ref={canvasRef} width={460} height={180} className="w-full border border-slate-200 rounded-lg touch-none bg-white"
              onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end}
              onTouchStart={start} onTouchMove={move} onTouchEnd={end} />
            <button onClick={clear} className="mt-2 text-sm text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"><Eraser className="w-4 h-4" />Effacer</button>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" />
            <span>{AGREEMENT}</span>
          </label>
        </div>
        <DialogFooter><Button onClick={submit} disabled={!agreed || saving}>Valider ma signature</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}