export function objectiveNetwork(context,links=[]){
 const agents=context.agents.map(a=>({...a})),byId=new Map(agents.map(a=>[a.agent_number,a]));
 const diles=new Set(agents.filter(a=>String(a.role).toUpperCase()==='DILE').map(a=>a.agent_number));
 for(const a of agents)if(a.dileId&&byId.has(a.dileId))diles.add(a.dileId);
 const parents=new Map();
 for(const link of links){if(!byId.has(link.holder_id)||!byId.has(link.source_id)||link.holder_id===link.source_id)continue;if(link.source_role==='DILE')diles.add(link.source_id);const p=parents.get(link.holder_id)||new Set();p.add(link.source_id);parents.set(link.holder_id,p);}
 const resolve=id=>{
  const found=new Set(),visited=new Set(),pending=[id];
  while(pending.length){const current=pending.pop();if(!current||visited.has(current))continue;visited.add(current);const agent=byId.get(current);if(!agent)continue;
   if(diles.has(current)){found.add(current);continue;}
   if(agent.dileId&&diles.has(agent.dileId)){found.add(agent.dileId);continue;}
   if(agent.holderKind==='am'||agent.holderKind==='central')continue;
   pending.push(...(agent.mbaId?[agent.mbaId]:[...(parents.get(current)||[])]));
  }
  return found;
 };
 for(const agent of agents){const found=resolve(agent.agent_number);agent.objectiveDileId=found.size===1?[...found][0]:null;agent.objectiveNetworkAmbiguous=found.size>1;}
 for(const a of agents){const p=byId.get(a.objectiveDileId);a.objectiveManagerId=a.declaredAmId||p?.declaredAmId||p?.amId||a.amId||null;
  a.managerHierarchyConflict=Boolean(a.declaredAmId&&(p?.declaredAmId||p?.amId)&&a.declaredAmId!==(p.declaredAmId||p.amId));
  const managers=new Set([a.agent_number,a.objectiveDileId,a.objectiveManagerId]);let mba=a.mbaId;
  while(mba&&byId.has(mba)&&!managers.has(mba)){managers.add(mba);mba=byId.get(mba).mbaId;}
  a.supervisorIds=[...managers].filter(id=>id&&byId.has(id));
  a.reportingHolderId=a.objectiveDileId||(a.mbaId&&byId.has(a.mbaId)?a.mbaId:a.agent_number);
 }
 return {...context,agents,byId,diles};
}
