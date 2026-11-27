import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTerritories, loadAgentAssignments, parseAgentAssignments, locateAgent, mapAgents, enrichAgentNetwork } from '../server/queries/territories.mjs';
import { liveView } from '../src/domain/live-routing.js';
import { MENUS } from '../src/navigation/menus.js';
import { territoryPlace } from '../server/queries/stock-query.mjs';

const rows=await loadTerritories();
test('les matricules AM explicites sont conservés même si la zone géographique diffère',()=>{
  const assignments=new Map([['A',{zone:'Zone 1',managerId:'M3'}]]);
  const result=mapAgents([{agent_number:'A',role:'BA+'},{agent_number:'M1',role:'AREA MANAGER',entity_name:'Zone 1'},{agent_number:'M3',role:'AREA MANAGER',entity_name:'Zone 3'}],rows,assignments);
  const a=result.find(r=>r.agent_number==='A');assert.equal(a.zone,'Zone 1');assert.equal(a.amId,'M3');
  enrichAgentNetwork(result,[]);assert.equal(a.amId,'M3');
});
test('un agent du fichier absent du CRM reste localisable sans créer de kit',()=>{
  const assignments=new Map([['REF',{zone:'Zone 3',region:'LITTORAL',identity:{name:'Agent fichier',role:'BA+'}}]]);
  const result=mapAgents([],rows,assignments);assert.equal(result.length,1);assert.equal(result[0].agent_number,'REF');assert.equal(result[0].zone,'Zone 3');assert.equal(result[0].in_crm,false);
});
test('les doublons de hiérarchie et les conflits de nom ne produisent pas un AM arbitraire',()=>{
  const book=[{sheet:'Agents_uniformises',data:[['Agent Number'],['A','Agent','BA+','Zone 1'],['B','Autre','BA+','Zone 1']]},{sheet:'Informations_complementaires',data:[['Agent Number'],['A',null,null,null,null,'M1'],['A',null,null,null,null,'M2'],['B',null,null,null,null,'M1']]},{sheet:'Conflits_a_verifier',data:[['Agent Number'],['B','Conflit de nom']]}];
  const assignments=parseAgentAssignments(book);assert.equal(assignments.get('A').managerId,undefined);assert.equal(assignments.get('B').managerId,undefined);
});
test('la V2 distingue les responsables des zones 2 et 3',async()=>{
  const assignments=await loadAgentAssignments();
  assert.equal(assignments.get('UP2402A057').zone,'Zone 2');
  assert.equal(assignments.get('UP2402A087').zone,'Zone 3');
});
test('le réseau historique complète seulement les territoires concordants, sans inventer un arrondissement',()=>{
  const actors=[{agent_number:'SHOP',holderKind:'shop',zone:'Zone 3',region:'LITTORAL',arrondissement:'DOUALA I'},{agent_number:'AGENT',holderKind:'agent'},{agent_number:'AM',holderKind:'am',zone:'Zone 3'}];
  enrichAgentNetwork(actors,[{holder_id:'AGENT',source_id:'SHOP',source_role:'POINT RELAIS'}]);
  assert.equal(actors[1].zone,'Zone 3');assert.equal(actors[1].region,'LITTORAL');assert.equal(actors[1].amId,'AM');
  assert.equal(actors[1].arrondissement,undefined);
  assert.equal(actors[1].method,'historical_distribution_network');
});
test('les circuits contradictoires et les entrepôts ne fournissent pas de lieu arbitraire',()=>{
  const actors=[{agent_number:'S1',holderKind:'shop',zone:'Zone 1',region:'CENTRE'},{agent_number:'S2',holderKind:'shop',zone:'Zone 3',region:'LITTORAL'},{agent_number:'A',holderKind:'agent'},{agent_number:'B',holderKind:'agent',zone:'Zone 4'},{agent_number:'WAREHOUSE',holderKind:'central',zone:'Zone 1',region:'CENTRE'}];
  enrichAgentNetwork(actors,[{holder_id:'A',source_id:'S1',source_role:'POINT RELAIS'},{holder_id:'A',source_id:'S2',source_role:'POINT RELAIS'},{holder_id:'B',source_id:'S1',source_role:'POINT RELAIS'},{holder_id:'A',source_id:'WAREHOUSE',source_role:'AREA MANAGER'}]);
  assert.equal(actors[2].zone,undefined);assert.equal(actors[2].region,undefined);assert.equal(actors[3].zone,'Zone 4');assert.equal(actors[3].region,undefined);
});
test('le référentiel agents applique une seule affectation par identifiant et conserve les rôles CRM',async()=>{
  const assignments=await loadAgentAssignments();
  assert.equal(assignments.size,2705);
  assert.equal(assignments.get('UP2510A064').dileId,'UP2404A103');
  const [agent]=mapAgents([{agent_number:'UP2408A030',agent_name:'Agent CRM',role:'BA+',location_region:'EST',location_arrondissement:'BATOURI'}],rows,assignments);
  assert.equal(agent.zone,'Zone 3');assert.equal(agent.region,'SUD');assert.equal(agent.arrondissement,'MVENGUE');
  assert.equal(agent.role,'BA+');assert.equal(agent.agent_name,'Agent CRM');assert.equal(agent.method,'agent_workbook');assert.equal(agent.conflict,true);
});
test('un rattachement AM ambigu ne choisit pas un responsable arbitrairement',()=>{
  const agents=mapAgents([{agent_number:'A',role:'AREA MANAGER',entity_name:'Zone 2'},{agent_number:'B',role:'AREA MANAGER',entity_name:'Zone 2'},{agent_number:'C',role:'BA+',entity_name:'Zone 2'}],rows);
  assert.equal(agents[2].amId,null);
});

test('un agent sans lieu ne devient pas une zone ou une région',()=>{
  const actor={holderKind:'agent',holderId:'AGENT-1',holderName:'Vendeur'};
  for(const level of ['zone','region','department','arrondissement','amId','shopId'])assert.equal(territoryPlace(actor,level,new Map()),null);
  assert.deepEqual(territoryPlace(actor,'holderId',new Map()),{key:'AGENT-1',label:'Vendeur'});
});
test('les onglets regroupent uniquement leur niveau et les entrepôts',()=>{
  const actors=new Map([['AM-1',{agent_name:'Responsable'}],['SHOP-1',{agent_name:'Boutique'}]]);
  const actor={holderKind:'agent',zone:'Zone 1',region:'CENTRE',amId:'AM-1',shopId:'SHOP-1'};
  assert.equal(territoryPlace(actor,'zone',actors).label,'Zone 1');
  assert.equal(territoryPlace(actor,'region',actors).label,'CENTRE');
  assert.equal(territoryPlace(actor,'amId',actors).label,'Responsable');
  assert.equal(territoryPlace(actor,'shopId',actors).label,'Boutique');
  for(const level of ['zone','region','department','arrondissement','amId','shopId'])assert.deepEqual(territoryPlace({holderKind:'central'},level,actors),{key:'__central__',label:'Entrepôts'});
});
test('les menus DG ont chacun une vue distincte et les autres profils sont retires',()=>{
  assert.deepEqual(MENUS.dg.map(m=>liveView('dg',m.path)),['overview','stock','map','performance','analytics','forecast']);
  for(const [role,menus] of Object.entries(MENUS))for(const menu of menus)assert.ok(liveView(role,menu.path),`${role}/${menu.path}`);
  assert.equal(liveView('dg','inventaires'),null);
  assert.equal(liveView('dc','stock-national'),null);
  assert.equal(liveView('it','journal'),null);
  assert.equal(liveView('supply','journal'),null);
  assert.deepEqual(Object.keys(MENUS),['dg']);
});
test('le fichier couvre huit zones mais une région ne détermine pas une zone',()=>{
  assert.equal(rows.length,298);
  assert.equal(new Set(rows.map(r=>r.zone)).size,8);
  const region=locateAgent({location_region:'Centre 2'},rows);
  assert.equal(region.region,'CENTRE');assert.equal(region.zone,null);assert.equal(region.arrondissement,null);
});
test('un arrondissement corrige les anciennes régions commerciales et garde la preuve du conflit',()=>{
  const result=locateAgent({location_region:'CENTRE 2',location_zone:'Yoko',entity_name:'Zone 1'},rows);
  assert.equal(result.region,'CENTRE');assert.equal(result.department,'MBAM-ET-KIM');assert.equal(result.zone,'Zone 5');assert.equal(result.conflict,true);
});
test('un compte de lieu explicite ne reçoit pas un arrondissement arbitraire',()=>{
  const result=locateAgent({role:'Administrator',agent_name:'Entrepot BAFOUSSAM'},rows);
  assert.equal(result.region,'OUEST');assert.equal(result.department,'MIFI');assert.equal(result.zone,'Zone 2');assert.equal(result.arrondissement,null);
  assert.equal(locateAgent({role:'BA',agent_name:'Jean Bafoussam'},rows).region,null);
  assert.equal(locateAgent({role:'Administrator',agent_name:'Entrepot Central'},rows).region,null);
});
test('les correspondances tolèrent les accents et distinguent affectation AM et boutique',()=>{
  const list=mapAgents([{agent_number:'am1',role:'AREA MANAGER',entity_name:'Zone 5',is_active:true},{agent_number:'shop1',role:'POINT RELAIS',agent_name:'Boutique Relais Ngaoundéré'},{agent_number:'agent1',role:'BA',location_arrondissement:'NGAOUNDERE I'}],rows);
  assert.equal(list[1].region,'ADAMAOUA');assert.equal(list[1].amId,'am1');assert.equal(list[2].amId,'am1');assert.equal(list[2].shopId,null);
  const ambiguous=mapAgents([{agent_number:'am1',role:'AREA MANAGER',entity_name:'Zone 5'},{agent_number:'am2',role:'AREA MANAGER',entity_name:'Zone 5'},{agent_number:'agent1',role:'BA',entity_name:'Zone 5'}],rows);
  assert.equal(ambiguous[2].amId,null);
});
test('les membres explicitement référencés par une boutique héritent de ses lieux manquants',()=>{
  const agents=mapAgents([{agent_number:'shop',agent_name:'Boutique Relais Ngaoundéré',role:'POINT RELAIS',team:'[{"name":"member"}]'},{agent_number:'member',agent_name:'Agent sans adresse',role:'BA',team:'[]'}],rows);
  assert.equal(agents[1].shopId,'shop');assert.equal(agents[1].region,'ADAMAOUA');assert.equal(agents[1].zone,'Zone 5');assert.equal(agents[1].method,'crm_team');
});
test('une équipe ne remplace pas les coordonnées administratives déjà connues',()=>{
  const agents=mapAgents([{agent_number:'shop',agent_name:'Boutique Relais Ngaoundéré',role:'POINT RELAIS',team:'[{"name":"member"}]'},{agent_number:'member',role:'BA',location_arrondissement:'NTUI'}],rows);
  assert.equal(agents[1].region,'CENTRE');assert.equal(agents[1].zone,'Zone 1');
});
