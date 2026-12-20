import {showPlayoffs} from './playoffs.mjs';
import './participant.mjs';
import {config} from './config.js';
const $=id=>document.getElementById(id),year=$('year'),period=$('period'),board=$('board');
let rows=[],snapshot,serial=0;
const postseasonOnly=document.body.dataset.contest==='postseason';
if(postseasonOnly)document.querySelector('.stages').hidden=true;
let playoffs=postseasonOnly||new URLSearchParams(location.search).get('view')==='postseason';
function show(){
 if(playoffs){$('message').textContent=showPlayoffs(board,snapshot,period.value);return}
 const weekly=period.value!=='season';
 const t=document.createElement('table'),head=t.createTHead().insertRow(),body=t.createTBody();
 t.setAttribute('aria-label',year.value+' '+period.selectedOptions[0].text);
 const columns={place:'Rank',alias:'Player',...weekly?{}:{weeks:'Wks'},picks:'Picks',bonus:'Bonus',points:'Total'};
 for(const label of Object.values(columns)){
  const th=document.createElement('th');th.scope='col';th.textContent=label;head.append(th);
 }
 const shown=rows.filter(r=>weekly?r.week_number===Number(period.value):r.week_number===null);
 const leaders=shown.filter(r=>r.place===1).length;
 for(const row of shown){
  const tr=body.insertRow();
  if(row.place===1)tr.className='leader';
  for(const key of Object.keys(columns)){
   const cell=document.createElement(key==='alias'?'th':'td');
   if(key==='alias')cell.scope='row';
   cell.textContent=row[key];tr.append(cell);
  }
 }
 board.replaceChildren(t);
 $('message').textContent=(leaders>1?leaders+' players share first place. ':'')+'Ranks reflect publicly listed players only. Points include published weeks only.';
}
async function load(p_year=null){
 const seq=++serial;
 const lastView=['games','rosters'].includes(period.value)?period.value:'standings';
 $('regular').setAttribute('aria-pressed',String(!playoffs));
 $('postseason').setAttribute('aria-pressed',String(playoffs));
 $('refreshPlayoffs').hidden=true;board.classList.toggle('playoffs',playoffs);
 const filters=document.querySelector('.filters');
 filters.hidden=!year.options.length;
 year.disabled=period.disabled=true;board.replaceChildren();period.replaceChildren();rows=[];
 $('retry').hidden=true;$('message').textContent='Loading results…';
 try{
  const res=await fetch(config.url+'/rest/v1/rpc/'+(playoffs?'postseason_boards':'regular_boards'),{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify({p_year}),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error();
  const data=await res.json();if(seq!==serial)return;
  year.replaceChildren(...data.years.map(y=>new Option(String(y),String(y),false,y===data.year)));
  filters.hidden=year.disabled=!data.years.length;
  if(playoffs){
   $('refreshPlayoffs').hidden=false;
   if(!data.year){filters.hidden=true;$('message').textContent='Postseason results will appear here once the organizer publishes the draft rosters.';return}
   snapshot=data;
   period.add(new Option('Standings','standings'));
   period.add(new Option('Game scores','games'));
   period.add(new Option('Drafted rosters','rosters'));
   period.value=lastView;
   period.disabled=false;show();return;
  }
  rows=data.rows;
  if(!rows.length){$('message').textContent='No public results yet.';return}
  period.add(new Option('Season standings','season'));
  for(const w of new Set(rows.map(r=>r.week_number).filter(Number.isInteger)))period.add(new Option('Week '+w,String(w)));
  period.disabled=false;show();
 }catch{
  if(seq!==serial)return;
  $('message').textContent='Results could not be loaded.';$('retry').hidden=false;
 }
}
function switchStage(next){
 if(postseasonOnly||next===playoffs)return;
 playoffs=next;year.replaceChildren();period.replaceChildren();
 const url=new URL(location.href);
 if(next)url.searchParams.set('view','postseason');else url.searchParams.delete('view');
 history.replaceState(null,'',url);load();
}
$('regular').onclick=()=>switchStage(false);
$('postseason').onclick=()=>switchStage(true);
$('refreshPlayoffs').onclick=()=>load(Number(year.value)||null);
year.onchange=()=>load(Number(year.value));period.onchange=show;
$('retry').onclick=()=>load(Number(year.value)||null);
load();
