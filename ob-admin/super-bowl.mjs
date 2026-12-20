const el=(tag,value='')=>Object.assign(document.createElement(tag),{textContent:value});
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
export function renderSuperBowl({panel,season,authorize,rpc,current}){
 const box=el('section'),load=el('button','Review Super Bowl predictions'),out=el('div');
 load.type='button';box.className='card bowl';
 box.append(el('h3','Super Bowl predictions'),el('p','After both conference finals, approve the Super Bowl matchup and verify kickoff. Share each private link individually with its participant. No email is sent. Links close at kickoff.'),load,out);
 panel.append(box);
 let revision=0;
 season.addEventListener('change',()=>{revision++;out.replaceChildren();load.disabled=false});
 load.onclick=()=>refresh();
 async function refresh(person,game){
  const id=season.value;
  if(!id){out.textContent='Select a season first.';return}
  if(person?.state==='Link issued'&&!confirm('Invalidate the previous link for '+person.name+'?'))return;
  const n=++revision,valid=()=>current()&&revision===n&&season.value===id;
  load.disabled=true;out.textContent='Checking predictions…';
  try{
   await authorize();
   const args={p_season:id};let token;
   if(person){
    token=hex(crypto.getRandomValues(new Uint8Array(32)));
    const hash=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
    Object.assign(args,{p_game:game,p_person:person.id,p_hash:hash});
   }
   if(!valid())return;
   const data=await rpc('owner_sb_links',args);
   if(!valid())return;
   if(data.state==='waiting'){out.textContent='Waiting for published rosters and a Super Bowl matchup matching both conference winners.';return}
   const deadline=new Date(data.kickoff).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'});
   out.replaceChildren(el('h4',data.away+' vs. '+data.home+' · '+data.state),el('p','Kickoff '+deadline+' · '+data.people.filter(x=>x.state==='Submitted').length+' of 10 submitted'));
   if(token){
    const field=el('input'),copy=el('button','Copy private link');
    field.readOnly=true;field.value='https://obmemorialfantasyfootball.github.io/ob-memorial/postseason/super-bowl.html#season='+id+'&token='+token;
    field.setAttribute('aria-label','Private link for '+person.name);
    copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(field.value);copy.textContent='Copied'}catch{field.select();copy.textContent='Copy selected text manually'}};
    out.append(el('strong','Only for '+person.name+'. Copy before refreshing or generating another link.'),field,copy);
   }
   for(const p of data.people){
    const row=el('p',p.seed+'. '+p.name+' · '+p.state+' ');
    if(data.state==='open'&&p.state!=='Submitted'){
     const b=el('button',p.state==='Link issued'?'Replace link':'Create link');
     b.type='button';b.onclick=()=>refresh(p,data.game);row.append(b);
    }
    out.append(row);
   }
  }catch{if(valid())out.textContent='Could not confirm prediction status. Refresh before issuing another link.'}
  finally{if(valid())load.disabled=false}
 }
}
