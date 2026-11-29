const LABELS={pending:'À envoyer',prepared:'À envoyer',sending:'En cours',sent:'Envoyée',failed:'Échec',uncertain:'À vérifier dans Gmail',legacy:'Historique à vérifier'};
const date=d=>d&&Number.isFinite(new Date(d).getTime())?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(d)):'—';
export default function ConvocationTable({ items, history = false }) {
  return <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead><tr className="text-left text-slate-500"><th className="py-2">Stagiaire</th><th>État de la version</th><th>Envoi</th>{history&&<th>Version</th>}</tr></thead>
    <tbody>{items.map(i=><tr key={i.id||i.inscription_id} className="border-t border-slate-100">
      <td className="py-2 pr-3">{i.first_name} {i.last_name}</td>
      <td className="pr-3">{LABELS[i.status]||i.status}{!i.eligible&&<div className="text-xs text-slate-500">Non éligible actuellement</div>}<div className="text-xs text-slate-500">{i.attempts||0}/3 tentative(s)</div></td>
      <td className="py-2"><div>{date(i.sent_at)}</div>{i.provider_id&&<div className="text-xs text-slate-500 break-all">Identifiant : {i.provider_id}</div>}{i.error&&<div className="text-xs text-amber-700 max-w-sm">{i.error}</div>}</td>
      {history&&<td className="text-xs text-slate-500 pl-3">{i.version?.slice(0,8).toUpperCase()}</td>}
    </tr>)}</tbody>
  </table></div>;
}
