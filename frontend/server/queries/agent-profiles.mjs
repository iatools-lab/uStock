export const agentProfileFields=['name','role','zone','region','department','arrondissement','mba','dile','am'];
export function validateAgentProfile(body,rows){
 const agent=rows.find(r=>r.id===body.id);
 if(!agent||!Number.isSafeInteger(body.revision))throw new Error('INVALID_AGENT');
 if(body.action==='restore-agent')return null;
 if(!body.profile||typeof body.profile!=='object')throw new Error('INVALID_AGENT_PROFILE');
 const profile={};
 for(const field of agentProfileFields){const value=body.profile[field];if(typeof value!=='string'||value.length>200)throw new Error('INVALID_AGENT_PROFILE');profile[field]=value.trim();}
 if(!profile.name||!profile.role||![...rows.map(r=>r.role),'AREA MANAGER','AM','DILE','MBA','BA+','POINT RELAIS'].includes(profile.role))throw new Error('INVALID_AGENT_PROFILE');
 for(const field of ['mba','dile','am']){
  const id=profile[field];if(!id)continue;
  const parent=rows.find(r=>r.id===id);
  if(!parent)throw new Error('INVALID_AGENT_PARENT');
  if(id===body.id){if(field==='am'&&['AREA MANAGER','AM'].includes(profile.role.toUpperCase()))continue;throw new Error('INVALID_AGENT_PARENT');}
  const role=parent.role.toUpperCase().replace(/[_-]/g,' ');
  if(field==='am'&&!['AREA MANAGER','AM'].includes(role)||field==='dile'&&role!=='DILE'||field==='mba'&&role!=='MBA')throw new Error('INVALID_AGENT_PARENT_ROLE');
  const visited=new Set(),pending=[parent];
  while(pending.length){const current=pending.pop();if(current.id===body.id)throw new Error('INVALID_AGENT_CYCLE');if(visited.has(current.id))continue;visited.add(current.id);for(const key of ['mba','dile','am']){const next=rows.find(r=>r.id===current[key]);if(next&&next.id!==current.id)pending.push(next);}}
 }
 return profile;
}

export function applyAgentProfiles(agents,profiles,locate){
 const byId=new Map(agents.map(a=>[a.agent_number,a]));
 for(const p of profiles){const a=byId.get(p.id);if(!a)continue;
  Object.assign(a,{agent_name:p.name,role:p.role,zone:p.zone||null,region:p.region||null,department:p.department||null,arrondissement:p.arrondissement||null,mbaId:p.mba||null,dileId:p.dile||null,declaredAmId:p.am||null,amId:p.am||null,conflict:false,profileEdited:true,holderKind:locate({agent_name:p.name,role:p.role}).holderKind});
 }
 return agents;
}
