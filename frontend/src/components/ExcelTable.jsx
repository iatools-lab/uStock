import { useState } from 'react';
import { Download } from 'lucide-react';
import {useTableSearch} from './TableSearchContext.jsx';

export function ExcelButton({title,headers,rows,metadata=[],getData,iconOnly=false}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function download(){
    setBusy(true);setError('');
    try{
      const data=getData?await getData():{headers,rows,metadata};
      const {default:writeExcel}=await import('write-excel-file/browser');
      const header=data.headers.map(value=>({value,fontWeight:'bold',backgroundColor:'#001a70',textColor:'#ffffff'}));
      const sheets=[{sheet:'Donnees',data:[header,...data.rows],columns:data.headers.map((_,i)=>({width:i?22:38}))}];
      if(data.metadata?.length)sheets.push({sheet:'Perimetre',data:[['Tableau',title],...data.metadata],columns:[{width:28},{width:60}]});
      const file=title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/-$/,'');
      await writeExcel(sheets).toFile(`${file}.xlsx`);
    }catch(error){setError(getData&&error.message?error.message:'Export indisponible. Réessayez.');}finally{setBusy(false);}
  }
  return <div className={iconOnly?'sales-download':''}><button type="button" className={`secondary-button excel-download ${iconOnly?'excel-download--icon':''}`} disabled={busy} aria-busy={busy} title={`Télécharger Excel : ${title}`} onClick={e=>{e.stopPropagation();download();}} aria-label={`Télécharger Excel : ${title}`}><Download size={15}/>{iconOnly?(busy&&<span className="sr-only">Export en cours</span>):busy?'Export…':'Excel'}</button>{error&&<small role="alert">{error}</small>}</div>;
}

export default function ExcelTable({title,headers,rows,totals,metadata=[]}){
  const search=useTableSearch().trim().toLocaleLowerCase('fr');
  const visible=search?rows.filter(row=>row.some(value=>String(value??'').toLocaleLowerCase('fr').includes(search))):rows;
  const text=value=>typeof value==='number'?value.toLocaleString('fr-FR'):value;
  return <section className="panel table-panel"><div className="panel__head"><h2>{title}</h2><ExcelButton title={title} headers={headers} rows={totals&&!search?[...visible,totals]:visible} metadata={search?[...metadata,['Recherche',search]]:metadata}/></div><div className="table-scroll"><table><thead><tr>{headers.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{visible.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{text(v)}</td>)}</tr>)}{!visible.length&&<tr><td colSpan={headers.length}>Aucun résultat.</td></tr>}</tbody>{totals&&!search&&<tfoot><tr>{totals.map((v,j)=><th key={j}>{text(v)}</th>)}</tr></tfoot>}</table></div></section>;
}
