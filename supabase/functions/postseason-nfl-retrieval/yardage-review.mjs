// Explicit human-reviewed evidence only; never infer zeros from position or omission.
export function resolveYardage(preview,evidence){
 if(!Array.isArray(preview?.rows)||!Array.isArray(evidence)||evidence.length>600)throw Error('Invalid review');
 const rows=preview.rows.map(r=>({...r})), byId=new Map(rows.map(r=>[r.player_id,r])), seen=new Set(), resolutions=[];
 for(const e of evidence){const r=byId.get(e.player_id),k=e.category,key=e.player_id+':'+k;
 if(!r||!['passing','rushing','receiving'].includes(k)||seen.has(key)||r[k]!==null||e.yards!==0||!['verified_zero','confirmed_inactive'].includes(e.kind)||typeof e.reference!=='string'||!e.reference.trim()||e.reference.length>1000)throw Error('Invalid zero evidence');
 if(e.kind==='confirmed_inactive'&&['passing','rushing','receiving'].some(c=>r[c]!==null&&r[c]!==0))throw Error('Inactive conflicts with reported yardage');
 seen.add(key);r[k]=0;resolutions.push({...e,reference:e.reference.trim()});}
 return {...preview,rows,resolutions,unresolved:rows.flatMap(r=>['passing','rushing','receiving'].filter(k=>r[k]===null).map(category=>({player_id:r.player_id,category}))),requiresHumanReview:true,readyForImport:false};
}
