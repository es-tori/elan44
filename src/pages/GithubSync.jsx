import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useCollection } from '@/lib/useCollection';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import MobileSelect from '@/components/ui/mobile-select';
import { useToast } from '@/components/ui/use-toast';
import { RefreshCw, Github, ExternalLink, CheckCircle2, AlertTriangle, GitPullRequest } from 'lucide-react';

const FREQUENCIES = [
  { value: 'hourly', label: 'Toutes les heures' },
  { value: 'daily', label: 'Chaque jour' },
  { value: 'weekly', label: 'Chaque semaine' },
];

const fmtDateTime = (value) =>
  value
    ? new Date(value).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

const fmtDate = (value) =>
  value
    ? new Date(value).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—';

export default function GithubSync() {
  const { items: settingsItems, reload: reloadSettings } = useCollection(
    'GithubSyncSettings',
    { key: 'global' },
    '-created_date',
    1
  );
  const { items: pullRequests, reload: reloadPrs } = useCollection('GithubPullRequest', {}, '-merged_at', 50);
  const settings = settingsItems[0];

  const [repo, setRepo] = useState('');
  const [frequency, setFrequency] = useState('daily');
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (!settings) return;
    setRepo(settings.repo || '');
    setFrequency(settings.frequency || 'daily');
    setEnabled(settings.enabled !== false);
  }, [settings]);

  const save = async () => {
    const cleanRepo = repo.trim();
    if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(cleanRepo)) {
      toast({ title: 'Dépôt invalide', description: 'Utilisez le format propriétaire/nom.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const data = { key: 'global', repo: cleanRepo, frequency, enabled };
      if (settings) await base44.entities.GithubSyncSettings.update(settings.id, data);
      else await base44.entities.GithubSyncSettings.create(data);
      reloadSettings();
      toast({ title: 'Configuration enregistrée' });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const syncNow = async () => {
    setSyncing(true);
    try {
      const response = await base44.functions.invoke('githubSyncPrs', {});
      const result = response.data || {};
      if (result.skipped) {
        const messages = {
          not_configured: 'Enregistrez d’abord la configuration.',
          no_repo: 'Renseignez un dépôt GitHub.',
          disabled: 'La synchronisation automatique est désactivée.',
        };
        toast({ title: 'Synchronisation ignorée', description: messages[result.reason] || 'Aucune synchronisation effectuée.' });
      } else {
        toast({
          title: 'Synchronisation terminée',
          description: `${result.imported} nouvelle(s), ${result.updated} mise(s) à jour.`,
        });
      }
      reloadSettings();
      reloadPrs();
    } catch (e) {
      toast({ title: 'Échec de la synchronisation', description: e.message, variant: 'destructive' });
      reloadSettings();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-2">
          <Github className="w-6 h-6 text-slate-700" /> Synchronisation GitHub
        </h1>
        <p className="text-slate-500 mt-1">
          Importez automatiquement les pull requests fusionnées du dépôt suivi.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-4">
        <h2 className="font-medium text-slate-900">Configuration</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5 md:col-span-2">
            <Label>Dépôt GitHub</Label>
            <Input
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              placeholder="propriétaire/nom-du-depot"
              className="h-10"
            />
            <p className="text-xs text-slate-500">Les pull requests fusionnées de ce dépôt seront importées.</p>
          </div>
          <div className="space-y-1.5">
            <Label>Fréquence de synchronisation</Label>
            <MobileSelect value={frequency} onChange={setFrequency} options={FREQUENCIES} className="h-10" />
          </div>
          <div className="space-y-1.5">
            <Label>Automatisation</Label>
            <label className="flex items-center gap-2 text-sm text-slate-700 min-h-[44px]">
              <Checkbox checked={enabled} onCheckedChange={(v) => setEnabled(!!v)} />
              Synchroniser automatiquement
            </label>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer la configuration'}
          </Button>
          <Button variant="outline" onClick={syncNow} disabled={syncing || !settings?.repo}>
            <RefreshCw className={`w-4 h-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Synchronisation…' : 'Synchroniser maintenant'}
          </Button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
        <h2 className="font-medium text-slate-900 mb-3">État de la synchronisation</h2>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <div>
            <span className="text-slate-500">Dernière synchronisation : </span>
            <span className="text-slate-800 tabular-nums">{fmtDateTime(settings?.last_sync_at)}</span>
          </div>
          {settings?.last_status === 'success' && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
              <CheckCircle2 className="w-3.5 h-3.5" /> Succès
            </span>
          )}
          {settings?.last_status === 'error' && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
              <AlertTriangle className="w-3.5 h-3.5" /> Erreur
            </span>
          )}
          {settings?.last_count != null && (
            <div>
              <span className="text-slate-500">Pull requests fusionnées : </span>
              <span className="text-slate-800 tabular-nums">{settings.last_count}</span>
            </div>
          )}
        </div>
        {settings?.last_status === 'error' && settings?.last_error && (
          <p className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {settings.last_error}
          </p>
        )}
        {!settings && (
          <p className="mt-3 text-sm text-slate-500">
            Aucune synchronisation configurée pour le moment.
          </p>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <h2 className="font-medium text-slate-900">Pull requests fusionnées</h2>
          <span className="text-xs text-slate-500">{pullRequests.length} élément(s)</span>
        </div>
        {pullRequests.length === 0 ? (
          <div className="px-5 py-10 text-center text-slate-400 flex flex-col items-center gap-2">
            <GitPullRequest className="w-6 h-6" />
            Aucune pull request importée.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pullRequests.map((pr) => (
              <li key={pr.id} className="px-5 py-3 hover:bg-slate-50">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <a
                      href={pr.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-slate-900 hover:text-amber-700 inline-flex items-center gap-1.5"
                    >
                      <span className="truncate">{pr.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {pr.repo} · #{pr.number}
                      {pr.author ? ` · ${pr.author}` : ''}
                      {pr.merged_at ? ` · fusionnée le ${fmtDate(pr.merged_at)}` : ''}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                    Fusionnée
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}