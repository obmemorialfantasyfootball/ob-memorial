const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export function weekCell(row,key,now=Date.now()){
 const start=Date.parse(row.opens_at),end=Date.parse(row.deadline_at);
 if(key==='opens_at'||key==='deadline_at'){
  const time=key==='opens_at'?start:end;
  return Number.isFinite(time)?eastern.format(time):'—';
 }
 if(key==='status'&&row.status==='open'){
  if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)return 'Check dates';
  if(now<start)return 'Scheduled';
  if(now>=end)return 'Deadline passed';
  return 'Open';
 }
 return String(row[key]??'—');
}
