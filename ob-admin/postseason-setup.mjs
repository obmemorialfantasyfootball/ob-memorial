export function setupArgs(kind,season,game,values={}){
 if(!season)throw Error('Choose a season');
 const base={p_season:season};
 const reason=()=>{const r=String(values.reason??'').trim();if(!r||r.length>1000)throw Error('Enter a reason');return r};
 const integer=(v,min,max)=>{if(String(v??'').trim()===''||!Number.isInteger(Number(v))||Number(v)<min||Number(v)>max)throw Error('Invalid integer');return Number(v)};
 switch(kind){
 case 'initialize':return base;
 case 'yardage':if(!['fractional','floor','truncate'].includes(values.rounding))throw Error('Choose rounding');return {...base,p_pass:integer(values.pass,1,100),p_rush:integer(values.rush,1,100),p_receive:integer(values.receive,1,100),p_rounding:values.rounding,p_reason:reason()};
 case 'game':if(!game||!['wild_card','divisional','conference','super_bowl'].includes(values.round))throw Error('Choose game and round');return {...base,p_game:game,p_round:values.round};
 case 'final':if(!game)throw Error('Choose game');const h=integer(values.home,0,999),a=integer(values.away,0,999);if(h===a)throw Error('Playoff score cannot be tied');return {...base,p_game:game,p_home:h,p_away:a,p_reason:reason()};
 case 'materialize':case 'publish':return base;
 default:throw Error('Unknown operation');
 }
}
export function renderSetup({panel,season,game,access,rpc,authorize,current,invalidate}){
 const root=document.createElement('section');root.className='actions';const title=document.createElement('h2');title.textContent='Postseason setup and game management';root.append(title);panel.append(root);
 const owner=access.role==='owner';let busy=false;
 function form(kind,label,rpcName,fields=[],ownerOnly=true){if(ownerOnly&&!owner)return;const f=document.createElement('form'),h=document.createElement('h3');h.textContent=label;f.append(h);
 if(kind==='yardage'){
  const note=document.createElement('p');
  note.textContent='Original OB rules · 20 passing yards, 10 rushing yards and 10 receiving yards per point. Fractions count. Kickers and defenses keep event scoring only.';
  f.append(note);
 }
 for(const [name,label,options] of fields){const l=document.createElement('label');l.textContent=label;const input=document.createElement(options?'select':'input');input.name=name;input.required=true;if(options){for(const v of ['',...options]){const o=document.createElement('option');o.value=v;o.textContent=v||'Choose…';input.append(o)}}else if(name==='reason'){input.maxLength=1000}else{input.type='number';input.step='1'}if(kind==='yardage'&&name!=='reason'){
  input.value={pass:'20',rush:'10',receive:'10',rounding:'fractional'}[name];
  if(options)input.disabled=true;else input.readOnly=true;
 }
 l.append(input);f.append(l)}const b=document.createElement('button');b.textContent=label;const msg=document.createElement('p');msg.setAttribute('role','status');f.append(b,msg);root.append(f);f.onsubmit=async e=>{e.preventDefault();if(busy||!current())return;const s=season.value,g=game.value;try{const args=setupArgs(kind,s,g,{...Object.fromEntries(new FormData(f)),...(kind==='yardage'?{rounding:'fractional'}:{})});if(!confirm(kind==='yardage'?'Approve fractional yardage for '+season.selectedOptions[0].text+'? One point per 20 passing, 10 rushing or 10 receiving yards.':label+'?'))return;busy=true;b.disabled=true;invalidate();await authorize();if(!current()||s!==season.value||g!==game.value)return;await rpc(rpcName,args);if(current())msg.textContent='Completed. Refresh the relevant preview.'}catch(err){if(current())msg.textContent='Not confirmed: '+err.message}finally{busy=false;b.disabled=false}}}
 form('initialize','Initialize postseason draft','admin_initialize_postseason_draft');
 form('yardage','Approve yardage policy','admin_approve_postseason_yardage_policy',[['pass','Passing yards per point'],['rush','Rushing yards per point'],['receive','Receiving yards per point'],['rounding','Rounding',['fractional','floor','truncate']],['reason','Approval reason']]);
 form('game','Approve selected playoff game','admin_approve_postseason_game',[['round','Playoff round',['wild_card','divisional','conference','super_bowl']]]);
 form('final','Record selected game final score','admin_record_postseason_final_score',[['home','Home score'],['away','Away score'],['reason','Review reason']],false);
 form('materialize','Create permanent drafted rosters','admin_materialize_postseason_rosters');form('publish','Publish permanent rosters','admin_publish_postseason_rosters');
}
