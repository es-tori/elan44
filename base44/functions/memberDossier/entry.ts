import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { memberDossier } from '../../shared/memberDossier.js';
import { errorResponse } from '../../shared/publicError.js';
export default async function(req){if(req.method!=='POST')return Response.json({error:'Méthode non autorisée'},{status:405});try{return Response.json(await memberDossier(createClientFromRequest(req),await req.json()));}catch(e){return errorResponse(e,'memberDossier');}}
