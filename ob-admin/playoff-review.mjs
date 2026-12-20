const fields=['passing','rushing','receiving'];
export function yardageEditor(out,{requirements:r,preview:p,audit:a}){
 if(!p.readyForReview||!a.reconciled||!p.credits.length||p.issues.some(x=>x.reason!=='Verify missing yardage'))return null;
 if(p.complete)return ()=>p;
 const names=new Map(r.roster.map(x=>[x.player_id,x.name+' · '+x.team]));
 const pending=[];
 const group=document.createElement('fieldset');
 const title=document.createElement('legend');
 title.textContent='Verify missing yards against the gamebook';
 const hint=document.createElement('p');
 hint.textContent='Enter 0 only when verified. Check inactive players before continuing. Include your source in the review reason.';
 group.append(title,hint);
 for(const [i,row] of p.yardage.entries())for(const key of fields){
  if(row[key]!==null)continue;
  const label=document.createElement('label'),input=document.createElement('input');
  label.textContent=names.get(row.player_id)+' · '+key;
  input.type='number';input.min='-999';input.max='999';input.step='1';input.required=true;
  label.append(input);group.append(label);pending.push({i,key,input});
 }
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
