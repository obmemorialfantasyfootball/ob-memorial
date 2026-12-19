import {inspectSummary} from './espn-summary.mjs';
import {reviewRecipients} from './recipient-review.mjs';
// Explicit normalized evidence contract; not a verified ESPN schema.
const kinds={passing_td:['passer','receiver'],rushing_td:['rusher'],return_td:['returner'],field_goal:['kicker'],extra_point:['kicker'],safety:[],two_point_pass:['passer','receiver'],two_point_rush:['rusher']};
export function proposeAssignments({payload,expected,evidence,roster}){
 const summary=inspectSummary(payload,expected);
 if(!Array.isArray(evidence)||evidence.length>200||!Array.isArray(roster)||roster.length>200)throw Error('Invalid evidence or roster');
 const byId=new Map(), players=new Map();
 for(const r of roster){if(typeof r.external_id!=='string'||!r.external_id.trim()||players.has(r.external_id)||![summary.home,summary.away].includes(r.team))throw Error('Invalid roster');players.set(r.external_id,r.team);}
 for(const e of evidence){if(typeof e?.id!=='string'||byId.has(e.id)||!summary.plays.some(p=>p.id===e.id))throw Error('Invalid evidence identity');byId.set(e.id,e);}
 const assignments=[],issues=[];
 for(const p of summary.plays){const e=byId.get(p.id);try{
 if(!e||e.team!==p.team||e.source_type!==p.type||e.source_text!==p.text||!Object.hasOwn(kinds,e.kind))throw Error('Missing or stale structured evidence');
 const roles=kinds[e.kind], participants={};
 if(!Array.isArray(e.recipients)||e.recipients.length!==roles.length)throw Error('Incomplete recipients');
 for(const r of e.recipients){if(!roles.includes(r.role)||Object.hasOwn(participants,r.role)||players.get(r.player_id)!==p.team||Object.values(participants).includes(r.player_id))throw Error('Ambiguous recipient');participants[r.role]=r.player_id;}
 const distance=['passing_td','rushing_td','return_td','field_goal'].includes(e.kind);
 if(distance?(!Number.isInteger(e.yards)||e.yards<0||e.yards>(e.kind==='field_goal'?100:99)):e.yards!=null)throw Error('Invalid distance');
 assignments.push({id:p.id,team:p.team,source_type:p.type,source_text:p.text,kind:e.kind,yards:e.yards,participants});
 }catch(err){issues.push({play_id:p.id,reason:err.message});}}
 let preview=null;if(!issues.length){preview=reviewRecipients({payload,expected,assignments,roster,reviewed:true});issues.push(...preview.issues);}
 return {assignments,issues,preview,readyForReview:issues.length===0,requiresHumanReview:true};
}
