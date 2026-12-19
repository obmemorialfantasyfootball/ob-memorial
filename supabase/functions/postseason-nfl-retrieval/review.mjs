import {parseFinalScore,shutoutCredits} from './final-score.mjs';
import {normalizeScoringCredits} from './scoring.mjs';
// Review a complete game credit list before any write. NFL scoreboard points
// cannot be reconstructed from fantasy credits alone (multiple recipients).
export function reviewGame({payload,expected,rows}){
 const final=parseFinalScore(payload,expected);
 if(!Array.isArray(rows)||rows.length>199)throw Error('Invalid reviewed game credit list');
 if(rows.some(r=>r?.event_type==='shutout'||r?.play_id==='final-shutout'))throw Error('Shutouts must be derived from final score');
 const combined=[...rows,...shutoutCredits(final)];
 const credits=combined.length?normalizeScoringCredits(combined,final.home,final.away):[];
 for(const c of credits){if(c.event_type==='shutout')continue;if((c.team===final.home?final.home_score:final.away_score)===0)throw Error('Scoring credit for scoreless team');}
 return {final,rows:combined,credits,requiresCompletenessReview:true};
}
