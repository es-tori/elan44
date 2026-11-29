import {createClientFromRequest} from 'npm:@base44/sdk@0.8.54';
import {requireAdmin} from '../../shared/authGuard.js';
import {reimbursementAction} from '../../shared/reimbursements.js';
import {errorResponse} from '../../shared/publicError.js';
export default async function(req){if(req.method!=='POST')return Response.json({error:'Méthode non autorisée'},{status:405});try{const base44=createClientFromRequest(req),user=await requireAdmin(base44);return Response.json(await reimbursementAction(base44,user,await req.json()));}catch(e){return errorResponse(e,'reimbursementEmails');}}
