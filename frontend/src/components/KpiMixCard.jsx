import {useState} from 'react';
import RequestDialog from './RequestDialog.jsx';
import ProductMixDialog from './ProductMixDialog.jsx';
export function mixProducts(products,metric='total'){
 return (products||[]).map(p=>{const stock=Number(p.instock||0),sold=Number(p.deployed||0),defect=Number(p.defective||0);return {id:p.id||p.key||p.product,name:p.name||p.label||p.productName||'Produit non renseigné',instock:metric==='total'||metric==='instock'?stock:0,deployed:metric==='total'||metric==='deployed'?sold:0,defective:metric==='total'||metric==='defective'?defect:0};}).map(p=>({...p,active:p.instock+p.deployed+p.defective})).filter(p=>p.active>0);
}
export function groupMixRows(rows,field){const groups=new Map();for(const r of rows){const id=r.product||r.id||r.key;const p=groups.get(id)||{id,name:r.productName||r.name||r.label,quantity:0};p.quantity+=Number(r[field]||0);groups.set(id,p);}return [...groups.values()];}
export default function KpiMixCard({children,products,metric='total',valueField,title,detail,className='',...props}){
 const [open,setOpen]=useState(false),rows=valueField?(products||[]).map(p=>({id:p.id||p.key||p.product,name:p.name||p.label||p.productName,active:Number(p[valueField]||0)})).filter(p=>p.active>0):mixProducts(products,metric),total=rows.reduce((n,r)=>n+r.active,0);
 const interactive=e=>e.target.closest('button,a,input,select,textarea');
 return <><article {...props} className={`${className} kpi-mix-card`} tabIndex={0} role="button" aria-label={`Voir le mix produit : ${title}`} aria-haspopup="dialog" onClick={e=>{if(!interactive(e))setOpen(true);}} onKeyDown={e=>{if(e.target===e.currentTarget&&['Enter',' '].includes(e.key)){e.preventDefault();setOpen(true);}}}>{children}</article>{open&&(detail?<RequestDialog title={title} onClose={()=>setOpen(false)}>{detail}</RequestDialog>:<ProductMixDialog name={title} products={rows} total={total} caption={title} onClose={()=>setOpen(false)}/> )}</>;
}
