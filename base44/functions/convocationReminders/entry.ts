import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { requireAdmin } from '../../shared/authGuard.js';
import { errorResponse } from '../../shared/publicError.js';
import { runConvocationReminders } from '../../shared/convocations.js';
export default async function(req) {
  if(req.method!=='POST')return Response.json({error:'Méthode non autorisée'},{status:405,headers:{Allow:'POST'}});
  try {
    const base44=createClientFromRequest(req);
    await requireAdmin(base44);
    const result = await runConvocationReminders(base44);
    return Response.json(result, { status: result.results.some(r => r.status === 'error') ? 503 : 200 });
  }catch(error){return errorResponse(error,'convocationReminders');}
}
