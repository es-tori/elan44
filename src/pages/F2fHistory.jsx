import MemberF2fHistory from '@/components/MemberF2fHistory';

export default function F2fHistory() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Historique F2F</h1>
        <p className="text-slate-500 mt-1">Mes sessions de formation de formateurs.</p>
      </div>
      <MemberF2fHistory profileId={null} />
    </div>
  );
}