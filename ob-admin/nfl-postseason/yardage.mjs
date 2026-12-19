import {inspectSummary} from './espn-summary.mjs';
import {canonicalTeam} from './teams.mjs';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
// Experimental ESPN boxscore adapter. Missing categories are not evidence of zero.
export function extractYardage({payload,expected,roster}){
 inspectSummary(payload,expected);
 const teams=[canonicalTeam(expected.home),canonicalTeam(expected.away)], groups=payload?.boxscore?.players;
 if(!Array.isArray(groups)||groups.length!==2||!Array.isArray(roster)||roster.length>200)throw Error('Invalid boxscore or roster');
 const byId=new Map(), used=new Set(), seenTeams=new Set(), issues=[];
 for(const r of roster){if(!/^\d+$/.test(r.external_id)||!uuid(r.player_id)||!teams.includes(r.team)||byId.has(r.external_id)||used.has(r.player_id.toLowerCase()))throw Error('Invalid roster mapping');byId.set(r.external_id,{...r});used.add(r.player_id.toLowerCase());}
 const values=new Map();
 for(const group of groups){const team=canonicalTeam(group.team?.abbreviation);if(!teams.includes(team)||seenTeams.has(team)||!Array.isArray(group.statistics))throw Error('Invalid boxscore team');seenTeams.add(team);const seen=new Set();
 for(const cat of group.statistics){if(!['passing','rushing','receiving'].includes(cat.name))continue;if(seen.has(cat.name)||!Array.isArray(cat.labels)||cat.labels.filter(x=>x==='YDS').length!==1||!Array.isArray(cat.athletes)||cat.athletes.length>100)throw Error('Invalid yardage category');seen.add(cat.name);const idx=cat.labels.indexOf('YDS');const rows=new Set();
 for(const a of cat.athletes){const id=a.athlete?.id,r=byId.get(id);if(typeof id!=='string'||!r||r.team!==team||rows.has(id))throw Error('Unmapped or duplicate athlete');rows.add(id);const raw=a.stats?.[idx];if(!Array.isArray(a.stats)||a.stats.length!==cat.labels.length||!/^[-]?\d{1,3}$/.test(String(raw)))throw Error('Invalid yardage');const row=values.get(id)||{};row[cat.name]=Number(raw);values.set(id,row);}}
 for(const name of ['passing','rushing','receiving'])if(!seen.has(name))issues.push({team,reason:'Missing '+name+' category'});
 }
 const rows=roster.map(r=>{const v=values.get(r.external_id)||{};return {player_id:r.player_id,passing:v.passing??null,rushing:v.rushing??null,receiving:v.receiving??null};});
 return {rows,issues,requiresHumanReview:true,readyForImport:false};
}
