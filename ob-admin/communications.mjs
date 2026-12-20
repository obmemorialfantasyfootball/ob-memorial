const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n};
const when=v=>v?new Date(v).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}):'—';
export function draftStatus(r,info){
 const expiry=Date.parse(r.expires_at),now=Date.parse(info.as_of);
 const mail=({not_queued:'Not queued',pending:'Queued',sending:'Sending',accepted:'Provider accepted',failed:'Failed',uncertain:'Unconfirmed'})[r.status]||'Unknown';
 if(r.submitted)return {mail,next:'Receipt recorded',link:'Submitted'};
 const link=!Number.isFinite(expiry)?'Not issued':expiry<=now?'Expired':when(r.expires_at);
 const next=info.window==='Closed'?'Window closed':
 ['uncertain','failed'].includes(r.status)?'Check delivery':
 !['Open','Scheduled'].includes(info.window)?'Check window':
 ['pending','sending'].includes(r.status)?'Await delivery':
 !Number.isFinite(expiry)?'Issue invitation':
 expiry<=now?'Renew invitation':
 expiry<Date.parse(info.opens_at)?'Expires before opening':
 expiry<Date.parse(info.deadline_at)?'Expires before deadline':'Await rankings';
 return {mail,next,link};
}
function table(parent,heads,rows){
 const wrap=el('div'),t=el('table');wrap.className='weekly-table';wrap.append(t);parent.append(wrap);
 for(const [i,values] of [heads,...rows].entries()){
  const tr=t.insertRow();for(const v of values)tr.append(el(i?'td':'th',v));
 }
}
export function draftTable(info){
 const box=el('div'),rows=info.people,received=rows.filter(r=>r.submitted).length;
 box.className='draft-progress';
 box.append(el('h3',received+' of '+rows.length+' rankings submitted · '+(rows.length-received)+' outstanding'));
 if(!rows.length){box.append(el('p','No locked qualifiers for this season.'));return box}
 box.append(el('p',info.window+' · Opens '+when(info.opens_at)+' · Deadline '+when(info.deadline_at)+' (Eastern)'));
 const ordered=[...rows].sort((a,b)=>Number(a.submitted)-Number(b.submitted));
 table(box,['Participant','Link expires (ET)','Invitation email','Submitted (ET)','Confirmation email','Next step'],ordered.map(r=>{
  const {mail,link,next}=draftStatus(r,info);const receipt=r.submitted?({sending:'Sending',accepted:'Sender accepted',uncertain:'Unconfirmed',failed:'Failed',review:'Review interrupted send'})[r.receipt_status]||'No send recorded':'—';
  return [r.participant_name,link,mail,when(r.submitted_at),receipt,next];
 }));
 box.append(el('p','A recorded receipt confirms the rankings were saved. Provider acceptance does not confirm inbox delivery.'));
 return box;
}
export function communications({panel,weeks,seasons,current,rpc,authorize}){
 const box=el('section');box.className='communications-review';panel.append(box);
 function review(title,label,options,render){
  const select=el('select'),refresh=el('button','Refresh'),out=el('div'),l=el('label',label);
  select.add(new Option('Choose…',''));for(const [k,v] of options)select.add(new Option(v,k));
  refresh.type='button';l.append(select);out.setAttribute('role','status');
  box.append(el('h3',title),l,refresh,out);
  let seq=0;
  const load=async()=>{
   const n=++seq,id=select.value;out.replaceChildren();if(!id)return;
   out.textContent='Checking status…';
   try{
    await authorize();if(n!==seq||!current())return;
    const content=await render(id);
    if(n===seq&&current())out.replaceChildren(content);
   }catch{if(n===seq&&current())out.textContent='Status unavailable. Refresh to retry.'}
  };
  select.onchange=refresh.onclick=load;
 }
 review('Postseason invitations and receipts','Draft season',seasons.map(s=>[s.id,s.year+' · '+s.name]),
  async id=>draftTable(await rpc('admin_draft_communications',{p_season:id})));
 review('Weekly confirmation emails','Confirmation week',weeks.map(w=>[w.id,w.name+' · '+(w.slate_date||w.status)]),async p_week=>{
  const result=el('div'),summary=await rpc('admin_communications_summary',{p_week});
  const counts=summary.status_counts;
  result.append(el('p',['pending','sending','sent','delivered','failed','bounced'].map(k=>k+' '+(counts[k]||0)).join(' · ')),
   el('p',summary.interrupted+' interrupted · '+summary.terminal_failures+' permanent failures'));
  const pages=await Promise.all(['failed','bounced','sending'].filter(k=>counts[k]>0).map(p_status=>
   rpc('admin_list_confirmation_emails',{p_week,p_status,p_limit:200,p_offset:0})));
  const rows=pages.flatMap(p=>p.emails);
  if(rows.length)table(result,['Participant','Status','Attempts','Last attempt (ET)','Retry (ET)'],rows.map(r=>
   [r.participant_name,r.status,r.attempt_count,when(r.last_attempt_at),r.terminal_failure?'Stopped':when(r.next_attempt_at)]));
  if(pages.some(p=>p.total>p.emails.length))result.append(el('p','Showing the first 200 per status. Use Review confirmation emails for later records.'));
  result.append(el('p','Sent means the sender accepted the message. Only a delivery report confirms delivery.'));
  return result;
 });
}
