import AdminNavigation from '../navigation/AdminNavigation.jsx';
import {useEffect,useState} from 'react';
import {Pencil,RotateCcw,X} from 'lucide-react';
import {authRequest} from '../auth/AuthContext.jsx';
import AccountMenu from '../auth/AccountMenu.jsx';
import {NavbarToolsMount} from '../components/NavbarSlot.jsx';
import {FilterToolbar} from '../components/WorkspaceFilters.jsx';
import {ExcelButton} from '../components/ExcelTable.jsx';
import TablePagination,{useTablePage} from '../components/TablePagination.jsx';
import RequestDialog from '../components/RequestDialog.jsx';
import {ChartInfo} from '../components/ChartFrame.jsx';
import '../styles/workspace-refinement.css';
const headers=['Id agent','Nom','Rôle','Zone','MBA','DILE','AM','Nom AM','Contrôles'];
const fields=['name','role','zone','region','department','arrondissement','mba','dile','am'];
const labels={name:'Nom',role:'Rôle',zone:'Zone',region:'Région',department:'Département',arrondissement:'Arrondissement',mba:'MBA',dile:'DILE',am:'Area manager'};
export default function HierarchyAdmin(){
 const [state,setState]=useState({loading:true}),[search,setSearch]=useState(''),[open,setOpen]=useState(false),[filters,setFilters]=useState({}),[revision,setRevision]=useState(0),[draft,setDraft]=useState(null),[restore,setRestore]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 useEffect(()=>{let live=true;setState(previous=>({...previous,loading:true}));authRequest('/api/analysis-selection?view=hierarchy').then(data=>{if(live)setState({data});}).catch(e=>{if(live)setState({error:e.message});});return()=>{live=false;};},[revision]);
 const all=state.data?.rows||[];
 const rows=all.filter(r=>Object.entries(filters).every(([key,value])=>!value||(key==='issue'?value==='issues'?r.issues.length:r.issues.includes(value):key==='edited'?r.edited:r[key]===value))&&[r.id,r.name,r.role,r.amName,r.zone,r.dile,r.mba,...r.issues].join(' ').toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr')));
 const page=useTablePage(rows),values=key=>[...new Set(all.map(r=>r[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
 const parentOptions=key=>all.filter(r=>key==='am'?['AREA MANAGER','AM'].includes(r.role.toUpperCase()):r.role.toUpperCase()===key.toUpperCase());
 const cells=r=>[r.id,r.name,r.role,r.zone,r.mba,r.dile,r.am,r.amName,r.issues.join(' · ')||'Aucune anomalie détectée'];
 async function save(event){
  event.preventDefault();setBusy(true);setError('');
  try{
   await authRequest('/api/analysis-selection',{action:restore?'restore-agent':'save-agent',id:restore?.id||draft.id,revision:state.data.revision,profile:draft?Object.fromEntries(fields.map(k=>[k,draft[k]||''])):undefined});
   setDraft(null);setRestore(null);setRevision(n=>n+1);setMessage('Profil enregistré. Les rattachements seront utilisés dans les analyses.');
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 function edit(row){setError('');setMessage('');setDraft({...row,dile:row.dile===row.id?'':row.dile,mba:row.mba===row.id?'':row.mba});}
 const selectFilter=(key,label,options)=> <label key={key}>{label}<select aria-label={label} value={filters[key]||''} onChange={e=>setFilters({...filters,[key]:e.target.value})}><option value="">Tous</option>{options.map(o=><option key={o.value||o} value={o.value||o}>{o.label||o}</option>)}</select></label>;
 return <div className="role-operations supply-workspace"><div className="app-shell">
  <aside className="sidebar"><div className="sidebar__brand"><span className="sidebar-wordmark">uStock</span></div><AdminNavigation/><div className="sidebar__bottom"><AccountMenu/></div></aside>
  <main className="main-content"><header className="topbar"><h1>Hiérarchie des agents</h1><NavbarToolsMount><FilterToolbar filters={filters} open={open} onToggle={()=>setOpen(v=>!v)} searchValue={search} onSearch={setSearch}/></NavbarToolsMount></header>
   {state.loading&&<p role="status">Chargement du référentiel…</p>}{state.error&&<p role="alert">{state.error}</p>}
   {message&&<p className="supply-success" role="status">{message}</p>}{error&&!draft&&!restore&&<p className="supply-error" role="alert">{error}</p>}
   {open&&<section id="live-filters" className="panel workspace-filters"><div className="workspace-filter-heading"><strong>Filtrer les agents</strong><div><button className="link-button" onClick={()=>setFilters({})}>Réinitialiser</button><button className="secondary-button" aria-label="Fermer les filtres" onClick={()=>setOpen(false)}><X size={16}/></button></div></div><div className="workspace-filter-grid">
    {selectFilter('role','Rôle',values('role'))}{selectFilter('zone','Zone',values('zone'))}
    {selectFilter('am','Area manager',parentOptions('am').map(r=>({value:r.id,label:r.name})))}
    {selectFilter('dile','DILE',parentOptions('dile').map(r=>({value:r.id,label:r.name})))}
    {selectFilter('issue','Contrôles hiérarchiques',[{value:'issues',label:'Agents à vérifier'},...[...new Set(all.flatMap(r=>r.issues))].sort()])}
    {selectFilter('edited','Profils modifiés',[{value:'yes',label:'Modifiés dans uStock'}])}
   </div></section>}
   <section className="panel"><div className="supply-module-heading"><h2>{rows.length} agents</h2><div className="supply-inline-actions"><ChartInfo title="Hiérarchie des agents" explanation="Modifiez le profil et ses responsables avec le crayon. La correction est conservée dans uStock et utilisée dans les analyses, sans modifier Upya ni les fichiers Excel. Rétablir la source annule cette correction. Une zone différente de celle de l’AM reste un point à vérifier."/><ExcelButton title="Controle hierarchie agents" headers={headers} rows={rows.map(cells)}/></div></div>
    <div className="supply-table-scroll"><table className="supply-table"><thead><tr>{[...headers,'Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{page.rows.map(r=><tr key={r.id}>{cells(r).map((v,i)=><td key={i}>{v||'—'}</td>)}<td><div className="supply-inline-actions"><button className="secondary-button" aria-label={'Modifier le profil de '+r.name} onClick={()=>edit(r)}><Pencil size={15}/></button>{r.edited&&<button className="secondary-button" aria-label={'Rétablir la source de '+r.name} onClick={()=>{setRestore(r);setError('');}}><RotateCcw size={15}/></button>}</div></td></tr>)}{!rows.length&&<tr><td colSpan={10}>Aucun agent pour ces filtres.</td></tr>}</tbody></table></div><TablePagination {...page}/></section>
   {(draft||restore)&&<RequestDialog eyebrow="Administration" title={restore?'Rétablir le profil source':'Modifier le profil agent'} busy={busy} onClose={()=>{setDraft(null);setRestore(null);}}><form onSubmit={save}>
    {error&&<p role="alert" className="supply-error">{error}</p>}
    {restore?<p>Rétablir les informations du référentiel pour {restore.name} ({restore.id}) ? Les analyses utiliseront à nouveau ces informations.</p>:<><p>{draft.id}</p><div className="workspace-filter-grid">
     {fields.map(key=><label key={key}>{labels[key]}{['mba','dile','am'].includes(key)?<select aria-label={labels[key]+' du profil'} value={draft[key]||''} onChange={e=>setDraft({...draft,[key]:e.target.value})}><option value="">Non renseigné</option>{parentOptions(key).filter(r=>r.id!==draft.id||key==='am').map(r=><option key={r.id} value={r.id}>{r.name} · {r.id}</option>)}{draft[key]&&!parentOptions(key).some(r=>r.id===draft[key])&&<option value={draft[key]}>{draft[key]} · à corriger</option>}</select>:key==='role'?<select aria-label="Rôle du profil" required value={draft.role} onChange={e=>setDraft({...draft,role:e.target.value})}>{[...new Set([...values('role'),'AREA MANAGER','DILE','MBA','BA+','POINT RELAIS'])].map(role=><option key={role}>{role}</option>)}</select>:<input aria-label={labels[key]+' du profil'} required={key==='name'} maxLength={200} value={draft[key]||''} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>}</label>)}
    </div></>}
    <div className="workspace-page-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setDraft(null);setRestore(null);}}>Annuler</button><button className="supply-primary" disabled={busy||state.loading}>{busy?'Enregistrement…':restore?'Rétablir la source':'Enregistrer'}</button></div>
   </form></RequestDialog>}
  </main></div></div>;
}
