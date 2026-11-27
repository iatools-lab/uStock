export function recentFirst(rows){
 const date=row=>{const value=row.sentAt||row.shippedAt||row.dispatchedAt||row.createdAt||row.date||row.month;const time=Date.parse(value||'');return Number.isFinite(time)?time:-Infinity;};
 return [...rows].sort((a,b)=>{const left=date(a),right=date(b);return left===right?0:left>right?-1:1;});
}
