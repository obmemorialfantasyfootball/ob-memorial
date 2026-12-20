const fields=['passing','rushing','receiving'];
export function yardageEditor(out,{requirements:r,preview:p,audit:a,reviews=new Map(),practice=false}){
 if(!p.readyForReview||!a.reconciled||!p.credits.length||p.issues.some(x=>x.reason!=='Verify missing yardage'))return null;
 const disputed=[...reviews.values()].some(x=>x.conflicts.length);
 if(p.complete&&!disputed)return ()=>p;
 const names=new Map(r.roster.map(x=>[x.player_id,x.name+' · '+x.team]));
 const pending=[],rows=[],drafted=new Set(r.required_players);
 const make=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
 const group=make('fieldset');group.className='yardage-check';
 group.append(make('legend','Verify missing yards and conflicts'),
  make('p',practice?'Choose the suggested value below.':'Drafted players appear first. Verify participation before entering zero. Include the source in your review reason.'));
 const progress=make('p');progress.setAttribute('role','status');
 const filter=make('button','Show unresolved only');filter.type='button';
 const bulk=make('button','Verify blanks as zero for players with stats');
 bulk.type='button';
 const undo=make('button','Undo zero fill');undo.type='button';undo.hidden=true;
 group.append(progress);
 if(!practice)group.append(filter,bulk,undo);
 let limited=false,filled=[];
 const valid=x=>x.value!==''&&x.validity.valid;
 const canFill=x=>!x.inactive&&!x.protectedValue&&!x.input.value&&!x.input.validity.badInput;
 function update(active=null){
  const unresolved=pending.filter(x=>!valid(x.input));
  progress.textContent=practice?(unresolved.length?'Missing rushing yards · Use the suggested 15 yards.':'Rushing yards entered. Check the value below.'):unresolved.length+' of '+pending.length+' values left · '+new Set(unresolved.map(x=>x.i)).size+' players';
  for(const row of rows)row.box.hidden=limited&&row.box!==active&&row.inputs.every(valid);
  bulk.disabled=!pending.some(canFill);
 }
 filter.onclick=()=>{limited=!limited;filter.textContent=limited?'Show all players':'Show unresolved only';update()};
 const ordered=p.yardage.map((row,i)=>({row,i})).sort((a,b)=>Number(drafted.has(b.row.player_id))-Number(drafted.has(a.row.player_id)));
 for(const {row,i} of ordered){
  const review=reviews.get(row.player_id),clash=k=>review?.conflicts.find(d=>d.key===k);
  const missing=fields.filter(key=>row[key]===null||clash(key));
  if(!missing.length)continue;
  const inactive=fields.every(k=>row[k]===null);
  const box=make('div'),inputs=[];
  box.className='yardage-row';
  box.append(make('strong',names.get(row.player_id)+(drafted.has(row.player_id)?' · Drafted':'')));
  if(inactive)box.append(make('small','No box score yardage. Verify participation and check all three values.'));
  const grid=make('div');grid.className='yardage-fields';box.append(grid);
  for(const key of fields){
   const label=make('label',key[0].toUpperCase()+key.slice(1));
   if(!missing.includes(key))label.append(make('span',String(row[key])));
   else{
    const input=make('input');
    input.type='number';input.min='-999';input.max='999';input.step='1';input.required=true;
    input.setAttribute('aria-label',names.get(row.player_id)+' '+key);
    input.oninput=()=>{filled=filled.filter(x=>x!==input);undo.hidden=!filled.length;
     // Avoid hiding the field while a multi-digit value is being typed.
     update(box);
    };
    input.onchange=()=>update();
    label.append(input);
    const suggestion=review?.suggestions[key],conflict=clash(key);
    const protectedValue=suggestion!==undefined||!!conflict;
    pending.push({i,key,input,inactive,protectedValue});inputs.push(input);
    if(protectedValue){
     input.placeholder=conflict?'Resolve conflict':'Missing';
     const options=conflict?[['Box score',conflict.a],['Player report',conflict.b]]:[[practice?'Practice gamebook':'ESPN player report',suggestion]];
     const choices=make('div');choices.className='yardage-choice';
     for(const [source,value] of options){
      const b=make('button','Use '+value+' · '+source);b.type='button';
      b.onclick=()=>{input.value=String(value);input.dispatchEvent(new Event('input'));update()};
      choices.append(b);
     }
     const cell=make('div');cell.append(label,choices);grid.append(cell);continue;
    }
   }
   grid.append(label);
  }
  group.append(box);rows.push({box,inputs});
 }
 bulk.onclick=()=>{
  const blanks=pending.filter(canFill);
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
