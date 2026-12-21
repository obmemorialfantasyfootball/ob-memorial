const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
export function weeklyPlayerReview(root,data){
 if(!data){root.append(el('p','Score preview unavailable.'));return}
 const {games,groups}=data,box=el('section'),search=el('input'),toggle=el('button','Hide zeros'),print=el('button','Print or save PDF'),grid=el('div'),count=el('p'),tools=el('div');
 box.className='score-sheet';grid.className='score-groups';tools.className='sheet-tools';
 const links=new Map(games.map(g=>[g.id,g]));
 const link=id=>{
  const g=links.get(id),a=el('a','ESPN');
  a.href='https://www.espn.com/nfl/boxscore/_/gameId/'+encodeURIComponent(id);
  a.target='_blank';a.rel='noreferrer';a.setAttribute('aria-label',g.game+' box score');return a;
 };
 const bonus=games.find(g=>g.game==='DET @ MIN'),total=Number(bonus.away)+Number(bonus.home);
 box.append(el('strong','Draft for review · Sunday, December 20, 2026'),el('p',games.length+' final games · '+data.plays+' scoring plays · Regular-season scoring only'));
 const snf=el('p','Sunday night · Detroit '+bonus.away+'–'+bonus.home+' Minnesota · '+total+' combined. Award 5 points for guesses from '+(total-7)+' through '+(total+7)+'. ');
 snf.append(link(bonus.id));snf.className='bonus-review';box.append(snf);
 search.type='search';search.placeholder='Search player, team or group';search.setAttribute('aria-label',search.placeholder);
 let hide=false;
 function render(){
  grid.replaceChildren();let visible=0;
  const query=search.value.trim().toLowerCase();
  groups.forEach((rows,i)=>{
   const group=el('section'),label='Group '+(i+1)+' · '+['QB','QB','RB','RB','RB','RB','WR','WR','WR','WR','TE','K','NFC D/ST','AFC D/ST'][i];
   group.append(el('h2',label));
   for(const r of rows){
    if(hide&&!r.points||!(label+' '+r.name+' '+r.team).toLowerCase().includes(query))continue;
    const row=el('div'),who=el('span',r.name+(i<12?' · '+r.team:''));
    if(r.why)who.append(el('small',r.why));
    row.append(who,el('strong',r.points),link(r.game));group.append(row);visible++;
   }
   if(group.children.length>1)grid.append(group);
  });
  count.textContent=visible+' of '+groups.flat().length+' options shown';
  toggle.textContent=hide?'Show zeros':'Hide zeros';
 }
 search.oninput=render;toggle.onclick=()=>{hide=!hide;render()};
 print.onclick=()=>{search.value='';hide=false;render();window.print()};
 tools.append(search,toggle,print,count);box.append(tools,grid);render();
 box.append(el('p','Zero means no qualifying scoring play. This preview does not change standings or score Jotform entries.'));
 root.append(box);
}
