export function hierarchyAudit(context){
 const {agents,byId}=context;
 return agents.map(a=>{
  const issues=[];
  for(const [field,label] of [['mbaId','MBA'],['dileId','DILE'],['declaredAmId','AM']])if(a[field]&&!byId.has(a[field]))issues.push(label+' introuvable');
  if(a.objectiveNetworkAmbiguous)issues.push('Rattachement DILE ambigu');
  if(a.managerHierarchyConflict)issues.push('AM déclaré différent de l’AM du DILE');
  if(a.holderKind!=='central'&&a.holderKind!=='sav'&&a.holderKind!=='am'&&!a.objectiveManagerId)issues.push('AM non identifié');
  if(a.zone&&byId.get(a.objectiveManagerId)?.zone&&a.zone!==byId.get(a.objectiveManagerId).zone)issues.push('Zone géographique différente de la zone AM');
  if(a.conflict)issues.push('Correspondance du référentiel à vérifier');
  return {id:a.agent_number,name:a.agent_name||a.agent_number,role:a.role||'',zone:a.zone||'',region:a.region||'',department:a.department||'',arrondissement:a.arrondissement||'',mba:a.mbaId||'',dile:a.objectiveDileId||a.dileId||'',am:a.objectiveManagerId||'',amName:byId.get(a.objectiveManagerId)?.agent_name||'',edited:Boolean(a.profileEdited),issues};
 });
}
