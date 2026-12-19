import {inspectSummary} from './espn-summary.mjs';
import {extractScoringPlays} from './extraction.mjs';
import {canonicalTeam} from './teams.mjs';
// Explicit reviewed mapping, not inferred from provider prose.
const roles={passing_td:['passer','receiver'],rushing_td:['rusher'],return_td:['returner'],field_goal:['kicker'],extra_point:['kicker'],safety:[],two_point_pass:['passer','receiver'],two_point_rush:['rusher']};
export function reviewRecipients({payload,expected,assignments,roster,reviewed=false}){
 if(reviewed!==true)throw Error('Recipient review required');
 const summary=inspectSummary(payload,expected);
 if(!Array.isArray(assignments)||assignments.length!==summary.plays.length||!Array.isArray(roster)||roster.length>200)throw Error('Incomplete review');
 const players=new Map();for(const r of roster){if(typeof r?.external_id!=='string'||!r.external_id.trim()||players.has(r.external_id))throw Error('Invalid roster identity');const team=canonicalTeam(r.team);if(![summary.home,summary.away].includes(team))throw Error('Invalid roster team');players.set(r.external_id,team);}
 const mappings=new Map();for(const a of assignments){if(typeof a?.id!=='string'||mappings.has(a.id))throw Error('Duplicate assignment');mappings.set(a.id,a);}
 const plays=summary.plays.map(p=>{const a=mappings.get(p.id);if(!a||!Object.hasOwn(roles,a.kind)||a.source_type!==p.type||a.source_text!==p.text||a.team!==p.team)throw Error('Missing or stale play review');const required=roles[a.kind];const participants=a.participants??{};if(Object.keys(participants).length!==required.length||required.some(role=>players.get(participants[role])!==p.team)||new Set(Object.values(participants)).size!==required.length)throw Error('Invalid scoring recipients');return {id:p.id,team:p.team,kind:a.kind,yards:a.yards,participants};});
 const result=extractScoringPlays({...summary,plays});return {...result,summary,requiresHumanReview:true};
}
