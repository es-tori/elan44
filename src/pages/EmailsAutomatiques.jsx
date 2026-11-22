import AutoEmailsSettings from '@/components/settings/AutoEmailsSettings';

export default function EmailsAutomatiques() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Emails automatiques</h1>
        <p className="text-slate-500 mt-1">Personnalisez les messages envoyés automatiquement aux stagiaires et aux formateurs.</p>
      </div>
      <AutoEmailsSettings />
    </div>
  );
}