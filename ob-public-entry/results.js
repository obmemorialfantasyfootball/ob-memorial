import './participant.mjs';
import {config} from './config.js';
const $=id=>document.getElementById(id),year=$('year'),period=$('period'),board=$('board');
let rows=[];
function show(){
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
 const filters=document.querySelector('.filters');
 filters.hidden=!year.options.length;
 year.disabled=period.disabled=true;board.replaceChildren();period.replaceChildren();rows=[];
 $('retry').hidden=true;$('message').textContent='Loading results…';
 try{
  const res=await fetch(config.url+'/rest/v1/rpc/regular_boards',{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify({p_year}),cache:'no-store'});
  if(!res.ok)throw Error();
  const data=await res.json();
  year.replaceChildren(...data.years.map(y=>new Option(String(y),String(y),false,y===data.year)));
  filters.hidden=year.disabled=!data.years.length;
  rows=data.rows;
  if(!rows.length){$('message').textContent='No public results yet.';return}
  period.add(new Option('Season standings','season'));
  for(const w of new Set(rows.map(r=>r.week_number).filter(Number.isInteger)))period.add(new Option('Week '+w,String(w)));
  period.disabled=false;show();
 }catch{
  $('message').textContent='Results could not be loaded.';$('retry').hidden=false;
 }
}
year.onchange=()=>load(Number(year.value));period.onchange=show;
$('retry').onclick=()=>load(Number(year.value)||null);
load();
