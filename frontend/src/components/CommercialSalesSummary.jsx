import {useEffect,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {authFetch} from '../auth/AuthContext.jsx';
import HomeSalesCharts from './HomeSalesCharts.jsx';
export default function CommercialSalesSummary({selectionRevision}){
 const [params]=useSearchParams(),[state,setState]=useState({}),[retry,setRetry]=useState(0);
 const query=new URLSearchParams([...params].filter(([key])=>['date','startDate','endDate','granularity','product','region','zone','department','arrondissement','amId','shopId','holderId','dileId'].includes(key))).toString();
 const key=query+':'+selectionRevision;
 useEffect(()=>{
  let live=true;const controller=new AbortController();setState({key,loading:true});
  authFetch('/api/commercial/sales?'+query,{signal:controller.signal}).then(async response=>{const result=await response.json();if(!response.ok)throw new Error(result.error||'Lecture des ventes indisponible.');if(!result.analysis?.window||!Array.isArray(result.analysis.rows))throw new Error('Historique des ventes incomplet.');return result.analysis;}).then(analysis=>{if(live)setState({key,analysis});}).catch(error=>{if(live)setState({key,error:error.message});});
  return()=>{live=false;controller.abort();};
 },[query,key,retry]);
 if(state.key!==key||state.loading)return <p role="status">Chargement de l’évolution des ventes…</p>;
 if(state.error)return <p role="alert">Évolution des ventes indisponible : {state.error} <button className="secondary-button" onClick={()=>setRetry(n=>n+1)}>Réessayer</button></p>;
 return <HomeSalesCharts analysis={state.analysis}/>;
}
