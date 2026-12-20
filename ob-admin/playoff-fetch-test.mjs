import assert from 'node:assert/strict';
import {fetchPlayoffTeams} from './playoff-fetch.mjs';
import {ids} from './load-team.mjs';
const teams=Object.keys(ids).slice(0,14),cache=new Map(),calls=[];
let active=0,peak=0;
const opts={teams,year:2026,cache,consume:async()=>true,current:()=>true,progress:()=>{},
 lookup:async team=>{
  calls.push(team);active++;peak=Math.max(active,peak);
  await new Promise(resolve=>setTimeout(resolve,2));active--;
  if(team===teams[0]&&calls.length<=14)throw Error();
  return {year:team===teams[1]&&calls.length<=14?2025:2026,players:[{external_id:String(ids[team]),name:'Fixture',position:'WR'}]};
 }};
const a=await fetchPlayoffTeams(opts);
assert.deepEqual(a.missing,teams.slice(0,2));assert.equal(peak,3);assert.equal(a.players.length,12);
const b=await fetchPlayoffTeams(opts);
assert.equal(b.players.length,14);assert.equal(calls.length,16);
assert.deepEqual(b.players.map(x=>x.team),teams);
const stopped=await fetchPlayoffTeams({...opts,cache:new Map(),consume:async()=>false});
assert.ok(stopped.limited);assert.equal(stopped.missing.length,14);
assert.equal((await fetchPlayoffTeams({...opts,cache:new Map(),current:()=>false})).players.length,0);
await assert.rejects(fetchPlayoffTeams({...opts,teams:teams.map(()=>teams[0])}));
