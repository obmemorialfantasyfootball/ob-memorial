import {cachedPreview} from './preview-cache.mjs';
import {retrieveScoreboard} from './espn.mjs';
import {normalizeSchedule} from './schedule.mjs';
import {importSchedule} from './import.mjs';

export function checkedSchedule(response,date){
 if(response?.date!==date||response.requires_review!==true||!Array.isArray(response.games)||response.games.length>32)
   throw Error('Schedule response did not match this date.');
 const rows=normalizeSchedule(response.games.map(g=>({id:g.external_game_id,home:g.home,away:g.away,kickoff:g.kickoff_at})));
 if(rows.some(g=>g.slate_date!==date||!/^\d{1,20}$/.test(g.external_game_id)))throw Error('Check the game date and ESPN identity.');
 return rows.sort((a,b)=>a.kickoff_at.localeCompare(b.kickoff_at));
}
export function schedulePanel({panel,current,authorize,request,rpc,renderResult}){
 const make=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e};
 const form=make('form'),date=make('input'),load=make('button','Find NFL games'),out=make('div'),review=make('div');
 form.className='schedule-panel';out.setAttribute('role','status');review.className='operation-result';
 const label=make('label','Game date (Eastern time)');
 date.type='date';date.required=true;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const parts=Object.fromEntries(today.map(p=>[p.type,p.value]));
 const sunday=new Date(parts.year+'-'+parts.month+'-'+parts.day+'T12:00:00Z');
 sunday.setUTCDate(sunday.getUTCDate()+(7-sunday.getUTCDay())%7);
 date.value=sunday.toISOString().slice(0,10);
 label.append(date);
 const fresh=make('button','Fetch latest schedule');
 fresh.type='submit';
 form.append(make('h2','NFL schedule'),label,load,fresh,out,review);panel.append(form);
 let revision=0;
 date.oninput=()=>{revision++;out.textContent='';review.replaceChildren()};
 form.onsubmit=async e=>{
   e.preventDefault();if(load.disabled)return;
   const selected=date.value,rev=++revision,valid=()=>current()&&rev===revision&&selected===date.value;
   review.replaceChildren();fresh.disabled=load.disabled=true;out.textContent='Looking up games on ESPN…';
   try{
     await authorize();if(!valid())return;
     const cache=e.submitter===fresh?null:await cachedPreview(rpc,'schedule:'+selected);
     if(!valid())return;
     const [response,seasons]=await Promise.all([
       cache?.data??request('/functions/v1/ob-nfl-schedule',{method:'POST',body:JSON.stringify({date:selected}),redirect:'error',signal:AbortSignal.timeout(24000)}),
       request('/rest/v1/seasons?select=id,year,name,status&limit=100')
     ]);
     if(!valid())return;
     let source=response;
     if(response?.browser_lookup===true&&response.date===selected){
       out.textContent='Checking ESPN directly…';
       const games=await retrieveScoreboard({date:selected.replaceAll('-',''),enabled:true,
         fetcher:(url,options)=>fetch(url,{...options,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'})});
       if(!valid())return;
       source={date:selected,games,requires_review:true};
     }
     const rows=checkedSchedule(source,selected);
     if(!rows.length){out.textContent='No games found for this date.';return}
     out.textContent=(cache?.stamp||'')+rows.length+' games found. Review kickoff times before importing.';
     const kickoff=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
     review.append(renderResult(rows.map(g=>({matchup:g.away+' at '+g.home,kickoff:kickoff.format(new Date(g.kickoff_at)),weekly_eligible:g.eligible?'Yes':'No'}))));
     const eligible=seasons.filter(s=>['active','draft'].includes(s.status)&&selected>=s.year+'-08-01'&&selected<(s.year+1)+'-03-01');
     if(!eligible.length){review.append(make('p','Preview only. Create a matching draft season in Seasons to import these games.'));return}
     const season=make('select'),save=make('button','Import reviewed schedule'),target=make('label','Destination season');
     save.type='button';save.disabled=true;
     season.add(new Option('Choose a season',''));
     for(const s of eligible)season.add(new Option(s.year+' · '+s.name,s.id));
     season.onchange=()=>save.disabled=!season.value;
     target.append(season);review.append(target,save);
     save.onclick=async()=>{
       const dest=eligible.find(s=>s.id===season.value);
       if(!valid()||!dest||save.disabled||!confirm('Import all '+rows.length+' games on '+selected+' into '+dest.name+'? Existing conflicts will be preserved.'))return;
       save.disabled=season.disabled=date.disabled=fresh.disabled=load.disabled=true;
       try{
         await authorize();if(!valid())return;
         const result=await importSchedule({rows,season:dest.id,enabled:true,rpc:async(name,args)=>({data:await rpc(name,args)})});
         if(valid()){
           out.textContent=result.inserted+' added · '+result.unchanged+' unchanged · '+result.conflicts+' conflicts. Open NFL games to review.';
           review.replaceChildren();
           if(result.conflicts)review.append(renderResult(result.games.filter(g=>g.status==='conflict')));
         }
       }catch{if(valid()){out.textContent='Import not confirmed. Check NFL games before retrying.';review.replaceChildren()}}
       finally{date.disabled=fresh.disabled=load.disabled=false}
     };
   }catch(err){if(valid())out.textContent=err.message.includes('429')?'Retrieval limit reached. Try again later.':'Could not retrieve games. '+err.message}
   finally{fresh.disabled=load.disabled=false}
 };
}
