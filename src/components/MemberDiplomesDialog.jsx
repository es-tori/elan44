import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import MemberDossierPanel from '@/components/MemberDossierPanel';
export default function MemberDiplomesDialog({profile,onClose,onChanged}){return <Dialog open onOpenChange={onClose}><DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Dossier — {profile.first_name} {profile.last_name}</DialogTitle></DialogHeader><MemberDossierPanel profileId={profile.id} onChanged={onChanged}/></DialogContent></Dialog>;}
