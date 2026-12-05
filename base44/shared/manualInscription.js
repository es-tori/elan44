import {resolveForm,STATIC_FIELD_IDS} from './formConditions.js';
import {FILE_TYPES} from './inscriptionUploads.js';
import {HttpError} from './authGuard.js';
export function manualAnswers(form,body,stage){
 const input=body.answers&&typeof body.answers==='object'&&!Array.isArray(body.answers)?body.answers:{};
 if(JSON.stringify(input).length>100000)throw new HttpError(413,'Réponses trop volumineuses.');
 const values={};
 for(const f of form?.fields||[]){
  const value=input[f.id];
  if(value!==undefined){
   if(value!=null&&typeof value==='object'&&!Array.isArray(value)||String(value??'').length>5000)throw new HttpError(400,'Réponse invalide ou trop longue.');
   values[f.id]=value;
  }
 }
 const resolved=resolveForm(form,{values,payment_method:body.payment_method,stage:{id:stage.id,type:stage.type,subtype:stage.subtype,start_date:stage.start_date},birth_date:body.birth_date});
 const answers={};
 for(const field of form?.fields||[]){
  if(STATIC_FIELD_IDS.includes(field.id)||FILE_TYPES.includes(field.type)||resolved.visible[field.id]===false)continue;
  const value=resolved.values[field.id];
  const empty=value==null||Array.isArray(value)&&value.length===0||typeof value==='string'&&!value.trim()||field.type==='agreement'&&value!==true;
  if(resolved.required[field.id]===true&&empty)throw new HttpError(400,'Le champ « '+String(field.label).slice(0,120)+' » est obligatoire.');
  if(!empty)answers[field.id]=value;
 }
 return {resolved,answers};
}
