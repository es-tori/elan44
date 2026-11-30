import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useQueryClient} from '@tanstack/react-query';
import {base44} from '@/api/base44Client';
import {useAuth} from '@/lib/AuthContext';
import {isAdmin} from '@/lib/roles';
import {useToast} from '@/components/ui/use-toast';
import {Button} from '@/components/ui/button';
import {Trash2} from 'lucide-react';
import {AlertDialog,AlertDialogTrigger,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction} from '@/components/ui/alert-dialog';
export default function StageDeleteButton({stage}){
 const {user}=useAuth(),navigate=useNavigate(),qc=useQueryClient(),{toast}=useToast();
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
 if(!isAdmin(user)||!stage||stage.deleted_at)return null;
 const remove=async()=>{
  setBusy(true);
  try{
   const r=await base44.functions.invoke('stageLifecycle',{action:'delete',stage_id:stage.id,confirmed:true});
   if(r.data?.error)throw new Error(r.data.error);
   await qc.invalidateQueries({queryKey:['coll','Stage']});
   toast({title:'Stage déplacé dans la corbeille',description:'Ses inscriptions, son équipe et ses frais sont conservés.'});setOpen(false);navigate('/stages');
  }catch(e){toast({title:'Suppression impossible',description:e.response?.data?.error||e.message,variant:'destructive'});}
  finally{setBusy(false);}
 };
 return <AlertDialog open={open} onOpenChange={v=>{if(!busy)setOpen(v);}}>
  <AlertDialogTrigger asChild><Button variant="destructive" className="min-h-[44px] mt-3"><Trash2 className="w-4 h-4 mr-2"/>Supprimer le stage</Button></AlertDialogTrigger>
  <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Supprimer le stage {stage.code} ?</AlertDialogTitle><AlertDialogDescription>Le stage sera retiré des listes et fermé aux inscriptions. Ses dossiers, son équipe et ses frais seront conservés. Vous pourrez le restaurer depuis la corbeille.</AlertDialogDescription></AlertDialogHeader>
   <AlertDialogFooter><AlertDialogCancel disabled={busy}>Annuler</AlertDialogCancel><AlertDialogAction disabled={busy} className="bg-red-600 hover:bg-red-700" onClick={e=>{e.preventDefault();remove();}}>{busy?'Suppression…':'Confirmer la suppression'}</AlertDialogAction></AlertDialogFooter>
  </AlertDialogContent>
 </AlertDialog>;
}
