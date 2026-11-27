import {useState} from 'react';
export function useTablePage(rows){
 const signature=JSON.stringify(rows),[state,setState]=useState({signature:'',page:1});
 const pages=Math.max(1,Math.ceil(rows.length/20));
 const page=state.signature===signature?Math.min(state.page,pages):1;
 return {rows:rows.slice((page-1)*20,page*20),page,pages,total:rows.length,onChange:page=>setState({signature,page})};
}
export default function TablePagination({page,pages,total,onChange,label='Pagination du tableau'}){
 if(!total)return null;
 return <nav className="table-pagination" aria-label={label}><span>{(page-1)*20+1}–{Math.min(page*20,total)} sur {total}</span><div><button type="button" className="secondary-button" disabled={page===1} onClick={()=>onChange(page-1)}>Précédent</button><span>Page {page} / {pages}</span><button type="button" className="secondary-button" disabled={page===pages} onClick={()=>onChange(page+1)}>Suivant</button></div></nav>;
}
