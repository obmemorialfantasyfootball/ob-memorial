import {loadTeam} from './load-team.mjs';
export async function fetchPlayoffTeams({teams,year,cache,consume,current,progress,lookup=loadTeam}){
 if(teams.length!==14||new Set(teams).size!==14||!Number.isInteger(year))throw Error('Check approved teams');
 const queue=teams.filter(t=>!cache.has(t));
 let limited=false,done=14-queue.length;
 async function worker(){
  while(queue.length&&current()&&!limited){
   const team=queue.shift();
   try{
    if(!await consume()){limited=true;break}
    if(!current())return;
    const data=await lookup(team);
    if(!current())return;
    if(data.year!==year||!data.players?.length||data.players.length>70)throw Error();
    cache.set(team,data.players.map(({external_id,name,position})=>({external_id,name,position,team})));
   }catch{/* Missing clubs remain retryable. */}
   if(current())progress(++done);
  }
 }
 await Promise.all([worker(),worker(),worker()]);
 const missing=teams.filter(t=>!cache.has(t));
 return {missing,limited,players:teams.flatMap(t=>cache.get(t)||[])};
}
