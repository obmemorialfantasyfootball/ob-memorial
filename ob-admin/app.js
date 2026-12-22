import {weeklyPlayerReview} from './weekly-player-review.mjs';
import {legacyReview} from './legacy-review.mjs';
import {communications} from './communications.mjs';
import {refreshPanel} from './preview-cache.mjs';
import {matchupPanel} from './matchup.mjs';
import {sheetBuilder} from './sheet-builder.mjs';
import {weekAvailabilityPanel} from './week-availability.mjs';
import {weekCell,bindWeekForm,validateTimes} from './week-window.mjs';
import {visibility} from './board-visibility.mjs';
import {weeklyReview} from "./weekly-review.mjs";
import {autoScoring} from "./auto-scoring.mjs";
import {teamPanel} from './team-lookup.mjs';
import {schedulePanel} from './schedule-review.mjs';
import {sendRecovery,exchange} from './recovery.mjs';
import {renderPostseason} from './postseason.mjs';
import {savePreview} from './portal-save.mjs';
import {portalPreview} from './portal-preview.mjs';
import {normalizePlayers,normalizeRoster} from './players.mjs';
import {importPlayers} from './player-import.mjs';
import {importReviewedRoster} from './mapping.mjs';
import {parseScoreboard} from './espn.mjs';
import {importSchedule} from './import.mjs';
import {config} from './config.js';
const $=id=>document.getElementById(id);let token=null,expiry=0,generation=0;
const sections={Seasons:['seasons','id,year,name,status'], Contests:['contests','id,season_id,kind,name'], 'Weekly contests':['weeks','id,contest_id,week_number,name,status,opens_at,deadline_at,slate_date'], 'Selection groups':['selection_groups','id,week_id,group_number,label,required_picks'], Participants:['participants','name,email,created_at'], 'Scoring results':['entry_results','entry_id,total_points,finishing_position'], 'NFL games':['nfl_games','id,season_id,home_team_id,away_team_id,kickoff_at,status,home_score,away_score'], Communications:['email_log','entry_id,status,attempt_count'], 'Audit history':['audit_log','action,entity_type,created_at'], Administrators:['admin_users','user_id,role,active']};
function status(s){$('status').textContent=s}function reset(){generation++;token=null;expiry=0;$('portal').hidden=true;$('login').hidden=false;$('content').replaceChildren();$('signin').reset();$('newPassword').hidden=true;$('newPassword').reset()}
async function request(path,options={}){const response=await fetch(config.url+path,{...options,headers:{apikey:config.key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...options.headers},cache:'no-store'});if(!response.ok){
 if(path==='/functions/v1/ob-nfl-schedule'&&response.status===502){
  const failure=await response.json().catch(()=>null);
  if(failure?.browser_lookup===true)return failure;
 }
 if(path.endsWith('/admin_publish_postseason_championship'))throw Error('Publish current standings and all 13 games first. Check for a tie, then refresh the final preview.');
 throw Error('Request failed ('+response.status+')')
}return response.status===204?null:response.json()}
async function authorize(){if(!token||Date.now()>=expiry)throw Error('Session expired');const a=await request('/rest/v1/rpc/get_admin_access',{method:'POST',body:'{}'});if(a?.authorized!==true)throw Error('Access denied');return a}
async function show(name,preferred){const g=++generation;$('content').replaceChildren();$('heading').textContent=name;for(const b of $('nav').children)b.setAttribute('aria-current',b.textContent===name?'page':'false');try{const access=await authorize();if(g!==generation)return;if(name==='Week 15 player scores'){
 try{const data=await rpc('admin_weekly_score_preview',{p_year:2026,p_week:15});
 if(g===generation){weeklyPlayerReview($('content'),data);status('')}}
 catch{if(g===generation)status('Unable to load the private score preview. Try again.')}
 return}
 if(name==='Dashboard'){const counts=await Promise.all(['seasons','weeks','entries','email_log'].map(async t=>{const r=await fetch(config.url+'/rest/v1/'+t+'?select=id',{method:'HEAD',headers:{apikey:config.key,Authorization:'Bearer '+token,Prefer:'count=exact'},cache:'no-store'});if(!r.ok)throw Error('Count unavailable');return [t,r.headers.get('content-range')?.split('/')[1]??'Unavailable']}));if(g!==generation)return;const grid=document.createElement('div');grid.className='metrics';for(const [t,n] of counts){const p=document.createElement('article');const label=document.createElement('span');label.textContent=({seasons:'Seasons',weeks:'Competition weeks',entries:'Participant entries',email_log:'Email records'})[t];const value=document.createElement('strong');value.textContent=n;p.append(label,value);grid.append(p)}$('content').append(grid);const note=document.createElement('p');note.textContent='Choose a section to manage competition setup, entries, scoring or results.';$('content').append(note);refreshPanel({panel:$('content'),current:()=>g===generation,rpc});schedulePanel({panel:$('content'),current:()=>g===generation,authorize,request,rpc,renderResult});matchupPanel({panel:$('content'),current:()=>g===generation,authorize,rpc});teamPanel({panel:$('content'),current:()=>g===generation,authorize,request,rpc})}else if(name==='Postseason'){const [seasons,games,teams]=await Promise.all([request('/rest/v1/seasons?select=id,year,name,status&limit=100'),request('/rest/v1/nfl_games?select=id,season_id,home_team_id,away_team_id,kickoff_at,external_source,external_game_id&order=kickoff_at.desc&limit=1000'),request('/rest/v1/nfl_teams?select=id,abbreviation&limit=100')]);if(g!==generation)return;await renderPostseason({panel:$('content'),seasons,games,teams,access,rpc,authorize,current:()=>g===generation,renderResult,request});}else{const [t,cols]=sections[name];const rows=await request('/rest/v1/'+t+'?select='+cols+'&limit=100');if(g!==generation)return;const table=document.createElement('table');const head=table.insertRow();for(const c of cols.split(',')){const th=document.createElement('th');th.textContent=c;head.append(th)}for(const row of rows){const tr=table.insertRow();for(const c of cols.split(','))tr.insertCell().textContent=name==='Weekly contests'?weekCell(row,c):String(row[c]??'—')} $('content').append(table);await renderActions(name,rows,access,g,preferred);const p=document.createElement('p');p.textContent='Development preview · up to 100 records';$('content').append(p)}status('')}catch(e){if(g===generation){reset();status('Access or data request failed. Sign in again.')}}}
$('signin').addEventListener('submit',async e=>{e.preventDefault();if(!config.key.startsWith('sb_publishable_')){status('Development configuration incomplete: publishable key required.');return}const form=new FormData(e.target);const button=e.target.querySelector('button');button.disabled=true;try{const a=await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:form.get('email'),password:form.get('password')})});token=a.access_token;expiry=Date.now()+a.expires_in*1000;await authorize();e.target.reset();$('login').hidden=true;$('portal').hidden=false;await show('Dashboard')}catch{reset();status('Sign-in failed or administrator access denied.')}finally{button.disabled=false}});
$('logout').onclick=async()=>{try{if(token)await request('/auth/v1/logout?scope=local',{method:'POST'})}catch{}finally{reset();status('Signed out locally.')}};
for(const name of ['Dashboard','Week 15 player scores','Postseason',...Object.keys(sections)]){const b=document.createElement('button');b.textContent=name;b.onclick=()=>show(name);$('nav').append(b)}
setInterval(()=>{if(token&&Date.now()>=expiry){reset();status('Session expired. Sign in again.')}},1000);

async function rpc(name,args){return request('/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(args)})}
async function renderActions(section,rows,access,g,preferred){
 const panel=document.createElement('section');panel.className='actions';const heading=document.createElement('h2');heading.textContent='Competition tools';panel.append(heading);
 function action(label,fields,run,mutates=false){const form=document.createElement('form');const h=document.createElement('h3');h.textContent=label;form.append(h);for(const f of fields){const l=document.createElement('label');l.textContent=f.label;let input;if(f.options){input=document.createElement('select');const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Choose '+f.label.toLowerCase();placeholder.disabled=true;placeholder.selected=true;input.append(placeholder);for(const [value,text] of f.options){const o=document.createElement('option');o.value=value;o.textContent=text;input.append(o)}}else{input=document.createElement('input');input.type=f.type||'text';if(f.max)input.maxLength=f.max;if(f.type==='number')input.step='1';if(f.name==='p_limit'){input.min='1';input.max='200';input.value='50'}if(f.name==='p_offset'){input.min='0';input.value='0'}}input.name=f.name;input.required=true;l.append(input);form.append(l)}const b=document.createElement('button');b.textContent=label;form.append(b);const out=document.createElement('div');out.className='operation-result';out.setAttribute('role','status');form.append(out);form.onsubmit=async e=>{e.preventDefault();if(g!==generation)return;const data=Object.fromEntries(new FormData(form));if(mutates&&!window.confirm(label+'? This changes competition records.'))return;b.disabled=true;try{await authorize();if(g!==generation)return;const result=await run(data);if(g!==generation)return;out.replaceChildren(renderResult(result??{success:true}));if(mutates)status('Operation completed. Refresh this section to see updated records.')}catch(err){if(g===generation)out.textContent=err.message}finally{b.disabled=false}};panel.append(form);if(section==='NFL games')configureScoringForm(form,label,rows,g);return form}
 const choose=(name,label,options)=>({name,label,options});const reason={name:'p_reason',label:'Documented reason',max:1000};
 if(section==='Seasons'&&rows.length&&access.role==='owner')visibility(panel,rows,rpc,authorize,()=>g===generation);
 if(section==='Seasons'&&rows.length&&access.role==='owner')legacyReview(panel,rows,rpc,authorize,()=>g===generation);
 if(section==='Seasons'){action('Create draft season',[{name:'p_year',label:'Year',type:'number'},{name:'p_name',label:'Season name',max:150}],d=>rpc('admin_create_season',{...d,p_year:Number(d.p_year)}),true);if(rows.length){const f=choose('p_season','Season',rows.map(r=>[r.id,r.year+' — '+r.name]));action('Season summary',[f],d=>rpc('admin_season_summary',d));action('Preview season standings',[f],d=>rpc('admin_preview_season_standings',d));}}
 if(section==='Weekly contests'){
  const tip=document.createElement('p');
  tip.textContent='Times are Eastern. Approving a draft locks the sheet and lets entries begin at the opening time, or immediately if it has passed. Entries stop at the deadline. Refresh after a minute to see the closed status.';
  panel.append(tip);
 }
 if(section==='Weekly contests')weeklyReview({panel,rows,rpc,request,authorize,owner:access.role==='owner',preferred,current:()=>g===generation,refresh:id=>show(section,id)});
 if(section==='Weekly contests'&&rows.length){const f=choose('p_week','Week',rows.map(r=>[r.id,r.name+' — '+r.status]));for(const [label,name] of [['Week summary','admin_week_summary'],['Validate selection sheet','admin_validate_sheet'],['Review results','admin_review_week_results'],['Preview rankings','admin_preview_week_rankings'],['Scoring readiness','admin_scoring_readiness']])action(label,[f],d=>rpc(name,d));if(access.role==='owner'){action('Reopen unpublished scoring',[f,reason],d=>rpc('admin_reopen_scoring',d),true)}}
 const field=(name,label,type='text',max)=>({name,label,type,max});
 const seasonOptions=rows.map(r=>[r.id,r.year+' — '+r.name]);
 if(section==='Seasons'&&rows.length){const f=choose('p_season','Season',seasonOptions);action('Rename draft season',[choose('p_id','Season',seasonOptions),field('p_name','New name','text',150)],d=>rpc('admin_edit_season',d),true);action('Create contest',[choose('p_season_id','Season',seasonOptions),choose('p_kind','Contest type',[['regular','Regular season'],['playoff','Playoff (draft only)']]),field('p_name','Contest name','text',150)],d=>rpc('admin_create_contest',d),true);if(access.role==='owner'){action('Activate season',[f],d=>rpc('admin_activate_season',d),true);action('Archive season',[f],d=>rpc('admin_archive_season',d),true)}}
 if(section==='Contests'&&rows.length&&access.role==='owner'){action('Create official rules',[choose('p_contest','Regular contest',rows.filter(r=>r.kind==='regular').map(r=>[r.id,r.name]))],d=>rpc('admin_create_official_rules',d),true);const rules=await request('/rest/v1/scoring_rule_sets?select=id,name,status,version&limit=100');if(g!==generation)return;if(rules.some(r=>r.status==='draft'))action('Approve official rules',[choose('p_rules','Draft rules',rules.filter(r=>r.status==='draft').map(r=>[r.id,r.name+' v'+r.version]))],d=>rpc('admin_approve_official_rules',d),true)}
 if(section==='Weekly contests'){const contests=await request('/rest/v1/contests?select=id,name,kind&kind=eq.regular&limit=100');if(g!==generation)return;const times=[field('p_slate','Sunday slate date','date'),field('p_opens','Opening time (Eastern)','datetime-local'),field('p_deadline','Deadline (Eastern)','datetime-local')];if(contests.length)bindWeekForm(action('Create draft week',[choose('p_contest','Contest',contests.map(r=>[r.id,r.name])),field('p_number','Week number','number'),field('p_name','Week name','text',150),...times],d=>rpc('admin_create_week',validateTimes({...d,p_number:Number(d.p_number)})),true));const draft=rows.filter(r=>r.status==='draft');if(draft.length){const opts=draft.map(r=>[r.id,r.name]);bindWeekForm(action('Edit draft week',[choose('p_id','Draft week',opts),field('p_name','Week name','text',150),...times],d=>rpc('admin_edit_week',validateTimes(d)),true),draft);action('Approve week for scheduled opening',[choose('p_week','Draft week',opts)],d=>rpc('admin_open_week',d),true);const rules=await request('/rest/v1/scoring_rule_sets?select=id,name,contest_id,status&status=eq.approved&limit=100');if(g!==generation)return;if(rules.length)action('Assign approved rules',[choose('p_week','Draft week',opts),choose('p_rules','Approved rules',rules.map(r=>[r.id,r.name+' — '+r.contest_id]))],d=>rpc('admin_assign_rules',d),true)}const open=rows.filter(r=>r.status==='open'&&Date.parse(r.deadline_at)>Date.now());if(open.length)action('Close week early',[choose('p_week','Open week',open.map(r=>[r.id,r.name]))],d=>rpc('admin_close_week',d),true);const closed=rows.filter(r=>r.status==='closed');if(closed.length)action('Finalize verified scores',[choose('p_week','Closed week',closed.map(r=>[r.id,r.name]))],d=>rpc('admin_finalize_week_scores',d),true)}

 if(section==='Selection groups'){
 const [weeks,options,bonuses,games,players,teams]=await Promise.all([
 request('/rest/v1/weeks?select=id,name,status,slate_date,contests(season_id)&status=eq.draft&limit=100'),
 request('/rest/v1/selection_options?select=id,week_id,group_id,player_id,team_id,game_id&limit=1000'),
 request('/rest/v1/bonus_questions?select=id,week_id,prompt&limit=100'),
 request('/rest/v1/nfl_games?select=id,season_id,kickoff_at,home_team_id,away_team_id&limit=1000'),
 request('/rest/v1/nfl_players?select=id,name,position&limit=1000'),
 request('/rest/v1/nfl_teams?select=id,name,conference&limit=100')]);
 if(g!==generation)return;
 weekAvailabilityPanel({panel,weeks,rpc,authorize,current:()=>g===generation});
 sheetBuilder({panel,weeks,rpc,authorize,current:()=>g===generation});
 const draftIds=new Set(weeks.map(w=>w.id)), draftGroups=rows.filter(r=>draftIds.has(r.week_id));
 const week=choose('p_week','Draft week',weeks.map(w=>[w.id,w.name+' · '+w.slate_date]));
 const group=choose('p_group','Group',draftGroups.map(r=>[r.id,weeks.find(w=>w.id===r.week_id)?.name+' · Group '+r.group_number+' · '+r.label]));
 const game=choose('p_game','NFL game',games.map(r=>[r.id,(teams.find(t=>t.id===r.away_team_id)?.name||'Away')+' at '+(teams.find(t=>t.id===r.home_team_id)?.name||'Home')+' — '+r.kickoff_at]));
 const required=choose('p_required','Required',[['true','Yes'],['false','No']]);
 const groupNumber=field('p_number','Group number','number'),label=field('p_label','Group label','text',150),count=field('p_required','Required picks','number');
 const blankWeeks=weeks.filter(w=>!draftGroups.some(group=>group.week_id===w.id));
 if(blankWeeks.length){
  const template=choose('p_week','Empty draft week',blankWeeks.map(w=>[w.id,w.name+' · '+w.slate_date]));
  action('Create all 14 OB groups',[template],async d=>{
   const result=await rpc('admin_build_weekly_groups',d);
   if(result?.groups_created!==14)throw Error('Reload the week to check which groups were created.');
   if(g===generation)await show('Selection groups');
   return result;
  },true);
  const note=document.createElement('p');
  note.textContent='2 QB · 4 RB · 4 WR · 1 TE · 1 K · NFC and AFC defenses. One pick per group. The week stays in draft.';
  panel.lastElementChild.querySelector('h3').after(note);
 }
 if(weeks.length){action('Create selection group',[week,groupNumber,label,count],d=>rpc('admin_create_group',{...d,p_number:Number(d.p_number),p_required:Number(d.p_required)}),true);
 if(draftGroups.length){action('Edit selection group',[week,group,label,count],d=>rpc('admin_edit_group',{...d,p_required:Number(d.p_required)}),true);action('Remove empty group',[week,group],d=>rpc('admin_remove_group',d),true);
 if(games.length)action('Add player option',[group,choose('p_player','Player',players.map(r=>[r.id,r.name+' — '+r.position])),game],d=>rpc('admin_add_option',{...d,p_team:null}),true);
 if(games.length&&teams.length)action('Add defense option',[group,choose('p_team','Defense',teams.map(r=>[r.id,r.name+' — '+r.conference])),game],d=>rpc('admin_add_option',{...d,p_player:null}),true);}
 const opts=options.filter(r=>draftIds.has(r.week_id));if(opts.length)action('Remove selection option',[week,choose('p_option','Option',opts.map(r=>[r.id,(players.find(p=>p.id===r.player_id)?.name||teams.find(t=>t.id===r.team_id)?.name||r.id)+' — '+r.group_id]))],d=>rpc('admin_remove_option',d),true);
 const prompt=field('p_prompt','Bonus question','text',500);if(games.length)action('Create bonus question',[week,game,prompt,required],d=>rpc('admin_create_bonus',{...d,p_required:d.p_required==='true'}),true);
 const bs=bonuses.filter(r=>draftIds.has(r.week_id));if(bs.length){const bonus=choose('p_bonus','Bonus question',bs.map(r=>[r.id,r.prompt+' — '+r.week_id]));if(games.length)action('Edit bonus question',[week,bonus,game,prompt,required],d=>rpc('admin_edit_bonus',{...d,p_required:d.p_required==='true'}),true);action('Remove bonus question',[week,bonus],d=>rpc('admin_remove_bonus',d),true);}
 }
 for(const form of panel.querySelectorAll('form'))configureSheetForm(form,{weeks,draftGroups,options,bonuses,games,teams},g);
 }
 if(section==='Participants'){
 const weeks=await request('/rest/v1/weeks?select=id,name,status&order=week_number.desc&limit=100');if(g!==generation)return;
 if(weeks.length){const week=choose('p_week','Competition week',weeks.map(w=>[w.id,w.name+' — '+w.status]));const page=[field('p_limit','Page size (1–200)','number'),field('p_offset','Offset (0 for first page)','number')];const paginate=d=>({...d,p_limit:Number(d.p_limit),p_offset:Number(d.p_offset)});
 action('List entries',[week,...page],d=>rpc('admin_list_entries',paginate(d)));
 action('Search entries',[week,field('p_query','Name, email or confirmation ID','text',254),...page],d=>rpc('admin_search_entries',paginate(d)));
 const entry=field('p_entry','Entry ID (from list or search)');action('Review entry',[entry],d=>rpc('admin_get_entry',d));action('Correction history',[entry],d=>rpc('admin_entry_history',d));
 const correction=document.createElement('form');const title=document.createElement('h3');title.textContent='Correct participant entry';correction.append(title);const entryInput=document.createElement('input');entryInput.placeholder='Entry UUID from search';entryInput.required=true;const load=document.createElement('button');load.type='button';load.textContent='Load entry';const editor=document.createElement('div');const message=document.createElement('p');message.setAttribute('role','status');correction.append(entryInput,load,editor,message);panel.append(correction);
 load.onclick=async()=>{editor.replaceChildren();message.textContent='Loading…';load.disabled=true;try{await authorize();const id=entryInput.value.trim();if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))throw Error('Enter a valid entry UUID.');const detail=await rpc('admin_get_entry',{p_entry:id});const weekId=detail.week_id;const [groups,options,questions]=await Promise.all([request('/rest/v1/selection_groups?select=id,group_number,label&week_id=eq.'+encodeURIComponent(weekId)+'&order=group_number'),request('/rest/v1/selection_options?select=id,group_id,player_id,team_id,eligible,nfl_players(name),nfl_teams(name)&week_id=eq.'+encodeURIComponent(weekId)+'&eligible=eq.true&limit=1000'),request('/rest/v1/bonus_questions?select=id,prompt&week_id=eq.'+encodeURIComponent(weekId))]);if(g!==generation)return;if(groups.length!==14)throw Error('Expected 14 groups.');const picks=new Set(detail.picks.map(p=>p.option_id));const selects=[];for(const group of groups){const l=document.createElement('label');l.textContent=group.group_number+' — '+group.label;const sel=document.createElement('select');sel.required=true;for(const o of options.filter(o=>o.group_id===group.id)){const opt=document.createElement('option');opt.value=o.id;opt.textContent=o.nfl_players?.name||o.nfl_teams?.name||o.id;opt.selected=picks.has(o.id);sel.append(opt)}if(!Array.from(sel.options).some(o=>picks.has(o.value)))throw Error('Existing selection unavailable; review sheet.');l.append(sel);editor.append(l);selects.push(sel)}const answers=[];for(const q of questions){const l=document.createElement('label');l.textContent=q.prompt;const input=document.createElement('input');input.type='number';input.min='0';input.max='999';input.step='1';input.required=true;input.value=detail.bonus_answers?.[q.id]??'';l.append(input);editor.append(l);answers.push([q.id,input])}const why=document.createElement('input');why.required=true;why.maxLength=1000;why.placeholder='Documented correction reason';const save=document.createElement('button');save.textContent='Save correction';editor.append(why,save);message.textContent='Review selections for '+detail.participant_name;correction.onsubmit=async e=>{e.preventDefault();if(g!==generation||entryInput.value.trim()!==id)return;if(!confirm('Save this participant correction?'))return;save.disabled=true;try{await authorize();if(g!==generation)return;await rpc('admin_correct_entry',{p_entry:id,p_options:selects.map(s=>s.value),p_bonus:Object.fromEntries(answers.map(([k,v])=>[k,Number(v.value)])),p_reason:why.value});if(g===generation){message.textContent='Correction saved.';editor.replaceChildren()}}catch(err){message.textContent=err.message}finally{save.disabled=false}}}catch(err){editor.replaceChildren();message.textContent=err.message}finally{load.disabled=false}};

 }}
 if(section==='Communications'){
 const [weeks,seasons]=await Promise.all([request('/rest/v1/weeks?select=id,name,week_number,status,contest_id,slate_date&order=slate_date.desc&limit=100'),request('/rest/v1/seasons?select=id,name,year&order=year.desc&limit=100')]);
 if(g!==generation)return;
 communications({panel,weeks,seasons,current:()=>g===generation,rpc,authorize});
 const page=[field('p_limit','Page size (1–200)','number'),field('p_offset','Offset','number')];const paginate=d=>({...d,p_limit:Number(d.p_limit),p_offset:Number(d.p_offset)});
 if(weeks.length){const week=choose('p_week','Competition week',weeks.map(w=>[w.id,w.name+' — '+w.status+' — '+(w.slate_date||'')]));
 action('Weekly communications summary',[week],d=>rpc('admin_communications_summary',d));
 action('Review confirmation emails',[week,choose('p_status','Delivery status',[['all','All statuses'],...['pending','sending','sent','delivered','failed','bounced'].map(x=>[x,x])]),...page],d=>rpc('admin_list_confirmation_emails',{...paginate(d),p_status:d.p_status==='all'?null:d.p_status}));}
 action('Review unresolved notifications',[choose('p_overdue','Notification age',[['false','All unresolved'],['true','Older than 24 hours']]),...page],d=>rpc('admin_list_pending_notifications',{...paginate(d),p_overdue:d.p_overdue==='true'}));
 action('Review interrupted emails',[],()=>rpc('admin_list_interrupted_emails',{}));
 if(access.role==='owner'){
 const interrupted=await rpc('admin_list_interrupted_emails',{});if(g!==generation)return;
 if(interrupted.length){const lookup=new Map(interrupted.map(r=>[r.email_log_id,r]));
 action('Reconcile interrupted email',[choose('p_id','Interrupted email',interrupted.map(r=>[r.email_log_id,r.email_log_id+' — attempt '+r.attempt_count])),choose('p_outcome','Verified outcome',[['accepted','Provider confirmed acceptance'],['retryable','Confirmed not accepted — retry'],['permanent','Permanent failure']]),field('p_provider_id','Provider ID (enter NONE unless accepted)','text',200),reason],d=>{const r=lookup.get(d.p_id);const id=d.p_provider_id.trim();if(d.p_outcome==='accepted'&&(!id||id==='NONE'))throw Error('Verified provider identifier required.');if(d.p_outcome!=='accepted'&&id!=='NONE')throw Error('Enter NONE for non-accepted outcomes.');return rpc('admin_reconcile_confirmation_email',{p_id:d.p_id,p_attempt:r.attempt_count,p_outcome:d.p_outcome,p_reason:d.p_reason,p_provider_id:d.p_outcome==='accepted'?id:null})},true);}
 }
 }
 if(section==='Administrators'&&access.role==='owner'){
 action('List administrator accounts',[],()=>rpc('admin_list_administrators',{}));
 action('Set administrator access',[field('p_user','Verified authentication user UUID'),choose('p_role','Role',[['admin','Administrator'],['owner','Owner']]),choose('p_active','Access',[['true','Active'],['false','Inactive']])],d=>rpc('admin_set_administrator',{...d,p_active:d.p_active==='true'}),true);
 }
 if(section==='NFL games'){
 await renderRosterTools(panel,rows,g);if(g!==generation)return;
 await autoScoring({panel,games:rows,request,rpc,authorize,current:()=>g===generation});if(g!==generation)return;
 await renderGamePreview(panel,rows,g);if(g!==generation)return;
 const seasons=await request('/rest/v1/seasons?select=id,year,name,status&limit=100');if(g!==generation)return;
 const editable=seasons.filter(s=>['draft','active'].includes(s.status));
 if(editable.length){const form=document.createElement('form');const h=document.createElement('h3');h.textContent='Preview and import ESPN schedule JSON';const season=document.createElement('select');for(const s of editable){const o=document.createElement('option');o.value=s.id;o.textContent=s.year+' — '+s.name;season.append(o)}const input=document.createElement('textarea');input.placeholder='Paste ESPN scoreboard JSON (maximum 1 MiB)';input.required=true;const preview=document.createElement('button');preview.textContent='Preview schedule';const apply=document.createElement('button');apply.type='button';apply.textContent='Import reviewed schedule';apply.disabled=true;const out=document.createElement('div');out.setAttribute('role','status');let snapshot=null;function invalidate(){snapshot=null;apply.disabled=true;out.replaceChildren()}input.oninput=invalidate;season.onchange=invalidate;form.append(h,season,input,preview,apply,out);panel.append(form);
 form.onsubmit=e=>{e.preventDefault();invalidate();try{if(new TextEncoder().encode(input.value).length>1048576)throw Error('JSON too large');const records=parseScoreboard(JSON.parse(input.value));if(!records.length)throw Error('No games');snapshot={rows:records,season:season.value};out.append(renderResult(records));apply.disabled=false}catch(err){out.textContent=err.message}};
 apply.onclick=async()=>{const snap=snapshot;if(!snap||g!==generation||!confirm('Import '+snap.rows.length+' reviewed games? Existing conflicts will be preserved.'))return;apply.disabled=true;preview.disabled=true;input.disabled=true;season.disabled=true;try{await authorize();if(g!==generation)return;const result=await importSchedule({...snap,enabled:true,rpc:async(name,args)=>({data:await rpc(name,args),error:null})});if(g===generation)out.replaceChildren(renderResult(result));}catch(err){if(g===generation)out.textContent='Import not confirmed. Review database before retry. '+err.message}finally{snapshot=null;preview.disabled=false;input.disabled=false;season.disabled=false}};}
 if(rows.length){const game=choose('p_game','Game',rows.map(r=>[r.id,r.kickoff_at+' — '+r.id]));action('Review schedule dependencies',[game],d=>rpc('admin_review_schedule_game',d));if(access.role==='owner')action('Correct unreferenced kickoff',[game,field('p_new','New kickoff (ISO timestamp with timezone)'),reason],d=>{if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/.test(d.p_new)||!Number.isFinite(Date.parse(d.p_new)))throw Error('Explicit timezone required');return rpc('admin_correct_game_kickoff',{...d,p_expected:rows.find(r=>r.id===d.p_game).kickoff_at})},true);}
 const [weeks,teams,players,events]=await Promise.all([
 request('/rest/v1/weeks?select=id,name,status&status=eq.closed&limit=100'),
 request('/rest/v1/nfl_teams?select=id,name&limit=100'),
 request('/rest/v1/nfl_players?select=id,name,position&limit=1000'),
 request('/rest/v1/scoring_plays?select=id,game_id,event_type,distance_yards&limit=1000')]);
 if(g!==generation)return;
 const week=choose('p_week','Closed competition',weeks.map(w=>[w.id,w.name]));
 const game=choose('p_game','Game',rows.map(r=>[r.id,r.kickoff_at+' — '+r.id]));
 const team=choose('p_team','Scoring team',teams.map(t=>[t.id,t.name]));
 const player=choose('p_player','Scoring player',[['none','Team event — no player'],...players.map(p=>[p.id,p.name+' — '+p.position])]);
 const event=choose('p_event','Scoring event',['rushing_td','receiving_td','return_td','passing_td','defense_return_td','field_goal','extra_point','two_point_conversion','safety','shutout'].map(x=>[x,x.replaceAll('_',' ')]));
 const yards=field('p_yards','Distance in yards (enter 0 for fixed-point events)','number');
 const normalize=d=>{const fixed=['extra_point','two_point_conversion','safety','shutout'].includes(d.p_event);const y=Number(d.p_yards);const defense=['defense_return_td','safety','shutout'].includes(d.p_event);if(defense!==(d.p_player==='none'))throw Error('Choose the appropriate player or team event.');if(!Number.isInteger(y)||y<0)throw Error('Distance must be a nonnegative integer.');return {...d,p_yards:fixed?null:y,p_player:d.p_player==='none'?null:d.p_player}};
 if(weeks.length&&rows.length){
 action('Record final game score',[week,game,field('p_home','Home score','number'),field('p_away','Away score','number'),reason],d=>{const p_home=Number(d.p_home),p_away=Number(d.p_away);if(![p_home,p_away].every(x=>Number.isInteger(x)&&x>=0))throw Error('Scores must be nonnegative integers.');return rpc('admin_record_final_game_score',{...d,p_home,p_away})},true);
 action('Verify game scoring',[week,game,reason],d=>rpc('admin_verify_game_scoring',d),true);
 if(teams.length)action('Record scoring event',[week,game,field('p_source','Source','text',100),field('p_external_id','Unique source event ID','text',200),event,yards,player,team],d=>rpc('admin_record_scoring_event',normalize(d)),true);
 if(events.length){const options=events.map(e=>[e.id,e.event_type+' — '+e.distance_yards+' yd — '+e.game_id+' — '+e.id]);action('Remove scoring event',[week,choose('p_event','Existing event',options),reason],d=>rpc('admin_remove_scoring_event',d),true);if(teams.length)action('Replace scoring event',[week,choose('p_old','Existing event',options),event,yards,player,team,reason],d=>rpc('admin_replace_scoring_event',normalize(d)),true);}
 action('Preview selection scores',[week],d=>rpc('admin_preview_selection_scores',d));action('Preview participant scores',[week],d=>rpc('admin_preview_entry_scores',d));
 }}
 if(panel.children.length>1)$('content').append(panel);
}

function renderResult(value){const el=document.createElement('div');if(Array.isArray(value)){if(!value.length){el.textContent='No records found.';return el}if(value.every(v=>v&&typeof v==='object'&&!Array.isArray(v))){const table=document.createElement('table');const keys=[...new Set(value.flatMap(Object.keys))];const head=table.createTHead().insertRow();for(const k of keys){const th=document.createElement('th');th.scope='col';th.textContent=k.replaceAll('_',' ');head.append(th)}const body=table.createTBody();for(const v of value){const row=body.insertRow();for(const k of keys)row.insertCell().append(renderResult(v[k]))}el.className='table-scroll';el.append(table)}else{const list=document.createElement('ul');for(const v of value){const li=document.createElement('li');li.append(renderResult(v));list.append(li)}el.append(list)}}else if(value&&typeof value==='object'){const dl=document.createElement('dl');for(const [k,v] of Object.entries(value)){const dt=document.createElement('dt');dt.textContent=k.replaceAll('_',' ');const dd=document.createElement('dd');dd.append(renderResult(v));dl.append(dt,dd)}el.append(dl)}else el.textContent=value==null?'—':typeof value==='boolean'?(value?'Yes':'No'):String(value);return el}

function configureScoringForm(form,label,games,g){
 const game=form.elements.namedItem('p_game'),team=form.elements.namedItem('p_team'),player=form.elements.namedItem('p_player'),event=form.elements.namedItem('p_event'),yards=form.elements.namedItem('p_yards'),old=form.elements.namedItem('p_old');
 if(!player||!team||!event||!yards)return;
 const teamOptions=Array.from(team.options).map(o=>[o.value,o.textContent]);
 const playerOptions=Array.from(player.options).map(o=>[o.value,o.textContent]);
 const button=form.querySelector('button');let roster=[],seq=0,ready=false;
 const note=document.createElement('p');note.setAttribute('role','status');form.insertBefore(note,button);
 function fill(select,options){const previous=select.value;select.replaceChildren();for(const [v,t] of [['','Choose an option'],...options]){const o=document.createElement('option');o.value=v;o.textContent=t;o.disabled=!v;select.append(o)}select.value=options.some(o=>o[0]===previous)?previous:'';}
 function update(){const defense=['defense_return_td','safety','shutout'].includes(event.value);const fixed=['extra_point','two_point_conversion','safety','shutout'].includes(event.value);yards.readOnly=fixed;yards.min='0';if(fixed)yards.value='0';if(defense){fill(player,[['none','Team event — no player']]);player.value='none'}else{fill(player,playerOptions.filter(o=>roster.some(r=>r.player_id===o[0]&&r.team_id===team.value)))}button.disabled=!ready;}
 async function load(){const n=++seq;ready=false;button.disabled=true;roster=[];fill(team,[]);fill(player,[]);note.textContent='Choose a game or existing event.';try{let id=game?.value;if(!id&&old?.value){const records=await request('/rest/v1/scoring_plays?select=game_id&id=eq.'+encodeURIComponent(old.value));id=records[0]?.game_id}if(!id||n!==seq||g!==generation)return;let match=games.find(x=>x.id===id);if(!match){const records=await request('/rest/v1/nfl_games?select=id,home_team_id,away_team_id&id=eq.'+encodeURIComponent(id));match=records[0]}const records=await request('/rest/v1/nfl_game_rosters?select=player_id,team_id,nfl_players(name,position)&game_id=eq.'+encodeURIComponent(id)+'&limit=1000');if(n!==seq||g!==generation)return;if(!match)throw Error('Game unavailable');roster=records;for(const r of records)if(!playerOptions.some(o=>o[0]===r.player_id))playerOptions.push([r.player_id,(r.nfl_players?.name||r.player_id)+' — '+(r.nfl_players?.position||'')]);fill(team,teamOptions.filter(o=>[match.home_team_id,match.away_team_id].includes(o[0])));ready=true;note.textContent='Game roster loaded. Select the scoring team and event.';update()}catch(e){if(n===seq&&g===generation)note.textContent='Unable to load game roster. Select the game again.'}}
 game?.addEventListener('change',load);old?.addEventListener('change',load);team.addEventListener('change',update);event.addEventListener('change',update);load();
}

function eligibleSheetGame(game,week){if(!week||game.season_id!==week.contests?.season_id)return false;const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(game.kickoff_at)).map(p=>[p.type,p.value]));return parts.weekday==='Sun'&&`${parts.year}-${parts.month}-${parts.day}`===week.slate_date&&Number(parts.hour)>=13;}
function configureSheetForm(form,data,g){
 const {weeks,draftGroups,options,bonuses,games,teams}=data;const get=n=>form.elements.namedItem(n);const week=get('p_week'),group=get('p_group'),game=get('p_game'),player=get('p_player'),team=get('p_team'),option=get('p_option'),bonus=get('p_bonus');const button=form.querySelector('button');let seq=0;
 const original=new Map([group,game,team,option,bonus].filter(Boolean).map(el=>[el,Array.from(el.options).filter(o=>o.value).map(o=>[o.value,o.textContent])]));
 function fill(el,items){if(!el)return;const previous=el.value;el.replaceChildren();for(const [v,t] of [['','Choose an option'],...items]){const o=document.createElement('option');o.value=v;o.textContent=t;o.disabled=!v;el.append(o)}el.value=items.some(o=>o[0]===previous)?previous:'';}
 function filter(el,predicate){if(el)fill(el,original.get(el).filter(o=>predicate(o[0])))}
 const note=document.createElement('p');note.setAttribute('role','status');if(player||team)form.insertBefore(note,button);
 async function update(){const n=++seq;const w=weeks.find(x=>x.id===(week?.value||draftGroups.find(x=>x.id===group?.value)?.week_id));if(week){filter(group,id=>draftGroups.some(x=>x.id===id&&x.week_id===w?.id));filter(option,id=>options.some(x=>x.id===id&&x.week_id===w?.id));filter(bonus,id=>bonuses.some(x=>x.id===id&&x.week_id===w?.id));}filter(game,id=>games.some(x=>x.id===id&&eligibleSheetGame(x,w)));const match=games.find(x=>x.id===game?.value);const grp=draftGroups.find(x=>x.id===group?.value);if(team)filter(team,id=>!!match&&[match.home_team_id,match.away_team_id].includes(id)&&teams.some(t=>t.id===id&&t.conference===(grp?.group_number===13?'NFC':grp?.group_number===14?'AFC':'')));if(!player)return;button.disabled=true;fill(player,[]);note.textContent='Select a group and eligible game.';if(!match||!grp||grp.group_number>12)return;try{const roster=await request('/rest/v1/nfl_game_rosters?select=player_id,team_id,nfl_players(name,position)&game_id=eq.'+encodeURIComponent(match.id)+'&limit=1000');if(n!==seq||g!==generation)return;fill(player,roster.filter(r=>r.nfl_players&&[match.home_team_id,match.away_team_id].includes(r.team_id)).map(r=>[r.player_id,r.nfl_players.name+' — '+r.nfl_players.position]));note.textContent='Game roster loaded. Choose a player matching the group position.';button.disabled=false;}catch(e){if(n===seq&&g===generation)note.textContent='Roster unavailable. Select another game or refresh.';}}
 for(const el of [week,group,game].filter(Boolean))el.addEventListener('change',update);update();
}

async function renderRosterTools(panel,games,g){
 const teams=await request('/rest/v1/nfl_teams?select=id,abbreviation&limit=100');if(g!==generation)return;
 const teamIds=new Map(teams.map(t=>[t.abbreviation,t.id]));const codes=new Map(teams.map(t=>[t.id,t.abbreviation]));
 const adapter=async(name,args)=>{if(g!==generation)throw Error('Session or section changed');return {data:await rpc(name,args),error:null}};
 function tool(title,placeholder,prepare,apply,gameSelect=false){
 const form=document.createElement('form'),h=document.createElement('h3'),input=document.createElement('textarea'),preview=document.createElement('button'),save=document.createElement('button'),out=document.createElement('div'),select=document.createElement('select');h.textContent=title;input.placeholder=placeholder;input.required=true;input.setAttribute('aria-label',title+' JSON');preview.textContent='Preview';save.type='button';save.textContent='Import reviewed records';save.disabled=true;out.setAttribute('role','status');let snapshot=null;
 if(gameSelect){select.setAttribute('aria-label','Game');for(const game of games){const o=document.createElement('option');o.value=game.id;o.textContent=codes.get(game.away_team_id)+' at '+codes.get(game.home_team_id)+' — '+game.kickoff_at;select.append(o)}}
 function invalidate(){snapshot=null;save.disabled=true;out.replaceChildren()};input.oninput=invalidate;select.onchange=invalidate;form.append(h);if(gameSelect)form.append(select);form.append(input,preview,save,out);panel.append(form);
 form.onsubmit=e=>{e.preventDefault();invalidate();try{if(new TextEncoder().encode(input.value).length>1048576)throw Error('JSON too large');snapshot=prepare(JSON.parse(input.value),select.value);out.append(renderResult(snapshot));save.disabled=false}catch(err){out.textContent=err.message}};
 save.onclick=async()=>{const snap=snapshot;if(!snap||g!==generation||!confirm('Import these reviewed records? Existing conflicts will be preserved.'))return;save.disabled=true;preview.disabled=true;input.disabled=true;select.disabled=true;try{await authorize();if(g!==generation)return;const result=await apply(snap);if(g===generation)out.replaceChildren(renderResult(result))}catch(err){if(g===generation)out.textContent='Import not confirmed; review database before retry. '+err.message}finally{snapshot=null;preview.disabled=false;input.disabled=false;select.disabled=false}};
 }
 tool('Player identity import','JSON array: external_id, name, position',x=>normalizePlayers(x),rows=>importPlayers({rows,enabled:true,rpc:adapter}));
 if(games.length)tool('Reviewed game roster import','JSON object: players array and assignments array (external_id, team). Verify actual game membership, not current team roster.',(x,id)=>{const game=games.find(v=>v.id===id);if(!game)throw Error('Choose game');const home=codes.get(game.home_team_id),away=codes.get(game.away_team_id);const players=normalizePlayers(x.players),rows=normalizeRoster(x.assignments,home,away);const ids=new Set(players.map(p=>p.external_id));if(rows.some(r=>!ids.has(r.external_id)))throw Error('Missing player identity');return {players,rows,home,away,game:id}},snap=>importReviewedRoster({...snap,teamIds,rpc:adapter,enabled:true,reviewed:true}),true);
}

async function renderGamePreview(panel,games,g){
 if(!games.length)return;
 const weeks=await request('/rest/v1/weeks?select=id,name,slate_date&status=eq.closed&limit=100');if(g!==generation)return;
 const form=document.createElement('form'),title=document.createElement('h3'),select=document.createElement('select'),week=document.createElement('select'),input=document.createElement('textarea'),reason=document.createElement('input'),button=document.createElement('button'),save=document.createElement('button'),out=document.createElement('div');
 title.textContent='NFL game scoring preview and import';select.setAttribute('aria-label','Game');week.setAttribute('aria-label','Closed competition week');reason.setAttribute('aria-label','Review reason');reason.placeholder='Required review reason';reason.maxLength=1000;input.setAttribute('aria-label','Game summary and structured evidence JSON');input.placeholder='JSON object with payload and evidence';input.required=true;button.textContent='Preview game scoring';save.type='button';save.textContent='Save reviewed scoring';save.disabled=true;out.setAttribute('role','status');
 for(const game of games){const o=document.createElement('option');o.value=game.id;o.textContent=game.kickoff_at+' — '+game.id;select.append(o)}
 for(const w of weeks){const o=document.createElement('option');o.value=w.id;o.textContent=w.name+' — '+w.slate_date;week.append(o)}
 let seq=0,snapshot=null;function invalidate(){seq++;snapshot=null;save.disabled=true;out.replaceChildren();}select.onchange=invalidate;week.onchange=invalidate;input.oninput=invalidate;
 form.append(title,select,week,input,button,reason,save,out);panel.append(form);
 form.onsubmit=async e=>{e.preventDefault();invalidate();const n=seq,id=select.value,raw=input.value;button.disabled=true;try{await authorize();if(g!==generation||n!==seq)return;const [records,teams,roster]=await Promise.all([request('/rest/v1/nfl_games?select=id,external_source,external_game_id,home_team_id,away_team_id,kickoff_at&id=eq.'+encodeURIComponent(id)),request('/rest/v1/nfl_teams?select=id,abbreviation&limit=100'),request('/rest/v1/nfl_game_rosters?select=player_id,team_id,nfl_players(external_source,external_player_id)&game_id=eq.'+encodeURIComponent(id)+'&limit=201')]);if(g!==generation||n!==seq)return;if(records.length!==1)throw Error('Game unavailable');const result=portalPreview({game:records[0],teams,roster,input:raw});out.append(renderResult({status:result.readyForReview?'Ready for human review — not imported':'Review required — not imported',issues:result.issues,final:result.final,credits:result.credits}));if(result.readyForReview&&week.value){snapshot={preview:result,game:records[0],teams,roster,week:week.value};save.disabled=false;}}catch(err){if(g===generation&&n===seq)out.textContent=err.message;}finally{button.disabled=false;}};
 save.onclick=async()=>{const snap=snapshot,why=reason.value.trim();if(!snap||g!==generation)return;if(!why){reason.focus();return;}if(!confirm('Save reviewed final score and '+snap.preview.credits.length+' fantasy credits? This does not publish results.'))return;const controls=[select,week,input,button,reason,save];controls.forEach(c=>c.disabled=true);snapshot=null;try{await authorize();if(g!==generation)return;const result=await savePreview({...snap,reason:why,reviewed:true,rpc});if(g===generation)out.replaceChildren(renderResult({status:'Saved — verification and publication still required',result}));}catch(err){if(g===generation)out.textContent=err.message;}finally{controls.forEach(c=>c.disabled=false);save.disabled=true;}};
}

$('recover').onclick=async()=>{
 const email=$('signin').elements.email;
 if(!email.reportValidity())return;
 $('recover').disabled=true;
 try{
  await sendRecovery(email.value.trim(),request);
  status('Check your email. Open the newest link in this browser to set your OB portal password.');
 }catch{status('Could not send the link. Check the address and wait before retrying.')}
 finally{$('recover').disabled=false}
};
$('newPassword').onsubmit=async event=>{
 event.preventDefault();
 const f=event.target;
 if(f.elements.first.value!==f.elements.repeat.value){status('Passwords do not match.');return}
 const save=f.querySelector('button');save.disabled=true;
 try{
  await authorize();
  await request('/auth/v1/user',{method:'PUT',body:JSON.stringify({password:f.elements.first.value}),redirect:'error',signal:AbortSignal.timeout(15000)});
  try{await request('/auth/v1/logout?scope=local',{method:'POST',signal:AbortSignal.timeout(5000)})}catch{}
  reset();status('Password set. Sign in with your new OB portal password.');
 }catch{reset();status('Password change not confirmed. Try signing in before requesting another link.')}
 finally{save.disabled=false}
};
if(location.search||location.hash){
 $('login').hidden=true;
 status('Checking your link…');
 exchange(request).then(async a=>{
  token=a.access_token;expiry=Date.now()+a.expires_in*1000;
  await authorize();
  $('newPassword').hidden=false;status('Choose a password for the OB administrator portal.');
 }).catch(()=>{reset();status('This link could not be used. Request a new link and open it in the same browser.')});
}
