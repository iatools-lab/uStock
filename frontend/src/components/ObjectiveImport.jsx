import {objectiveIdentity} from '../../shared/sales-objectives.js';
import {useState} from 'react';
import RequestDialog from './RequestDialog.jsx';
import {parseWideObjectiveImport} from '../../shared/objective-import.js';
export default function ObjectiveImport({catalogue,targets,busy,onClose,onSave}){
 const [rows,setRows]=useState([]),[error,setError]=useState(''),[reading,setReading]=useState(false),[book,setBook]=useState([]),[sheet,setSheet]=useState(''),[year,setYear]=useState('2026');
 function preview(table,selectedYear=year){setError('');try{const parsed=parseWideObjectiveImport(table,catalogue.participants,Number(selectedYear));if(parsed.length>1000)throw new Error('1 000 objectifs maximum.');setRows(parsed);}catch(e){setRows([]);setError(e.message);}}
 async function read(file){setRows([]);setBook([]);setError('');if(!file)return;if(file.size>5000000){setError('Fichier trop volumineux : 5 Mo maximum.');return;}setReading(true);try{const {default:readExcel}=await import('read-excel-file/browser');const sheets=await readExcel(file);const loaded=sheets[0]?.data?sheets:[{sheet:'Objectifs',data:sheets}];setBook(loaded);setSheet(loaded[0].sheet);preview(loaded[0].data);}catch(e){setError(e.message);}finally{setReading(false);}}

 const existing=new Set(targets.map(objectiveIdentity));
 const validated=rows.map(r=>({...r,error:r.error||(existing.has(objectiveIdentity(r))?'Doublon exact : mois, Id, zone, arrondissement et kits':'')}));
 const invalid=validated.some(r=>r.error);
 return <RequestDialog title="Importer les objectifs" busy={busy||reading} onClose={onClose}>
 <p className="decision-note">Conservez le format du fichier initial : région, Id, couverture, contributions et colonnes mensuelles volume/revenu. Remplacez simplement Dile par Id et renseignez les identifiants Upya. Le nom, le rôle et la zone sont retrouvés automatiquement. Les cellules mensuelles vides sont ignorées.</p>
 <a className="secondary-button" href="/templates/Modele-objectifs-Id.xlsx" download>Télécharger le modèle Excel</a>
 <div className="supply-form-grid"><label>Année des objectifs<input aria-label="Année des objectifs" type="number" min="2020" max="2100" value={year} onChange={e=>{setYear(e.target.value);const selected=book.find(b=>b.sheet===sheet);if(selected)preview(selected.data,e.target.value);}}/></label>{book.length>0&&<label>Feuille<select aria-label="Feuille Excel" value={sheet} onChange={e=>{setSheet(e.target.value);preview(book.find(b=>b.sheet===e.target.value).data);}}>{book.map(b=><option key={b.sheet}>{b.sheet}</option>)}</select></label>}</div>
 <label>Fichier Excel<input aria-label="Fichier des objectifs" type="file" accept=".xlsx" disabled={busy||reading} onChange={e=>read(e.target.files?.[0])}/></label>
 {reading&&<p role="status">Lecture du fichier…</p>}
 {!!validated.length&&<div className="supply-table-scroll objective-import-table"><table className="supply-table"><thead><tr>{['Ligne','Id agent','Nom','Profil','Zone','Arrondissement / couverture','Mois','Kits','Revenu FCFA','Vérification'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{validated.map(r=><tr key={r.line}><td>{r.line}</td><td>{r.agentId}</td><td>{r.participant?.name||'—'}</td><td>{r.participant?.kind==='am'?'AM':r.participant?'DILE':'—'}</td><td>{r.zone||'—'}</td><td>{r.arrondissement||'—'}</td><td>{r.month}</td><td>{Number.isFinite(r.quantity)?r.quantity:'—'}</td><td>{r.cashTarget??'—'}</td><td>{r.error||(r.rounded?`Arrondi : ${r.sourceQuantity} → ${r.quantity}`:'Prêt')}</td></tr>)}</tbody></table></div>}
 {validated.some(r=>r.rounded)&&<p className="decision-note">Les formules Excel contiennent des décimales masquées. Les objectifs sont arrondis à l’unité, comme les nombres affichés dans le fichier. La valeur brute est conservée pour vérification.</p>}
 {invalid&&<p role="alert">Corrigez les lignes signalées dans le fichier avant de l’importer.</p>}
 {error&&<p role="alert" className="supply-error">{error}</p>}
 <div className="supply-detail-actions"><button className="secondary-button" disabled={busy||reading} onClick={onClose}>Fermer</button><button className="supply-primary" disabled={busy||reading||!rows.length||invalid} onClick={async()=>{setError('');try{await onSave(rows.map(({agentId,month,quantity,cashTarget,sourceQuantity,zone,arrondissement})=>({agentId,month,quantity,cashTarget,sourceQuantity,zone,arrondissement})),'Import Excel',true);}catch(e){setError(e.message);}}}>Importer {rows.length} objectifs</button></div>
 </RequestDialog>;
}
