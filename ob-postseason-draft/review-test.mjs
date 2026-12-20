import assert from 'node:assert/strict';
import {samePool} from './review.mjs';
const pool=['QB','WR'].map((position,id)=>({id,name:'Sample '+id,position,team:'IND'}));
assert.ok(samePool(pool,[...pool].reverse()));
for(const key of ['id','name','position','team'])assert.ok(!samePool(pool,[{...pool[0],[key]:'Other'},pool[1]]));
assert.ok(!samePool(pool,[pool[0],pool[0]]));
assert.ok(!samePool(pool,pool.slice(1)));
