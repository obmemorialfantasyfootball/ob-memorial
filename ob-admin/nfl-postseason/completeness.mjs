import {previewPostseasonScoring} from './postseason-scoring.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
// Required player IDs must be obtained independently from the approved database rosters.
export function verifyCompleteness(args,approved,requiredPlayerIds){
 if(!Array.isArray(requiredPlayerIds)||requiredPlayerIds.length>90||requiredPlayerIds.some(x=>!uuid(x))||new Set(requiredPlayerIds.map(x=>x.toLowerCase())).size!==requiredPlayerIds.length)throw Error('Invalid required player list');
 const preview=previewPostseasonScoring(args,approved),issues=[...preview.issues];
 const rows=new Map(preview.yardage.map(r=>[r.player_id.toLowerCase(),r]));
 for(const id of requiredPlayerIds){const row=rows.get(id.toLowerCase());if(!row)issues.push({player_id:id,reason:'Required drafted player missing from roster statistics'});else if(['passing','rushing','receiving'].some(k=>!Number.isSafeInteger(row[k])))issues.push({player_id:id,reason:'Required drafted player has incomplete yardage'});}
 if(preview.final&&preview.final.home_score===preview.final.away_score)issues.push({reason:'Playoff final cannot be tied'});
 return {...preview,issues,requiredPlayerCount:requiredPlayerIds.length,complete:preview.complete&&issues.length===0,readyForImport:false,requiresHumanReview:true};
}
