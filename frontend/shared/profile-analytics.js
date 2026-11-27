export const profileAnalyticsMenus={
 commercial:[['carte','Carte du stock','map'],['performance','Comparaison des performances','performance'],['previsions','Prévisions des besoins','forecast'],['analytique','Analytique','analytics']],
 supply:[['carte','Carte du stock','map'],['previsions','Prévisions des besoins','forecast']],
};
export function profileAnalyticsApi(path){
 const match=/^\/api\/(commercial|supply-chain)\/(stock|sales-export|sales)$/.exec(path);
 return match?{role:match[1]==='commercial'?'commercial':'supply',namespace:match[1],kind:match[2]}:null;
}
export function canReadProfileAnalytics(userRole,api,params,method='GET'){
 if(api.kind==='sales')return api.role==='commercial'&&method==='GET'&&['admin','commercial'].includes(userRole)&&!params.has('adminExport')&&!params.has('scope');
 return method==='GET'&&['admin',api.role].includes(userRole)&&!params.has('adminExport')&&!params.has('scope')&&['stock',...profileAnalyticsMenus[api.role].map(m=>m[2])].includes(params.get('view')||'stock');
}
