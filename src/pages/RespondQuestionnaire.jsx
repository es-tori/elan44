import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';

export default function RespondQuestionnaire() {
  const { id } = useParams();
  const { user } = useAuth();
  const [q, setQ] = useState(null);
  const [profile, setProfile] = useState(null);
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => { base44.entities.Questionnaire.get(id).then(setQ); }, [id]);
  useEffect(() => {
    if (!user) return;
    base44.entities.Profile.filter({ created_by_id: user.id }, '-created_date', 1).then((r) => setProfile(r[0] || null));
  }, [user]);

  const set = (qid, v) => setAnswers((a) => ({ ...a, [qid]: v }));

  const isVisible = (qq) => {
    if (!qq.condition || !qq.condition.question_id) return true;
    return answers[qq.condition.question_id] === qq.condition.equals;
  };
  const visibleQuestions = (q?.questions || []).filter(isVisible);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      // ne soumettre que les réponses aux questions visibles
      const clean = {};
      visibleQuestions.forEach((qq) => { if (answers[qq.id] !== undefined) clean[qq.id] = answers[qq.id]; });
      await base44.entities.QuestionnaireResponse.create({
        questionnaire_id: id, profile_id: profile?.id, answers: clean, submitted_date: new Date().toISOString(),
      });
      setSubmitted(true);
    } catch (err) { toast({ title: 'Erreur', description: err.message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  if (!q) return <div className="text-slate-400">Chargement…</div>;
  if (submitted) return (
    <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm text-center max-w-md mx-auto mt-10">
      <div className="w-14 h-14 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto"><CheckCircle2 className="w-8 h-8" /></div>
      <h1 className="text-xl font-semibold text-slate-900 mt-4">Réponses envoyées</h1>
      <Link to="/questionnaires" className="inline-block mt-6 text-sm text-amber-600 font-medium hover:underline">Retour</Link>
    </div>
  );

  return (
    <div className="space-y-6 max-w-2xl">
      <Link to="/questionnaires" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="w-4 h-4" /> Retour</Link>
      <div><h1 className="text-2xl font-semibold text-slate-900">{q.title}</h1>{q.description && <p className="text-slate-500 mt-1">{q.description}</p>}</div>
      <form onSubmit={submit} className="space-y-5">
        {visibleQuestions.map((qq, i) => (
          <div key={qq.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-2">
            <Label>{i + 1}. {qq.label} {qq.required && <span className="text-red-500">*</span>}</Label>
            {qq.type === 'text' && <Input value={answers[qq.id] || ''} onChange={(e) => set(qq.id, e.target.value)} required={qq.required} />}
            {qq.type === 'longtext' && <Textarea value={answers[qq.id] || ''} onChange={(e) => set(qq.id, e.target.value)} rows={3} required={qq.required} />}
            {(qq.type === 'choice') && (qq.options || []).map((o) => (
              <label key={o} className="flex items-center gap-2 text-sm text-slate-700"><input type="radio" name={qq.id} value={o} checked={answers[qq.id] === o} onChange={() => set(qq.id, o)} required={qq.required} /> {o}</label>
            ))}
            {qq.type === 'multiple' && (qq.options || []).map((o) => {
              const arr = answers[qq.id] || [];
              return <label key={o} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={arr.includes(o)} onChange={(e) => set(qq.id, e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))} /> {o}</label>;
            })}
            {qq.type === 'scale' && <Input type="number" min="0" max="10" value={answers[qq.id] || ''} onChange={(e) => set(qq.id, e.target.value)} required={qq.required} />}
          </div>
        ))}
        {visibleQuestions.length === 0 && <div className="text-slate-400 text-sm">Aucune question à afficher pour le moment.</div>}
        <Button type="submit" size="lg" disabled={saving}>{saving ? 'Envoi…' : 'Envoyer mes réponses'}</Button>
      </form>
    </div>
  );
}