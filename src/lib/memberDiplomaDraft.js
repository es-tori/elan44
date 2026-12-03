export function newDiplomaDraft(categoryId=''){
 return {category_id:categoryId,other_name:'',rae_date:'',document_id:'',draft_key:crypto.randomUUID()};
}
export function nextRequiredCategory(requirements,categories,existing,savingCategoryId){
 const present=new Set([...existing.map(d=>d.category_id),savingCategoryId].filter(Boolean));
 return categories.find(c=>requirements.includes(String(c.name).trim().toUpperCase())&&!present.has(c.id))?.id||'';
}
