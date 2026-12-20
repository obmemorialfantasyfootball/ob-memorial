const fields=['passing','rushing','receiving'];
export function yardageEditor(out,{requirements:r,preview:p,audit:a}){
 if(!p.readyForReview||!a.reconciled||!p.credits.length||p.issues.some(x=>x.reason!=='Verify missing yardage'))return null;
 if(p.complete)return ()=>p;
 const names=new Map(r.roster.map(x=>[x.player_id,x.name+' · '+x.team]));
 const pending=[],rows=[],drafted=new Set(r.required_players);
 const make=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
 const group=make('fieldset');group.className='yardage-check';
 group.append(make('legend','Verify missing yards against the gamebook'),
  make('p','Drafted players appear first. Verify participation before entering zero. Include the source in your review reason.'));
 const progress=make('p');progress.setAttribute('role','status');
 const filter=make('button','Show unresolved only');filter.type='button';
 const bulk=make('button','Verify blanks as zero for players with stats');
 bulk.type='button';
 const undo=make('button','Undo zero fill');undo.type='button';undo.hidden=true;
 group.append(progress,filter,bulk,undo);
 let limited=false,filled=[];
 const valid=x=>x.value!==''&&x.validity.valid;
 function update(active=null){
  const unresolved=pending.filter(x=>!valid(x.input));
  progress.textContent=unresolved.length+' of '+pending.length+' values left · '+new Set(unresolved.map(x=>x.i)).size+' players';
  for(const row of rows)row.box.hidden=limited&&row.box!==active&&row.inputs.every(valid);
  bulk.disabled=!pending.some(x=>!x.inactive&&!x.input.value&&!x.input.validity.badInput);
 }
 filter.onclick=()=>{limited=!limited;filter.textContent=limited?'Show all players':'Show unresolved only';update()};
 const ordered=p.yardage.map((row,i)=>({row,i})).sort((a,b)=>Number(drafted.has(b.row.player_id))-Number(drafted.has(a.row.player_id)));
 for(const {row,i} of ordered){
  const missing=fields.filter(key=>row[key]===null);
  if(!missing.length)continue;
  const inactive=missing.length===3;
  const box=make('div'),inputs=[];
  box.className='yardage-row';
  box.append(make('strong',names.get(row.player_id)+(drafted.has(row.player_id)?' · Drafted':'')));
  if(inactive)box.append(make('small','No yardage reported. Check activity and enter all three values manually.'));
  const grid=make('div');grid.className='yardage-fields';box.append(grid);
  for(const key of fields){
   const label=make('label',key[0].toUpperCase()+key.slice(1));
   if(row[key]!==null)label.append(make('span',String(row[key])));
   else{
    const input=make('input');
    input.type='number';input.min='-999';input.max='999';input.step='1';input.required=true;
    input.setAttribute('aria-label',names.get(row.player_id)+' '+key);
    input.oninput=()=>{filled=filled.filter(x=>x!==input);undo.hidden=!filled.length;
     // Avoid hiding the field while a multi-digit value is being typed.
     update(box);
    };
    input.onchange=()=>update();
    label.append(input);pending.push({i,key,input,inactive});inputs.push(input);
   }
   grid.append(label);
  }
  group.append(box);rows.push({box,inputs});
 }
 bulk.onclick=()=>{
  const blanks=pending.filter(x=>!x.inactive&&x.input.value===''&&!x.input.validity.badInput);
  if(!blanks.length||!confirm('Have you checked the gamebook and verified all '+blanks.length+' remaining blanks for players with reported stats are zero? Players without any yardage data will stay unchanged.'))return;
  for(const {input} of blanks){input.value='0';filled.push(input)}
  undo.hidden=false;update();
 };
 undo.onclick=()=>{for(const input of filled)input.value='';filled=[];undo.hidden=true;update()};
 update();
 if(!pending.length)return null;
 out.append(group);
 return ()=>{
  const yardage=structuredClone(p.yardage);
  for(const {i,key,input} of pending){
   if(!input.reportValidity()||!Number.isInteger(input.valueAsNumber))throw Error('Verify every missing yardage value before importing.');
   yardage[i][key]=input.valueAsNumber;
  }
  return {...p,complete:true,issues:[],yardage};
 };
}
export function namedPoints(points,roster,teams,render){
 const name=new Map(roster.map(x=>[x.player_id,x.name+' · '+x.team]));
 const club=new Map(teams.map(x=>[x.id,x.abbreviation]));
 const rows=points.players.map(x=>({player:name.get(x.player_id),yardage:x.yardage_points??'Missing',events:x.event_points,total:x.total??'Missing'}));
 for(const d of points.defenses)rows.push({player:club.has(d.team_id)?club.get(d.team_id)+' defense':null,yardage:'—',events:d.event_points,total:d.event_points});
 if(!rows.length||rows.some(x=>!x.player))throw Error('Refresh the game roster before reviewing points.');
 return render(rows);
}
