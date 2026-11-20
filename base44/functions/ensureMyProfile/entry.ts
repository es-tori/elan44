import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Crée automatiquement la demande de compte (profil « en attente ») d'un
// utilisateur qui vient de s'inscrire, afin qu'elle apparaisse dans « Formateurs ».
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role === 'admin') return Response.json({ created: false });

    const svc = base44.asServiceRole;
    const page = async (query) => {
      const res = await svc.entities.Profile.filter(query, '-created_date', 1);
      return Array.isArray(res) ? res : (res?.items || []);
    };

    if ((await page({ owner_user_id: user.id })).length) return Response.json({ created: false });

    const byEmail = await page({ email: user.email });
    if (byEmail.length) {
      await svc.entities.Profile.update(byEmail[0].id, { owner_user_id: user.id });
      return Response.json({ created: false });
    }

    const parts = String(user.full_name || '').trim().split(/\s+/).filter(Boolean);
    const created = await svc.entities.Profile.create({
      first_name: parts[0] || user.email.split('@')[0],
      last_name: parts.slice(1).join(' ') || '—',
      email: user.email,
      owner_user_id: user.id,
      business_role: 'formateur',
      status: 'pending',
    });
    return Response.json({ created: true, profile: created });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}