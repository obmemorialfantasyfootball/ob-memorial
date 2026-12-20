const pages=[
 ['entry','Weekly entry','Weekly entry','Make one pick in each of 14 groups, then predict the Sunday night score.'],
 ['results','Standings','Results & standings','Follow weekly scores, playoff rosters and the race for the championship.'],
 ['draft','Draft','Postseason draft','Set your roster priorities and rank the players at each position.']
];
const postseasonOnly=document.body.dataset.contest==='postseason';
if(postseasonOnly){
 pages[0]=['home','Home'];
 pages[1]=['results','Standings','Playoff standings','Check your drafted roster, game scores and championship standings.'];
}
const active=document.body.dataset.page;
const page=pages.find(p=>p[0]===active);
const header=document.createElement('header');
header.innerHTML=`<div class="bar"><div class="brand"><b>OB</b><span>OB Memorial<small>Fantasy Football</small></span></div>
<nav aria-label="Participant pages">${pages.map(([key,label])=>`<a href="${key==='home'?'../':key+'.html'}" ${key===active?'aria-current="page"':''}>${label}</a>`).join('')}</nav></div></header>`;
document.body.prepend(header);
const hero=document.createElement('section');
hero.className='hero';
hero.innerHTML=`<div><span class="eyebrow">${postseasonOnly?'OB Memorial · Postseason':(active==='draft'?'Postseason':'Regular season')+' · Preview'}</span><h1>${page[2]}</h1><p>${page[3]}</p></div>
<svg viewBox="0 0 250 160" aria-hidden="true" fill="none">
<g stroke="#f3c76a" stroke-width="2"><path d="M20 116h63M40 126h38M8 106h48M179 32h48M185 22h22" opacity=".56"/>
<g transform="rotate(-28 132 80)">
<path d="M42 80Q132 -20 222 80Q132 180 42 80Z" fill="#efb75b" stroke="#ffda8e" stroke-width="4"/>
<path d="M44 80Q132 108 220 80Q132 176 44 80" fill="#d78c38" stroke="none"/>
<path d="M78 50Q57 80 78 110M186 50Q207 80 186 110" stroke="#fff4d9" stroke-width="10"/>
<path d="M99 69Q132 59 165 69M108 60l3 14m12-17 1 14m16-14-1 14m16-11-3 14" stroke="#152d43" stroke-width="5" stroke-linecap="round"/>
</g></g></svg>`;
document.querySelector('main').prepend(hero);
