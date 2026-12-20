import assert from 'node:assert/strict';
import {matching,breakdown} from './pool-batch.mjs';
const rows=[{team:'IND',position:'WR',name:'Sample One'},{team:'IND',position:'QB',name:'Sample Two'},{team:'GB',position:'DST',name:'Defense'}];
assert.deepEqual(matching(rows,'IND','WR','  ON E  '),[]);
assert.deepEqual(matching(rows,'IND','WR','  onE  '),rows.slice(0,1));
assert.equal(matching(rows,'IND','','').length,2);
assert.equal(matching(rows,'','','defense').length,1);
assert.equal(breakdown(rows),'1 QB · 1 WR · 1 DST');
