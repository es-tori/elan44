import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const stageSchema = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          code: { type: "string" },
          label: { type: "string" },
          type: { type: "string" },
          subtype: { type: "string" },
          start_date: { type: "string" },
          end_date: { type: "string" },
          price: { type: "number" },
          is_old: { type: "boolean" },
          source_id: { type: "string" },
          raw_data: { type: "object", additionalProperties: true }
        },
        required: ["raw_data"]
      }
    }
  },
  required: ["rows"]
};

const inscriptionSchema = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          reference: { type: "string" },
          stage_code: { type: "string" },
          first_name: { type: "string" },
          last_name: { type: "string" },
          email: { type: "string" },
          phone: { type: "string" },
          birth_date: { type: "string" },
          status: { type: "string" },
          contract_amount: { type: "number" },
          amount_paid: { type: "number" },
          source_id: { type: "string" },
          raw_data: { type: "object", additionalProperties: true }
        },
        required: ["raw_data"]
      }
    }
  },
  required: ["rows"]
};

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json();
    const fileUri = body?.file_uri;
    const entityType = body?.entity_type; // 'stage' | 'inscription'
    if (!fileUri || !entityType) {
      return Response.json({ error: 'file_uri et entity_type requis' }, { status: 400 });
    }
    if (entityType !== 'stage' && entityType !== 'inscription') {
      return Response.json({ error: 'entity_type doit être stage ou inscription' }, { status: 400 });
    }

    const batchId = body?.batch_id || (crypto.randomUUID());

    // Sign the private file so the extraction integration can read it.
    const signed = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: fileUri });
    const signedUrl = signed?.signed_url;
    if (!signedUrl) return Response.json({ error: 'Impossible de signer le fichier' }, { status: 500 });

    const schema = entityType === 'stage' ? stageSchema : inscriptionSchema;
    const extraction = await base44.asServiceRole.integrations.Core.ExtractDataFromUploadedFile({
      file_url: signedUrl,
      json_schema: schema
    });

    if (!extraction || extraction.status === 'error') {
      return Response.json({ error: extraction?.details || 'Extraction échouée' }, { status: 422 });
    }

    const output = extraction.output;
    const rows: any[] = Array.isArray(output) ? output : (output?.rows || []);
    if (!Array.isArray(rows) || rows.length === 0) {
      return Response.json({ error: 'Aucune ligne détectée dans le fichier' }, { status: 422 });
    }

    const records = rows.map((r) => {
      const raw = r.raw_data && typeof r.raw_data === 'object' ? r.raw_data : { ...r };
      const base = {
        source: 'jotform',
        source_id: r.source_id || raw.id || raw.ID || '',
        raw_payload: raw,
        import_status: 'pending',
        import_batch: batchId
      };
      if (entityType === 'stage') {
        return {
          ...base,
          code: r.code || raw.code || raw['Code stage'] || '',
          label: r.label || raw.label || raw['Stage'] || raw['Intitulé'] || '',
          type: (r.type || raw.type || '').toUpperCase().includes('BAFD') ? 'BAFD' : 'BAFA',
          subtype: r.subtype || raw.subtype || raw['Sous-type'] || '',
          start_date: r.start_date || raw.start_date || raw['Date de début'] || '',
          end_date: r.end_date || raw.end_date || raw['Date de fin'] || '',
          price: Number(r.price ?? raw.price ?? raw['Prix'] ?? 0),
          is_old: Boolean(r.is_old ?? String(raw.is_old ?? raw['Ancien'] ?? '').toLowerCase() === 'oui')
        };
      }
      return {
        ...base,
        reference: r.reference || raw.reference || raw['Référence'] || raw.id || '',
        stage_code: r.stage_code || raw.stage_code || raw['Code stage'] || '',
        first_name: r.first_name || raw.first_name || raw['Prénom'] || '',
        last_name: r.last_name || raw.last_name || raw['Nom'] || '',
        email: r.email || raw.email || raw['Email'] || '',
        phone: r.phone || raw.phone || raw['Téléphone'] || '',
        birth_date: r.birth_date || raw.birth_date || raw['Date de naissance'] || '',
        status: (r.status || raw.status || 'pending').toLowerCase().includes('valid') ? 'validated'
          : (r.status || '').toLowerCase().includes('reject') ? 'rejected'
          : (r.status || '').toLowerCase().includes('cancel') ? 'cancelled' : 'pending',
        contract_amount: Number(r.contract_amount ?? raw.contract_amount ?? raw['Montant'] ?? 0),
        amount_paid: Number(r.amount_paid ?? raw.amount_paid ?? raw['Payé'] ?? 0)
      };
    }).filter(Boolean);

    if (records.length === 0) {
      return Response.json({ error: 'Aucun enregistrement à importer' }, { status: 422 });
    }

    const Entity = entityType === 'stage' ? base44.entities.JotformStage : base44.entities.JotformInscription;
    const created = await Entity.bulkCreate(records);

    return Response.json({ created: Array.isArray(created) ? created.length : (created?.length || 0), batch_id: batchId });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}