import {normalizeScoringCredits} from './scoring.mjs';
import {canonicalTeam} from './teams.mjs';
// Structured provider adapter contract. No inference from free-text descriptions.
export function extractScoringPlays({plays,home,away,home_score,away_score}){
 home=canonicalTeam(home);away=canonicalTeam(away);
 if(home===away||!Array.isArray(plays)||plays.length>200||![home_score,away_score].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Invalid game');
 const rows=[],issues=[],seen=new Set(),totals={[home]:0,[away]:0};
 for(const p of plays){
  if(typeof p?.id!=='string'||!p.id.trim()||seen.has(p.id.trim()))throw Error('Invalid or duplicate play ID');seen.add(p.id.trim());
  const team=canonicalTeam(p.team);if(!(team in totals))throw Error('Wrong team');
  const add=(event_type,player_id,yards)=>rows.push({play_id:p.id,event_type,team,player_id,yards});
  const player=(role)=>{const id=p.participants?.[role];if(typeof id!=='string'||!id.trim())throw Error('Missing '+role);return id;};
  const start=rows.length;
  try{let points;switch(p.kind){
   case 'passing_td':add('passing_td',player('passer'),p.yards);add('receiving_td',player('receiver'),p.yards);points=6;break;
   case 'rushing_td':add('rushing_td',player('rusher'),p.yards);points=6;break;
   case 'return_td':add('defense_return_td',null,p.yards);add('return_td',player('returner'),p.yards);points=6;break;
   case 'field_goal':add('field_goal',player('kicker'),p.yards);points=3;break;
   case 'extra_point':add('extra_point',player('kicker'));points=1;break;
   case 'safety':add('safety');points=2;break;
   case 'two_point_pass':add('two_point_conversion',player('passer'));add('two_point_conversion',player('receiver'));points=2;break;
   case 'two_point_rush':add('two_point_conversion',player('rusher'));points=2;break;
   default:throw Error('Unsupported scoring play');
  }normalizeScoringCredits(rows.slice(start),home,away);totals[team]+=points;
  }catch(e){rows.length=start;issues.push({play_id:p.id,reason:e.message});}
 }
 if(totals[home]!==home_score||totals[away]!==away_score)issues.push({reason:'NFL point totals do not reconcile'});
 if(rows.length>199)issues.push({reason:'Scoring batch exceeds review capacity'});
 return {rows,totals,issues,readyForReview:issues.length===0,requiresHumanReview:true};
}
