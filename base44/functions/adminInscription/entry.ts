import {loadForm,collectPieces} from '../../shared/registrationPieces.js';
import {manualAnswers} from '../../shared/manualInscription.js';
import {requireUploadSession} from '../../shared/uploadSession.js';
import { errorResponse } from '../../shared/publicError.js';
import { requireAdmin } from '../../shared/authGuard.js';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.57';

const str = (value, max) => (value == null || value === '' ? null : String(value).slice(0, max));

// Création manuelle d'un dossier d'inscription par le bureau, sur n'importe
// quel stage (y compris fermé ou complet), avec tous les champs du dossier.
export default async function (req) {
  if (req.method !== 'POST') return Response.json({ error: 'Méthode non autorisée' }, { status: 405, headers: { Allow: 'POST' } });
  try {
    const base44 = createClientFromRequest(req);
    const user = await requireAdmin(base44);

    const body = await req.json().catch(() => ({}));
    if (body.action !== 'create') return Response.json({ error: 'action inconnue' }, { status: 400 });

    const svc = base44.asServiceRole;
    const stageId = String(body.stage_id || '');
    const first = str(body.first_name, 100);
    const last = str(body.last_name, 100);
    const email = str(body.email, 254);
    if (!stageId) return Response.json({ error: 'Sélectionnez un stage' }, { status: 400 });
    if (!first || !last || !email) return Response.json({ error: 'Nom, prénom et email sont obligatoires' }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: 'Email invalide' }, { status: 400 });

    const stage = await svc.entities.Stage.get(stageId).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!stage || stage.deleted_at) return Response.json({ error: 'Stage introuvable' }, { status: 404 });

    const form=await loadForm(svc);
    const methods=await svc.entities.PaymentMethod.filter({},'order',100);
    const methodRows=Array.isArray(methods)?methods:methods?.items||[];
    if(form&&(!body.phone||!body.birth_date||!/^\d{4}-\d{2}-\d{2}$/.test(body.birth_date)||!Number.isFinite(Date.parse(body.birth_date))||new Date(body.birth_date).toISOString().slice(0,10)!==body.birth_date))return Response.json({error:'Téléphone et date de naissance valide obligatoires.'},{status:400});
    if(form&&!methodRows.some(m=>m.key===body.payment_method&&m.is_active!==false))return Response.json({error:'Sélectionnez un moyen de paiement configuré.'},{status:400});
    const {answers,resolved}=manualAnswers(form,body,stage);
    const sessionId=body.session_id||null,session=sessionId?await requireUploadSession(svc,sessionId):null;
    const collected=await collectPieces(svc,{form,resolved,files:body.files,sessionId});
    if(collected.error)return Response.json({error:collected.error},{status:400});
    for(const k of ['contract_amount','amount_paid'])if(body[k]!==undefined&&body[k]!==''&&(!Number.isFinite(Number(body[k]))||Number(body[k])<0))return Response.json({error:'Montant invalide.'},{status:400});

    const suffix = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6).toUpperCase();
    const contract = Number.isFinite(Number(body.contract_amount)) ? Math.max(0, Number(body.contract_amount)) : Number(stage.price || 0);
    const paid = Number.isFinite(Number(body.amount_paid)) ? Math.max(0, Number(body.amount_paid)) : 0;

    const inscription = await svc.entities.Inscription.create({
      reference: `INS-${Date.now().toString(36).toUpperCase()}-${suffix}`,
      access_token: crypto.randomUUID(),
      stage_id: stage.id,
      first_name: first,
      last_name: last,
      email,
      phone: str(body.phone, 50),
      birth_date: str(body.birth_date, 20),
      message: str(body.message, 5000),
      payment_method: str(body.payment_method, 60),
      internal_notes: str(body.internal_notes, 5000),
      status: body.status === 'validated' ? 'validated' : 'pending',
      contract_amount: contract,
      amount_paid: paid,
      answers:{...answers,...collected.pieces},
      source_ip: 'bureau',
    });

    // Les pièces vérifiées sont déjà enregistrées dans le dossier. Une panne de
    // nettoyage ne doit pas présenter une création réussie comme un échec.
    for(const id of collected.acceptedIds)await svc.entities.InscriptionUpload.updateMany({id,status:'pending',session_id:sessionId},{$set:{status:'attached',inscription_id:inscription.id,attached_at:new Date().toISOString()}}).catch(()=>null);
    if(session)await svc.entities.InscriptionUploadSession.update(session.id,{status:'used'}).catch(()=>null);
    return Response.json({ inscription });
  } catch (error) {
    return errorResponse(error, 'adminInscription');
  }
}
