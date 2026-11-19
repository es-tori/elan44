import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { errorResponse } from '../../shared/publicError.js';

const FREQ_MS = {
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
};

const REPO_PATTERN = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const scheduled = body.scheduled === true;

    const settingsRecords = await base44.asServiceRole.entities.GithubSyncSettings.filter({ key: 'global' });
    const settings = settingsRecords[0];
    if (!settings) return Response.json({ skipped: true, reason: 'not_configured' });
    if (!settings.repo) return Response.json({ skipped: true, reason: 'no_repo' });
    if (scheduled && settings.enabled === false) return Response.json({ skipped: true, reason: 'disabled' });

    if (scheduled && settings.last_sync_at) {
      const interval = FREQ_MS[settings.frequency] || FREQ_MS.daily;
      if (Date.now() - new Date(settings.last_sync_at).getTime() < interval) {
        return Response.json({ skipped: true, reason: 'not_due' });
      }
    }

    const repo = String(settings.repo).trim();
    if (!REPO_PATTERN.test(repo)) {
      return Response.json({ error: 'Le dépôt doit être au format propriétaire/nom.' }, { status: 400 });
    }

    try {
      const { accessToken } = await base44.asServiceRole.connectors.getConnection('github');
      const headers = {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'elan-ofac',
      };

      const merged = [];
      for (let page = 1; page <= 3; page++) {
        const response = await fetch(
          `https://api.github.com/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=${page}`,
          { headers, signal: AbortSignal.timeout(15000) }
        );
        if (!response.ok) {
          if (response.status === 404) throw new Error('Dépôt introuvable ou accès refusé.');
          if (response.status === 401 || response.status === 403) throw new Error('Connexion GitHub expirée ou insuffisante.');
          throw new Error(`GitHub a répondu ${response.status}.`);
        }
        const items = await response.json();
        for (const pr of items) {
          if (pr.merged_at) merged.push(pr);
        }
        if (items.length < 100) break;
      }

      const existing = await base44.asServiceRole.entities.GithubPullRequest.filter({ repo });
      const byNumber = new Map(existing.map((record) => [record.number, record]));

      const toCreate = [];
      const toUpdate = [];
      for (const pr of merged) {
        const data = {
          repo,
          number: pr.number,
          title: pr.title,
          author: pr.user?.login || '',
          url: pr.html_url,
          opened_at: pr.created_at,
          merged_at: pr.merged_at,
          base_branch: pr.base?.ref || '',
        };
        const found = byNumber.get(pr.number);
        if (found) {
          if (
            found.title !== data.title ||
            found.merged_at !== data.merged_at ||
            found.author !== data.author
          ) {
            toUpdate.push({ id: found.id, ...data });
          }
        } else {
          toCreate.push(data);
        }
      }

      if (toCreate.length) await base44.asServiceRole.entities.GithubPullRequest.bulkCreate(toCreate);
      for (let i = 0; i < toUpdate.length; i += 500) {
        await base44.asServiceRole.entities.GithubPullRequest.bulkUpdate(toUpdate.slice(i, i + 500));
      }

      await base44.asServiceRole.entities.GithubSyncSettings.update(settings.id, {
        last_sync_at: new Date().toISOString(),
        last_status: 'success',
        last_error: '',
        last_count: merged.length,
      });

      return Response.json({
        ok: true,
        imported: toCreate.length,
        updated: toUpdate.length,
        total: merged.length,
      });
    } catch (syncError) {
      await base44.asServiceRole.entities.GithubSyncSettings.update(settings.id, {
        last_status: 'error',
        last_error: syncError.message,
      });
      return Response.json({ error: syncError.message }, { status: 502 });
    }
  } catch (error) {
    return errorResponse(error, 'githubSyncPrs');
  }
}