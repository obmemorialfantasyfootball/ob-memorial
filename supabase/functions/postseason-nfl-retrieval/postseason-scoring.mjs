import {previewPostseasonGame} from './game-preview.mjs';
import {extractYardage} from './yardage.mjs';
// Read-only combined preview. Never substitutes zero for missing statistics.
export function previewPostseasonScoring(args,approved){
 const events=previewPostseasonGame(args,approved);
 const yardage=extractYardage(args);
 const issues=[...events.issues,...yardage.issues];
 const roster=new Map(args.roster.map(r=>[r.external_id,r]));
 const credits=events.credits.map(c=>({...c,player_id:c.player_id===null?null:roster.get(c.player_id)?.player_id}));
 if(credits.some(c=>c.player_id===undefined))throw Error('Unmapped scoring recipient');
 const missing=yardage.rows.filter(r=>['passing','rushing','receiving'].some(k=>r[k]===null));
 for(const r of missing)issues.push({player_id:r.player_id,reason:'Yardage requires explicit review'});
 return {final:events.final??null,credits,yardage:yardage.rows,issues,readyForReview:events.readyForReview,complete:events.readyForReview&&issues.length===0,requiresHumanReview:true,readyForImport:false};
}
