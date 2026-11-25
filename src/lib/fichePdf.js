import { base44 } from '@/api/base44Client';

// Ouvre la fiche (ou les fiches) d'inscription en PDF dans un nouvel onglet,
// prêt à imprimer. La fenêtre est ouverte avant l'appel serveur : sinon le
// navigateur bloque la nouvelle fenêtre une fois la réponse arrivée.
export async function openFichePdf(stageId, inscriptionIds) {
  const win = window.open('', '_blank');
  try {
    const res = await base44.functions.invoke('stageFiches', {
      action: 'pdf',
      stage_id: stageId,
      inscription_ids: inscriptionIds,
    });
    const bytes = Uint8Array.from(atob(res.data.base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    if (win) win.location.href = url;
    else window.location.href = url;
  } catch (e) {
    if (win) win.close();
    throw e;
  }
}