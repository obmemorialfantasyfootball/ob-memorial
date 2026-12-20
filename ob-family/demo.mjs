import {sampleDraft} from '../ob-public-entry/practice.mjs';
import {board} from './board.mjs';
import {validate} from '../ob-postseason-draft/ranking.mjs';
export const endpoint='offline';
export function invitation(){return {}}
const pool=sampleDraft();
export async function loadForm(){return {status:'open',candidates:pool,deadline:new Date(Date.now()+86400000).toISOString()}}
export async function submitRankings(_,credential,{preferences,priorities}){
 validate(pool,preferences,priorities);
 const remaining=new Map(pool.map(x=>[x.id,x]));
 const teams=Array.from({length:4},(_,i)=>({label:i?'Sample '+i:'You',roster:[],points:0}));
 priorities.forEach((position,r)=>{
  teams.forEach((team,i)=>{
   const ids=preferences[position],start=i?i*2:0;
   const id=ids.slice(start).concat(ids.slice(0,start)).find(id=>remaining.has(id));
   const row=remaining.get(id);remaining.delete(id);
   const points=(i+r*3)%11;
   team.roster.push({...row,points,round:r+1});team.points+=points;
  });
 });
 const root=document.querySelector('#familyBoard');
 board(root,teams.sort((a,b)=>b.points-a.points));
 root.querySelector('h2').textContent='Practice results · 36 picks';
 root.querySelector('p').textContent='You drafted first in each round. Three sample teams used your position order with different rankings. All points are simulated.';
 root.querySelector('details').open=true;
 return 'Practice only';
}
