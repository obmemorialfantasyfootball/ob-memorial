export const slots={QB:1,RB:2,WR:3,TE:1,K:1,DST:1};
export function validate(pool,rankings,priorities){
 if(!Array.isArray(pool)||new Set(pool.map(x=>x.id)).size!==pool.length||pool.some(x=>!Object.hasOwn(slots,x.position)||typeof x.id!=='string'))throw Error('Invalid candidate pool');
 if(!Array.isArray(priorities)||priorities.length!==9||Object.keys(slots).some(p=>priorities.filter(x=>x===p).length!==slots[p]))throw Error('Rank all nine roster slots');
 if(!rankings||Object.keys(rankings).length!==6)throw Error('Six position lists required');
 for(const p of Object.keys(slots)){const ids=pool.filter(x=>x.position===p).map(x=>x.id),r=rankings[p];if(ids.length<slots[p]||!Array.isArray(r)||r.length!==ids.length||new Set(r).size!==r.length||r.some(x=>!ids.includes(x)))throw Error('Rank every '+p+' candidate');}
 return {preferences:rankings,priorities};
}
export function move(list,index,delta){const out=[...list],j=index+delta;if(index>=0&&index<out.length&&j>=0&&j<out.length)[out[index],out[j]]=[out[j],out[index]];return out;}
