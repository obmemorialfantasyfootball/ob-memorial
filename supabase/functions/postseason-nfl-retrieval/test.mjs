import assert from 'node:assert/strict';import {normalizeSchedule,retrieveSchedule} from './schedule.mjs';
const row={id:'1',home:'KC',away:'DEN',kickoff:'2026-12-20T18:00:00Z'};
let count=0;function test(fn){fn();count++}
for(const [kickoff,expected] of [['2026-12-20T18:00:00Z',true],['2026-12-20T17:59:00Z',false],['2026-12-21T01:20:00Z',true],['2026-12-22T01:20:00Z',false],['2026-09-13T17:00:00Z',true],['2026-09-13T16:59:00Z',false],['2026-12-19T18:00:00Z',false]])test(()=>assert.equal(normalizeSchedule([{...row,kickoff}])[0].eligible,expected));
test(()=>assert.equal(normalizeSchedule([{...row,kickoff:'2026-12-21T01:20:00Z'}])[0].slate_date,'2026-12-20'));
for(const rows of [[row,row],[{...row,away:'KC'}],[{...row,kickoff:'2026-12-20T18:00:00'}],[{...row,id:''}],null])test(()=>assert.throws(()=>normalizeSchedule(rows)));
await assert.rejects(retrieveSchedule({url:'https://example.invalid'}));count++;
await assert.rejects(retrieveSchedule({url:'http://example.invalid',enabled:true}));count++;
await assert.rejects(retrieveSchedule({url:'https://example.invalid',enabled:true,fetcher:async()=>({ok:false})}));count++;
assert.equal((await retrieveSchedule({url:'https://example.invalid',enabled:true,fetcher:async()=>new Response(JSON.stringify([row]))}))[0].eligible,true);count++;
console.log(`${count}/${count} passed`);
