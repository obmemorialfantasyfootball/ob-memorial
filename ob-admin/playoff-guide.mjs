// Navigation only. Never click, submit, approve or queue from this guide.
const steps=[
 ['Confirm the 10 qualifiers','Choose the season. Check final website totals. Count Kam and Kameron once. Resolve any tied draft slots before locking the ten. A provisional ranking is for review only.','Preview qualification for approval'],
 ['Initialize the draft','After the season is active and qualification is locked, initialize once. Review the event rules and approve the yardage policy below.','Initialize postseason draft'],
 ['Review scoring','Load the approved OB event rules for this season. Use the same touchdown, kick and defense scoring as the regular season. The weekly prediction bonus is separate.','Approve event scoring rules'],
 ['Check the playoff field','Wait for confirmed seeding and kickoff times. Verify 14 teams, six Wild Card games and two byes. Never approve a projection.','Check playoff field'],
 ['Build the pool','Fetch all 14 rosters. Verify team assignments and both bye teams. Check injuries. Review selections before adding them.','Fetch all 14 ESPN rosters'],
 ['Lock the pool','Verify at least 10 quarterbacks, 20 running backs, 30 receivers, 10 tight ends, 10 kickers and 10 defenses. Check the actual players and roster evidence before locking.','Lock candidate pool'],
 ['Set the ranking window','Check Eastern opening and deadline times. Save privately first. Scheduling is a separate step. End rankings before the first kickoff and allow time to review the draft.','Review draft setup and dates'],
 ['Review order and invitations','Review all ten names and contacts. First through tenth in regular-season order every round. Resolve equal finishes by approving their slots. Approve the order separately. Queue invitations only after release authorization. Check delivery in Communications.','Review draft order and invitations'],
 ['Close and simulate','Check that all ten rankings arrived. Resolve missing entries first. Close the elapsed window and simulate. Stop if any position runs out of ranked players.','Close elapsed preference window'],
 ['Verify 90 selections','Each person gets one QB, two RBs, three WRs, one TE, one kicker and one defense. Confirm 90 unique selections and approve that exact simulation.','Simulate draft for approval'],
 ['Release rosters','Create permanent rosters once. Review them before using Publish permanent rosters. Verify all ten on the public results page.','Create permanent drafted rosters'],
 ['Score each game','Select the approved matchup. Verify final scores, touchdowns, conversions, returns and yardage. Compare highlighted yardage with the linked ESPN box score. Use supported suggestions, resolve conflicts and verify inactivity before entering zero. Import with a source and reason.','Retrieve NFL statistics for review'],
 ['Approve and correct','Review the point breakdown. Approval requires a reason. To change an approved result, reopen it, retrieve again and approve each verified ESPN correction. Preview and approve the game again. Republish corrected standings.','Preview game points'],
 ['Publish round updates','Review standings and publish the current game results. Check six Wild Card, four divisional, two conference games and the Super Bowl. Verify each update on the public page.','Preview standings for public update'],
 ['Collect Super Bowl predictions','After the conference finals, approve the confirmed matchup. Issue one private link to each of the ten qualifiers. Check for missing submissions before kickoff.','Review Super Bowl predictions'],
 ['Publish the championship','Confirm 13 approved games, ten totals and current published standings. Verify ties by closest combined score, closest winning margin, then earlier regular-season slot. Missing predictions lose to submitted ones on equal points. Final publication locks corrections.','Preview final championship for publication']
];
export function guide(panel){
 const el=(tag,t)=>{const n=document.createElement(tag);if(t)n.textContent=t;return n};
 const box=el('details');box.className='playoff-guide';
 box.append(el('summary','Playoff walkthrough · setup to championship'),el('p','These shortcuts move to the relevant controls. They never save changes. Return here to review the next step.'));
 const rules=el('section');rules.append(el('h3','OB playoff scoring'),el('p','Add 1 point per 20 passing yards and 1 per 10 rushing or receiving yards. Keep fractional points. Kickers and defenses receive no yardage points. Scores accumulate through the Super Bowl.'));
 rules.append(el('p','Example from the original letter · 242 passing yards (12.1), 32 rushing yards (3.2), a 15-yard touchdown pass (6) and a 1-yard touchdown run (8) give 29.3 points.'));
 box.append(rules);
 const list=el('ol');
 for(const [title,hint,target] of steps){
  const row=el('li'),jump=el('button','Go to control');
  jump.type='button';jump.setAttribute('aria-label','Go to '+title);
  jump.onclick=()=>{
   const node=[...panel.querySelectorAll('button')].find(b=>b.textContent===target);
   if(!node){jump.textContent='Choose the season and reload';return}
   const dest=node.closest('form')||node;
   dest.tabIndex=-1;dest.focus({preventScroll:true});dest.scrollIntoView({block:'center'});
  };
  row.append(el('strong',title),el('p',hint),jump);list.append(row);
 }
 box.append(list);
 const link=el('a','View published playoff results');link.href='results.html?view=postseason';link.target='_blank';link.rel='noopener';const practice=el('a','Practice with simulated participants');practice.href='practice.html';practice.target='_blank';practice.rel='noopener';box.append(link,el('p'),practice);
 panel.append(box);
}
