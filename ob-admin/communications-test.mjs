import assert from 'node:assert/strict';
import {draftStatus} from './communications.mjs';
const window={as_of:'2026-12-19T12:00Z',opens_at:'2026-12-20T12:00Z',deadline_at:'2026-12-22T12:00Z',window:'Scheduled'};
const row={status:'not_queued',expires_at:'2026-12-23T12:00Z'};
for(const [change,label] of [
 [{},'Await rankings'],[{expires_at:null},'Issue invitation'],[{expires_at:'2026-12-19T11:00Z'},'Renew invitation'],
 [{expires_at:'2026-12-20T11:00Z'},'Expires before opening'],[{expires_at:'2026-12-21T12:00Z'},'Expires before deadline'],
 [{status:'uncertain'},'Check delivery'],[{status:'failed'},'Check delivery'],[{submitted:true},'Receipt recorded'],[{status:'pending'},'Await delivery']
])assert.equal(draftStatus({...row,...change},window).next,label);
assert.equal(draftStatus(row,{...window,window:'Closed'}).next,'Window closed');
console.log('10 invitation and receipt statuses passed');
